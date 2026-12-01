import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, conflict, forbidden, handle, notFound, requireUser, assertTenant } from "@/lib/api";
import { ensureInvoiceForAppointment } from "@/lib/billing";
import { notify } from "@/lib/notifications";
import { can } from "@/lib/rbac";

const schema = z.object({
  status: z.enum(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"]),
  reason: z.string().max(240).optional(),
});

const ALLOWED: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser(req);
    const { id } = await params;
    const body = schema.parse(await req.json());

    const appointment = await prisma.appointment.findUnique({
      where: { id },
      include: {
        doctor: { include: { user: true } },
        patient: { include: { user: true } },
      },
    });
    if (!appointment) throw notFound("Appointment not found.");
    assertTenant(user, appointment.hospitalId);

    const isOwningPatient = user.role === "PATIENT" && appointment.patientId === user.patientId;
    const isOwningDoctor = user.role === "DOCTOR" && appointment.doctorId === user.doctorId;

    if (!can(user.role, "appointment:status") && !isOwningPatient) throw forbidden();
    if (isOwningPatient && body.status !== "CANCELLED") {
      throw forbidden("Patients can only cancel their own appointments.");
    }
    if (user.role === "DOCTOR" && !isOwningDoctor) throw forbidden("Doctors can only update their own appointments.");

    if (!ALLOWED[appointment.status]?.includes(body.status)) {
      throw conflict(
        "INVALID_TRANSITION",
        `An appointment cannot move from ${appointment.status} to ${body.status}.`,
      );
    }

    const updated = await prisma.appointment.update({
      where: { id },
      data: {
        status: body.status,
        ...(body.reason && body.status === "CANCELLED" ? { reason: body.reason } : {}),
      },
    });

    if (body.status === "COMPLETED") {
      await ensureInvoiceForAppointment(updated.id);
      await notify({
        hospitalId: updated.hospitalId,
        userId: appointment.patient.userId,
        title: "Visit completed",
        body: `Your consultation with Dr. ${appointment.doctor.user.fullName} is complete. Your invoice is ready.`,
        entityType: "Appointment",
        entityId: updated.id,
        channels: ["IN_APP"],
      });
    }

    if (body.status === "CONFIRMED") {
      await notify({
        hospitalId: updated.hospitalId,
        userId: appointment.patient.userId,
        title: "Appointment confirmed",
        body: `Dr. ${appointment.doctor.user.fullName} confirmed your appointment.`,
        entityType: "Appointment",
        entityId: updated.id,
        channels: ["IN_APP", "SMS"],
      });
    }

    await audit({
      userId: user.id,
      hospitalId: updated.hospitalId,
      action: `appointment.${body.status.toLowerCase()}`,
      entityType: "Appointment",
      entityId: updated.id,
    });

    return { id: updated.id, status: updated.status };
  });
}
