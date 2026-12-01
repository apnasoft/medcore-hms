import { prisma } from "@/lib/db";
import { conflict, forbidden, notFound } from "@/lib/api";
import type { SessionUser } from "@/lib/auth";
import { addMinutes, istInstant, istParts, SLOT_MINUTES } from "@/lib/time";
import { notify } from "@/lib/notifications";

export type Slot = {
  start: string; // ISO instant
  end: string;
  label: string;
  available: boolean;
};

/** Builds the bookable slots for a doctor on a given IST date. */
export async function slotsForDoctor(doctorId: string, dateStr: string): Promise<Slot[]> {
  const dayStart = istInstant(dateStr, 0);
  const hours = await prisma.doctorAvailability.findMany({ where: { doctorId } });
  const weekday = istParts(dayStart).weekday;
  const windows = hours.filter((h) => h.weekday === weekday);
  if (!windows.length) return [];

  const booked = await prisma.appointment.findMany({
    where: {
      doctorId,
      startTime: { gte: dayStart, lt: addMinutes(dayStart, 24 * 60) },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    },
    select: { startTime: true },
  });
  const taken = new Set(booked.map((b) => b.startTime.toISOString()));

  const slots: Slot[] = [];
  for (const w of windows) {
    for (let m = w.startMinute; m + w.slotMinutes <= w.endMinute; m += w.slotMinutes) {
      const start = istInstant(dateStr, m);
      if (start.getTime() < Date.now()) continue;
      const end = addMinutes(start, w.slotMinutes);
      slots.push({
        start: start.toISOString(),
        end: end.toISOString(),
        label: new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(start),
        available: !taken.has(start.toISOString()),
      });
    }
  }
  return slots;
}

export type BookingInput = {
  doctorId: string;
  patientId: string;
  startTime: string;
  type?: "CONSULTATION" | "FOLLOW_UP" | "EMERGENCY";
  reason?: string;
};

/**
 * Books an appointment. Concurrency is handled by the (doctorId, startTime)
 * unique constraint inside a transaction: two simultaneous requests for the
 * same slot → exactly one wins, the other receives SLOT_UNAVAILABLE.
 */
export async function bookAppointment(user: SessionUser, input: BookingInput) {
  const doctor = await prisma.doctor.findFirst({
    where: { id: input.doctorId, ...(user.role === "SUPER_ADMIN" ? {} : { hospitalId: user.hospitalId! }) },
    include: { user: true, department: true },
  });
  if (!doctor) throw notFound("Doctor not found for this hospital.");

  const patient = await prisma.patient.findFirst({
    where: { id: input.patientId, hospitalId: doctor.hospitalId },
    include: { user: true },
  });
  if (!patient) throw notFound("Patient not found for this hospital.");

  // Patients may only book for themselves.
  if (user.role === "PATIENT" && patient.id !== user.patientId) {
    throw forbidden("Patients can only book their own appointments.");
  }

  const start = new Date(input.startTime);
  if (Number.isNaN(start.getTime())) throw conflict("INVALID_SLOT", "The selected slot is invalid.");
  if (start.getTime() < Date.now()) throw conflict("SLOT_IN_PAST", "That slot is in the past.");

  const type = input.type ?? "CONSULTATION";
  const slotMinutes = SLOT_MINUTES;
  const end = addMinutes(start, slotMinutes);

  if (type !== "EMERGENCY") {
    const weekday = istParts(start).weekday;
    const minutes = istParts(start).minutesOfDay;
    const window = await prisma.doctorAvailability.findFirst({
      where: { doctorId: doctor.id, weekday, startMinute: { lte: minutes }, endMinute: { gte: minutes + slotMinutes } },
    });
    if (!window) throw conflict("SLOT_UNAVAILABLE", "The doctor does not consult at that time.");
  }

  // A patient cannot hold two overlapping appointments with any doctor.
  const patientClash = await prisma.appointment.findFirst({
    where: {
      patientId: patient.id,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startTime: { lt: end },
      endTime: { gt: start },
    },
  });
  if (patientClash) {
    throw conflict("PATIENT_BUSY", "The patient already has an appointment in this slot.");
  }

  let appointment;
  try {
    appointment = await prisma.appointment.create({
      data: {
        hospitalId: doctor.hospitalId,
        doctorId: doctor.id,
        patientId: patient.id,
        departmentId: doctor.departmentId,
        startTime: start,
        endTime: end,
        status: type === "EMERGENCY" ? "CONFIRMED" : "PENDING",
        type,
        reason: input.reason,
        feePaise: doctor.consultationFeePaise,
        createdById: user.id,
      },
      include: { doctor: { include: { user: true } }, patient: { include: { user: true } } },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      throw conflict("SLOT_UNAVAILABLE", "This slot was just booked by another patient.");
    }
    throw error;
  }

  await notify({
    hospitalId: doctor.hospitalId,
    userId: patient.userId,
    title: "Appointment confirmed",
    body: `Your appointment with Dr. ${doctor.user.fullName} is booked for ${new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(start)} (${type.toLowerCase()}).`,
    entityType: "Appointment",
    entityId: appointment.id,
    channels: ["IN_APP", "EMAIL", "SMS"],
  });

  return appointment;
}
