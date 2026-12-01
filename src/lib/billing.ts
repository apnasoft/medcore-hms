import { prisma } from "@/lib/db";
import { badRequest, conflict, notFound, paiseToRupees } from "@/lib/api";

let sequence = 0;

function nextInvoiceNumber() {
  sequence += 1;
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  return `INV-${stamp}-${String(sequence + Math.floor(Math.random() * 9000)).padStart(5, "0")}`;
}

export type InvoiceItemInput = {
  description: string;
  category: "CONSULTATION" | "LAB" | "PHARMACY" | "ROOM" | "OTHER";
  quantity: number;
  unitPricePaise: number;
  referenceId?: string;
};

/** Recomputes subtotal/total from line items so the invoice can never drift. */
export async function recalcInvoice(invoiceId: string) {
  const items = await prisma.invoiceItem.findMany({ where: { invoiceId } });
  const subtotal = items.reduce((sum, item) => sum + item.amountPaise, 0);
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw notFound("Invoice not found.");
  const total = subtotal + invoice.taxPaise;
  const status =
    invoice.status === "VOID"
      ? "VOID"
      : invoice.paidPaise >= total && total > 0
        ? "PAID"
        : invoice.paidPaise > 0
          ? "PARTIALLY_PAID"
          : invoice.status === "DRAFT"
            ? "DRAFT"
            : "ISSUED";
  return prisma.invoice.update({
    where: { id: invoiceId },
    data: { subtotalPaise: subtotal, totalPaise: total, status },
  });
}

export async function ensureInvoiceForAppointment(appointmentId: string) {
  const existing = await prisma.invoice.findUnique({ where: { appointmentId } });
  if (existing) return existing;

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { doctor: { include: { user: true, department: true } }, patient: true },
  });
  if (!appointment) throw notFound("Appointment not found.");

  const invoice = await prisma.invoice.create({
    data: {
      hospitalId: appointment.hospitalId,
      patientId: appointment.patientId,
      appointmentId: appointment.id,
      number: nextInvoiceNumber(),
      status: "ISSUED",
      items: {
        create: [
          {
            description: `${appointment.type === "EMERGENCY" ? "Emergency " : ""}Consultation — Dr. ${appointment.doctor.user.fullName} (${appointment.doctor.department.name})`,
            category: "CONSULTATION",
            quantity: 1,
            unitPricePaise: appointment.feePaise,
            amountPaise: appointment.feePaise,
            referenceId: appointment.id,
          },
        ],
      },
    },
  });
  return recalcInvoice(invoice.id);
}

export async function addInvoiceItems(invoiceId: string, items: InvoiceItemInput[]) {
  if (!items.length) return recalcInvoice(invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw notFound("Invoice not found.");
  if (invoice.status === "PAID" || invoice.status === "VOID") {
    throw conflict("INVOICE_LOCKED", "This invoice can no longer be modified.");
  }
  await prisma.invoiceItem.createMany({
    data: items.map((item) => ({
      invoiceId,
      description: item.description,
      category: item.category,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      amountPaise: item.quantity * item.unitPricePaise,
      referenceId: item.referenceId,
    })),
  });
  return recalcInvoice(invoiceId);
}

export async function payInvoice(
  invoiceId: string,
  amountPaise: number,
  method: "CARD" | "UPI" | "CASH" | "INSURANCE",
  reference?: string,
) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw notFound("Invoice not found.");
  if (invoice.status === "VOID") throw conflict("INVOICE_VOID", "This invoice is void.");
  if (amountPaise <= 0) throw badRequest("INVALID_AMOUNT", "Payment amount must be positive.");

  const due = invoice.totalPaise - invoice.paidPaise;
  if (due <= 0) throw conflict("ALREADY_PAID", "This invoice is already settled.");
  if (amountPaise > due) throw conflict("OVERPAYMENT", "Payment exceeds the outstanding balance.");

  await prisma.$transaction([
    prisma.payment.create({
      data: { invoiceId, amountPaise, method, reference, status: "SUCCEEDED" },
    }),
    prisma.invoice.update({
      where: { id: invoiceId },
      data: { paidPaise: invoice.paidPaise + amountPaise },
    }),
  ]);
  return recalcInvoice(invoiceId);
}

export function rupees(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paiseToRupees(paise),
  );
}
