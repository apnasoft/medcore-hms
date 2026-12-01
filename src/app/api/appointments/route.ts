import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, handle, notFound, requirePermission, requireUser, tenantScope } from "@/lib/api";
import { bookAppointment } from "@/lib/appointments";
import { addMinutes, startOfIstDay } from "@/lib/time";

const bookSchema = z.object({
  doctorId: z.string().min(1),
  patientId: z.string().optional(),
  startTime: z.string().min(10),
  type: z.enum(["CONSULTATION", "FOLLOW_UP", "EMERGENCY"]).optional(),
  reason: z.string().max(240).optional(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const date = url.searchParams.get("date");
    const status = url.searchParams.get("status") ?? undefined;
    const doctorId = url.searchParams.get("doctorId") ?? undefined;
    const patientId = url.searchParams.get("patientId") ?? undefined;
    const upcoming = url.searchParams.get("upcoming") === "1";
    const limit = Math.min(100, Number(url.searchParams.get("limit") ?? 50));

    const scopedPatient = user.role === "PATIENT" ? user.patientId ?? "none" : undefined;
    const scopedDoctor = user.role === "DOCTOR" ? user.doctorId ?? "none" : undefined;

    const where = {
      ...tenantScope(user),
      ...(scopedPatient ? { patientId: scopedPatient } : patientId ? { patientId } : {}),
      ...(scopedDoctor ? { doctorId: scopedDoctor } : doctorId ? { doctorId } : {}),
      ...(status ? { status } : {}),
      ...(date
        ? { startTime: { gte: startOfIstDay(date), lt: addMinutes(startOfIstDay(date), 24 * 60) } }
        : upcoming
          ? { startTime: { gte: new Date() } }
          : {}),
    };

    const appointments = await prisma.appointment.findMany({
      where,
      include: {
        doctor: { include: { user: { select: { fullName: true } }, department: true } },
        patient: { include: { user: { select: { fullName: true } } } },
        medicalRecord: { select: { id: true } },
        invoice: { select: { id: true, status: true, totalPaise: true, paidPaise: true } },
      },
      orderBy: { startTime: date ? "asc" : "desc" },
      take: limit,
    });

    return appointments.map((a) => ({
      id: a.id,
      startTime: a.startTime,
      endTime: a.endTime,
      status: a.status,
      type: a.type,
      reason: a.reason,
      feePaise: a.feePaise,
      doctorId: a.doctorId,
      doctorName: a.doctor.user.fullName,
      department: a.doctor.department.name,
      patientId: a.patientId,
      patientName: a.patient.user.fullName,
      patientMrn: a.patient.mrn,
      hasRecord: Boolean(a.medicalRecord),
      invoice: a.invoice,
    }));
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "appointment:write");
    const body = bookSchema.parse(await req.json());

    let patientId = body.patientId;
    if (user.role === "PATIENT") {
      patientId = user.patientId ?? undefined;
    }
    if (!patientId) {
      throw notFound("Select a patient before booking.");
    }

    const appointment = await bookAppointment(user, {
      doctorId: body.doctorId,
      patientId,
      startTime: body.startTime,
      type: body.type,
      reason: body.reason,
    });

    await audit({
      userId: user.id,
      hospitalId: appointment.hospitalId,
      action: "appointment.create",
      entityType: "Appointment",
      entityId: appointment.id,
      metadata: { startTime: appointment.startTime, type: appointment.type },
    });

    return {
      id: appointment.id,
      status: appointment.status,
      startTime: appointment.startTime,
      doctorName: appointment.doctor.user.fullName,
      patientName: appointment.patient.user.fullName,
    };
  });
}
