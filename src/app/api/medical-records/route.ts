import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  assertTenant,
  audit,
  conflict,
  forbidden,
  handle,
  notFound,
  requirePermission,
  requireUser,
  tenantScope,
} from "@/lib/api";
import { ensureInvoiceForAppointment, addInvoiceItems } from "@/lib/billing";
import { notify } from "@/lib/notifications";

const vitalsSchema = z.object({
  bp: z.string().optional(),
  pulse: z.coerce.number().min(20).max(250).optional(),
  temperatureC: z.coerce.number().min(30).max(45).optional(),
  spo2: z.coerce.number().min(50).max(100).optional(),
  heightCm: z.coerce.number().min(30).max(250).optional(),
  weightKg: z.coerce.number().min(1).max(300).optional(),
});

const prescriptionItemSchema = z.object({
  medicineId: z.string().optional(),
  medicineName: z.string().min(1),
  form: z.string().default("tablet"),
  dosage: z.string().min(1),
  frequency: z.string().min(1),
  durationDays: z.coerce.number().min(1).max(90),
  quantity: z.coerce.number().min(1).max(100),
  instructions: z.string().optional(),
});

const schema = z.object({
  appointmentId: z.string().min(1),
  chiefComplaint: z.string().min(3),
  symptoms: z.string().optional(),
  diagnosis: z.string().min(2),
  icd10: z.string().optional(),
  treatmentPlan: z.string().optional(),
  notes: z.string().optional(),
  vitals: vitalsSchema.optional(),
  followUpDate: z.string().optional(),
  prescription: z.array(prescriptionItemSchema).optional(),
  labTestIds: z.array(z.string()).optional(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const patientId = url.searchParams.get("patientId") ?? undefined;

    if (user.role === "PATIENT") {
      if (patientId && patientId !== user.patientId) throw forbidden();
    }

    const records = await prisma.medicalRecord.findMany({
      where: {
        ...tenantScope(user),
        ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : patientId ? { patientId } : {}),
      },
      include: {
        doctor: { include: { user: { select: { fullName: true } }, department: true } },
        patient: { include: { user: { select: { fullName: true } } } },
        prescriptions: { include: { items: true } },
        labOrders: { include: { test: true } },
        appointment: { select: { startTime: true, status: true, type: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return records;
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "emr:write");
    if (user.role === "DOCTOR" && !user.doctorId) throw forbidden("Your account has no doctor profile.");
    const body = schema.parse(await req.json());

    const appointment = await prisma.appointment.findUnique({
      where: { id: body.appointmentId },
      include: { patient: true, doctor: true },
    });
    if (!appointment) throw notFound("Appointment not found.");
    assertTenant(user, appointment.hospitalId);
    if (user.role === "DOCTOR" && appointment.doctorId !== user.doctorId) {
      throw forbidden("You can only write records for your own appointments.");
    }
    const existing = await prisma.medicalRecord.findUnique({ where: { appointmentId: appointment.id } });
    if (existing) throw conflict("RECORD_EXISTS", "A medical record already exists for this appointment.");

    const v = body.vitals ?? {};
    const bmi =
      v.heightCm && v.weightKg ? Number((v.weightKg / (v.heightCm / 100) ** 2).toFixed(1)) : null;

    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.medicalRecord.create({
        data: {
          hospitalId: appointment.hospitalId,
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          chiefComplaint: body.chiefComplaint,
          symptoms: body.symptoms,
          diagnosis: body.diagnosis,
          icd10: body.icd10,
          treatmentPlan: body.treatmentPlan,
          notes: body.notes,
          vitals: Object.keys(v).length ? JSON.stringify(v) : null,
          bmi,
          allergies: appointment.patient.allergies,
          followUpDate: body.followUpDate ? new Date(body.followUpDate) : null,
        },
      });

      if (body.prescription?.length) {
        await tx.prescription.create({
          data: {
            hospitalId: appointment.hospitalId,
            medicalRecordId: created.id,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            items: { create: body.prescription },
          },
        });
      }

      for (const testId of body.labTestIds ?? []) {
        const test = await tx.labTest.findFirst({
          where: { id: testId, hospitalId: appointment.hospitalId },
        });
        if (!test) continue;
        await tx.labOrder.create({
          data: {
            hospitalId: appointment.hospitalId,
            medicalRecordId: created.id,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            testId: test.id,
            status: "ORDERED",
          },
        });
      }

      await tx.appointment.update({ where: { id: appointment.id }, data: { status: "COMPLETED" } });
      return created;
    });

    const invoice = await ensureInvoiceForAppointment(appointment.id);
    const labOrders = await prisma.labOrder.findMany({
      where: { medicalRecordId: record.id },
      include: { test: true },
    });
    if (labOrders.length) {
      await addInvoiceItems(
        invoice.id,
        labOrders.map((order) => ({
          description: `Lab — ${order.test.name}`,
          category: "LAB" as const,
          quantity: 1,
          unitPricePaise: order.test.pricePaise,
          referenceId: order.id,
        })),
      );
      const technicians = await prisma.user.findMany({
        where: { hospitalId: appointment.hospitalId, role: "LAB_TECHNICIAN" },
      });
      await Promise.all(
        technicians.map((tech) =>
          notify({
            hospitalId: appointment.hospitalId,
            userId: tech.id,
            title: "New lab order",
            body: `${labOrders.length} test(s) ordered for ${appointment.patient.mrn}.`,
            entityType: "LabOrder",
            channels: ["IN_APP"],
          }),
        ),
      );
    }

    await audit({
      userId: user.id,
      hospitalId: appointment.hospitalId,
      action: "emr.create",
      entityType: "MedicalRecord",
      entityId: record.id,
      metadata: { appointmentId: appointment.id, diagnosis: body.diagnosis },
    });

    return { id: record.id, invoiceId: invoice.id };
  });
}
