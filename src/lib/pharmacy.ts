import { prisma } from "@/lib/db";
import { badRequest, conflict, notFound } from "@/lib/api";
import { addInvoiceItems, ensureInvoiceForAppointment } from "@/lib/billing";
import { notify } from "@/lib/notifications";

export function batchUsable(batch: { expiryDate: Date; quarantined: boolean; quantity: number }) {
  return !batch.quarantined && batch.quantity > 0 && batch.expiryDate.getTime() > Date.now();
}

export async function stockSummary(hospitalId: string) {
  const medicines = await prisma.medicine.findMany({
    where: { hospitalId },
    include: { batches: true },
    orderBy: { name: "asc" },
  });
  return medicines.map((medicine) => {
    const usable = medicine.batches.filter(batchUsable);
    const expired = medicine.batches.filter(
      (b) => b.expiryDate.getTime() <= Date.now() || b.quarantined,
    );
    const quantity = usable.reduce((sum, b) => sum + b.quantity, 0);
    return {
      ...medicine,
      quantity,
      expiredQuantity: expired.reduce((sum, b) => sum + b.quantity, 0),
      lowStock: quantity <= medicine.reorderLevel,
      nearestExpiry: usable.map((b) => b.expiryDate).sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
    };
  });
}

/**
 * Dispenses a prescription FIFO (oldest usable batch first) and bills the
 * medicines onto the visit invoice. Expired or quarantined stock is never
 * dispensed — the PRD's patient-safety rule.
 */
export async function dispensePrescription(prescriptionId: string, pharmacistId: string) {
  const prescription = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    include: {
      items: true,
      patient: { include: { user: true } },
      medicalRecord: { include: { appointment: true } },
    },
  });
  if (!prescription) throw notFound("Prescription not found.");
  if (prescription.status === "DISPENSED") throw conflict("ALREADY_DISPENSED", "This prescription is already dispensed.");

  const lines: Array<{ itemId: string; description: string; quantity: number; unitPricePaise: number }> = [];

  await prisma.$transaction(async (tx) => {
    for (const item of prescription.items) {
      const medicine = await tx.medicine.findFirst({
        where: { hospitalId: prescription.hospitalId, name: item.medicineName },
        include: { batches: { orderBy: { expiryDate: "asc" } } },
      });
      if (!medicine) {
        throw conflict("MEDICINE_NOT_STOCKED", `${item.medicineName} is not stocked by this pharmacy.`);
      }

      const usable = medicine.batches.filter(batchUsable);
      const available = usable.reduce((sum, b) => sum + b.quantity, 0);
      if (available < item.quantity) {
        const expiredCount = medicine.batches
          .filter((b) => b.expiryDate.getTime() <= Date.now() || b.quarantined)
          .reduce((sum, b) => sum + b.quantity, 0);
        throw conflict(
          "INSUFFICIENT_STOCK",
          expiredCount > 0
            ? `${item.medicineName}: only expired/quarantined stock remains and cannot be dispensed.`
            : `${item.medicineName}: only ${available} units available, ${item.quantity} required.`,
        );
      }

      let remaining = item.quantity;
      for (const batch of usable) {
        if (remaining <= 0) break;
        const take = Math.min(batch.quantity, remaining);
        await tx.medicineBatch.update({
          where: { id: batch.id },
          data: { quantity: batch.quantity - take },
        });
        remaining -= take;
      }

      lines.push({
        itemId: item.id,
        description: `${item.medicineName} — ${item.dosage}, ${item.frequency}, ${item.durationDays} day(s)`,
        quantity: item.quantity,
        unitPricePaise: medicine.mrpPaise || medicine.unitPricePaise,
      });
    }

    await tx.prescription.update({
      where: { id: prescription.id },
      data: { status: "DISPENSED" },
    });
  });

  const appointmentId = prescription.medicalRecord.appointmentId;
  const invoice = await ensureInvoiceForAppointment(appointmentId);
  await addInvoiceItems(
    invoice.id,
    lines.map((line) => ({
      description: line.description,
      category: "PHARMACY" as const,
      quantity: line.quantity,
      unitPricePaise: line.unitPricePaise,
      referenceId: line.itemId,
    })),
  );

  const lowStock = await stockSummary(prescription.hospitalId);
  const alerts = lowStock.filter((m) => m.lowStock);
  if (alerts.length) {
    const admins = await prisma.user.findMany({
      where: { hospitalId: prescription.hospitalId, role: { in: ["PHARMACIST", "HOSPITAL_ADMIN"] } },
    });
    await Promise.all(
      admins.map((admin) =>
        notify({
          hospitalId: prescription.hospitalId,
          userId: admin.id,
          title: "Low stock alert",
          body: alerts
            .slice(0, 3)
            .map((m) => `${m.name}: ${m.quantity} left`)
            .join(", "),
          entityType: "Medicine",
          channels: ["IN_APP", "EMAIL"],
        }),
      ),
    );
  }

  await notify({
    hospitalId: prescription.hospitalId,
    userId: prescription.patient.userId,
    title: "Prescription ready",
    body: "Your medicines have been dispensed and added to your invoice.",
    entityType: "Prescription",
    entityId: prescription.id,
    channels: ["IN_APP", "SMS"],
  });

  return { dispensed: true, pharmacistId, lines };
}

export async function addMedicineBatch(input: {
  medicineId: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  quantity: number;
  unitCostPaise: number;
  mrpPaise: number;
}) {
  if (input.quantity <= 0) throw badRequest("INVALID_QUANTITY", "Batch quantity must be positive.");
  const expiry = new Date(input.expiryDate);
  if (expiry.getTime() <= Date.now()) {
    throw badRequest("EXPIRED_BATCH", "A batch that has already expired cannot be stocked.");
  }
  return prisma.medicineBatch.create({
    data: {
      medicineId: input.medicineId,
      batchNo: input.batchNo,
      mfgDate: new Date(input.mfgDate),
      expiryDate: expiry,
      quantity: input.quantity,
      unitCostPaise: input.unitCostPaise,
      mrpPaise: input.mrpPaise,
    },
  });
}
