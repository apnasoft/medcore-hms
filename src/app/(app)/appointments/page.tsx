import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { addMinutes, formatIst, startOfIstDay, todayIst } from "@/lib/time";
import { dateTime, timeOnly } from "@/lib/client";
import { can } from "@/lib/rbac";
import { AppointmentActions } from "./appointment-actions";
import { BookingPanel } from "./booking-panel";

function badgeFor(status: string) {
  const map: Record<string, string> = {
    COMPLETED: "green",
    CONFIRMED: "blue",
    PENDING: "amber",
    IN_PROGRESS: "blue",
    CANCELLED: "red",
    NO_SHOW: "gray",
  };
  return <span className={`badge ${map[status] ?? "gray"}`}>{status.replaceAll("_", " ")}</span>;
}

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; status?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) return null;
  const params = await searchParams;
  const date = params.date ?? todayIst();
  const status = params.status;
  const dayStart = startOfIstDay(date);
  const dayEnd = addMinutes(dayStart, 24 * 60);

  const [appointments, doctors, patients] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
        ...(user.role === "DOCTOR" ? { doctorId: user.doctorId ?? "none" } : {}),
        ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
        ...(status ? { status } : {}),
        startTime: { gte: dayStart, lt: dayEnd },
      },
      include: {
        doctor: { include: { user: true, department: true } },
        patient: { include: { user: true } },
        medicalRecord: { select: { id: true } },
      },
      orderBy: { startTime: "asc" },
    }),
    prisma.doctor.findMany({
      where: { ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}) },
      include: { user: true, department: true },
      orderBy: { user: { fullName: "asc" } },
    }),
    can(user.role, "patient:read")
      ? prisma.patient.findMany({
          where: { ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}) },
          include: { user: true },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : Promise.resolve([]),
  ]);

  const canBook = can(user.role, "appointment:write");
  const canChangeStatus = can(user.role, "appointment:status");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Appointments</h1>
          <p>
            {formatIst(dayStart, { dateOnly: true })} · {appointments.length} on the schedule
          </p>
        </div>
        <form method="get" className="row">
          <input type="date" name="date" defaultValue={date} style={{ width: 165 }} />
          <select name="status" defaultValue={status ?? ""} style={{ width: 160 }}>
            <option value="">All statuses</option>
            {["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"].map((value) => (
              <option key={value} value={value}>
                {value.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <button className="btn ghost small" type="submit">
            Filter
          </button>
        </form>
      </div>

      <div className="stack" style={{ gridTemplateColumns: canBook ? "1.6fr 1fr" : "1fr" }}>
        <div className="card tight">
          <div className="card-head">
            <h3>Schedule</h3>
            <span className="badge gray">{date}</span>
          </div>
          {appointments.length === 0 ? (
            <div className="empty">No appointments match this filter.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {appointments.map((appointment) => (
                  <tr key={appointment.id}>
                    <td className="mono">{timeOnly(appointment.startTime)}</td>
                    <td>
                      <strong>{appointment.patient.user.fullName}</strong>
                      <div className="small muted">{appointment.patient.mrn}</div>
                    </td>
                    <td>
                      Dr. {appointment.doctor.user.fullName}
                      <div className="small muted">{appointment.doctor.department.name}</div>
                    </td>
                    <td>
                      <span className="badge gray">{appointment.type}</span>
                    </td>
                    <td>{badgeFor(appointment.status)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {user.role === "DOCTOR" || user.role === "NURSE" ? (
                        <Link className="btn ghost small" href={`/encounters/${appointment.id}`}>
                          {appointment.medicalRecord ? "Record" : "Encounter"}
                        </Link>
                      ) : null}
                      {canChangeStatus ? (
                        <AppointmentActions
                          id={appointment.id}
                          status={appointment.status}
                          isDoctor={user.role === "DOCTOR"}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {canBook ? (
          <BookingPanel
            doctors={doctors.map((doctor) => ({
              id: doctor.id,
              name: doctor.user.fullName,
              department: doctor.department.name,
              feePaise: doctor.consultationFeePaise,
            }))}
            patients={
              user.role === "PATIENT"
                ? []
                : patients.map((patient) => ({
                    id: patient.id,
                    name: patient.user.fullName,
                    mrn: patient.mrn,
                  }))
            }
            selfBooking={user.role === "PATIENT"}
          />
        ) : null}
      </div>
    </>
  );
}
