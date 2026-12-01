import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { addMinutes, formatIst, startOfIstDay, todayIst } from "@/lib/time";
import { money, dateTime, timeOnly } from "@/lib/client";

function statusBadge(status: string) {
  const map: Record<string, string> = {
    COMPLETED: "green",
    CONFIRMED: "blue",
    PENDING: "amber",
    IN_PROGRESS: "blue",
    CANCELLED: "red",
    NO_SHOW: "gray",
    PAID: "green",
    ISSUED: "amber",
    PARTIALLY_PAID: "amber",
    DRAFT: "gray",
    DISPENSED: "green",
    APPROVED: "green",
  };
  return <span className={`badge ${map[status] ?? "gray"}`}>{status.replaceAll("_", " ")}</span>;
}

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) return null;

  const today = todayIst();
  const dayStart = startOfIstDay(today);
  const dayEnd = addMinutes(dayStart, 24 * 60);

  if (user.role === "DOCTOR" && user.doctorId) {
    const [todayAppointments, pendingLab, recentRecords] = await Promise.all([
      prisma.appointment.findMany({
        where: { doctorId: user.doctorId, startTime: { gte: dayStart, lt: dayEnd } },
        include: { patient: { include: { user: true } } },
        orderBy: { startTime: "asc" },
      }),
      prisma.labOrder.findMany({
        where: { doctorId: user.doctorId, status: { in: ["RESULT_UPLOADED", "APPROVED"] } },
        include: { test: true, patient: { include: { user: true } } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.medicalRecord.findMany({
        where: { doctorId: user.doctorId },
        include: { patient: { include: { user: true } } },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    const completed = todayAppointments.filter((a) => a.status === "COMPLETED").length;

    return (
      <>
        <div className="page-head">
          <div>
            <h1>Good day, Dr. {user.fullName.split(" ")[0]}</h1>
            <p>
              {formatIst(dayStart, { dateOnly: true })} · {todayAppointments.length} appointments today ·{" "}
              {completed} completed
            </p>
          </div>
          <Link className="btn" href="/appointments">
            Open schedule
          </Link>
        </div>

        <div className="kpi-grid">
          <div className="kpi accent">
            <div className="label">Today&apos;s list</div>
            <div className="value">{todayAppointments.length}</div>
            <div className="hint">Patients booked with you</div>
          </div>
          <div className="kpi">
            <div className="label">Completed</div>
            <div className="value">{completed}</div>
            <div className="hint">Encounters closed</div>
          </div>
          <div className="kpi">
            <div className="label">Reports to review</div>
            <div className="value">{pendingLab.length}</div>
            <div className="hint">Lab results ready</div>
          </div>
          <div className="kpi">
            <div className="label">Records written</div>
            <div className="value">{recentRecords.length}</div>
            <div className="hint">Most recent encounters</div>
          </div>
        </div>

        <div className="stack" style={{ gridTemplateColumns: "1.4fr 1fr" }}>
          <div className="card tight">
            <div className="card-head">
              <h3>Today&apos;s appointments</h3>
              <span className="badge blue">{formatIst(dayStart, { dateOnly: true })}</span>
            </div>
            {todayAppointments.length === 0 ? (
              <div className="empty">No appointments booked for today.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Patient</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {todayAppointments.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="mono">{timeOnly(appointment.startTime)}</td>
                      <td>
                        <strong>{appointment.patient.user.fullName}</strong>
                        <div className="small muted">{appointment.patient.mrn}</div>
                      </td>
                      <td>{statusBadge(appointment.status)}</td>
                      <td style={{ textAlign: "right" }}>
                        <Link className="btn ghost small" href={`/encounters/${appointment.id}`}>
                          {appointment.status === "COMPLETED" ? "View record" : "Start encounter"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="stack">
            <div className="card tight">
              <div className="card-head">
                <h3>Lab reports</h3>
                <Link className="small" href="/lab">
                  Open lab
                </Link>
              </div>
              {pendingLab.length === 0 ? (
                <div className="empty">No reports waiting.</div>
              ) : (
                <div style={{ padding: "6px 0" }}>
                  {pendingLab.map((order) => (
                    <div key={order.id} className="stat-line" style={{ padding: "9px 16px" }}>
                      <div>
                        <strong>{order.test.name}</strong>
                        <div className="small muted">{order.patient.user.fullName}</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="mono">
                          {order.resultValue ?? "—"} {order.test.unit ?? ""}
                        </div>
                        {order.flag ? (
                          <span className={`badge ${order.flag === "NORMAL" ? "green" : "red"}`}>{order.flag}</span>
                        ) : (
                          <span className="badge amber">{order.status.replaceAll("_", " ")}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h3>Recent encounters</h3>
              <div className="timeline" style={{ marginTop: 10 }}>
                {recentRecords.map((record) => (
                  <div key={record.id} className="timeline-item">
                    <div className="spread">
                      <strong>{record.patient.user.fullName}</strong>
                      <span className="small muted">{dateTime(record.createdAt)}</span>
                    </div>
                    <div className="small muted">{record.diagnosis}</div>
                  </div>
                ))}
                {recentRecords.length === 0 ? (
                  <p className="small muted">No encounters written yet.</p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  // ------------------------------------------------------------- admin view
  if (["SUPER_ADMIN", "HOSPITAL_ADMIN", "ACCOUNTANT", "RECEPTIONIST", "NURSE"].includes(user.role)) {
    const hospitalId = user.hospitalId ?? undefined;
    const monthStart = new Date(dayStart);
    monthStart.setUTCDate(1);

    const [todayCount, revenue, doctors, lowStock, activity, upcoming, outstanding] = await Promise.all([
      prisma.appointment.count({ where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: dayStart, lt: dayEnd } } }),
      prisma.payment.aggregate({
        _sum: { amountPaise: true },
        where: { ...(hospitalId ? { invoice: { hospitalId } } : {}), createdAt: { gte: monthStart } },
      }),
      prisma.doctor.count({ where: { ...(hospitalId ? { hospitalId } : {}) } }),
      prisma.medicine.findMany({
        where: { ...(hospitalId ? { hospitalId } : {}) },
        include: { batches: true },
        take: 40,
      }),
      prisma.auditLog.findMany({
        where: { ...(hospitalId ? { hospitalId } : {}) },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.appointment.findMany({
        where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: new Date() } },
        include: { doctor: { include: { user: true } }, patient: { include: { user: true } } },
        orderBy: { startTime: "asc" },
        take: 6,
      }),
      prisma.invoice.aggregate({
        _sum: { totalPaise: true, paidPaise: true },
        where: { ...(hospitalId ? { hospitalId } : {}), status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
      }),
    ]);

    const low = lowStock
      .map((medicine) => ({
        name: medicine.name,
        quantity: medicine.batches
          .filter((b) => !b.quarantined && b.expiryDate.getTime() > Date.now())
          .reduce((sum, b) => sum + b.quantity, 0),
        reorderLevel: medicine.reorderLevel,
      }))
      .filter((m) => m.quantity <= m.reorderLevel)
      .slice(0, 5);

    const due = (outstanding._sum.totalPaise ?? 0) - (outstanding._sum.paidPaise ?? 0);

    return (
      <>
        <div className="page-head">
          <div>
            <h1>{user.hospitalName ?? "Platform overview"}</h1>
            <p>Live operational snapshot for {formatIst(dayStart, { dateOnly: true })}.</p>
          </div>
          <div className="row">
            <Link className="btn ghost" href="/billing">
              Billing
            </Link>
            <Link className="btn" href="/appointments">
              Book appointment
            </Link>
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi accent">
            <div className="label">Appointments today</div>
            <div className="value">{todayCount}</div>
            <div className="hint">Across all departments</div>
          </div>
          <div className="kpi">
            <div className="label">Revenue this month</div>
            <div className="value">{money(revenue._sum.amountPaise ?? 0)}</div>
            <div className="hint">Payments collected</div>
          </div>
          <div className="kpi">
            <div className="label">Outstanding</div>
            <div className="value">{money(due)}</div>
            <div className="hint">Unpaid invoices</div>
          </div>
          <div className="kpi">
            <div className="label">Active doctors</div>
            <div className="value">{doctors}</div>
            <div className="hint">Consultants on the roster</div>
          </div>
        </div>

        <div className="stack" style={{ gridTemplateColumns: "1.5fr 1fr" }}>
          <div className="card tight">
            <div className="card-head">
              <h3>Upcoming appointments</h3>
              <Link className="small" href="/appointments">
                View all
              </Link>
            </div>
            {upcoming.length === 0 ? (
              <div className="empty">Nothing on the calendar yet.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Patient</th>
                    <th>Doctor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="mono">{dateTime(appointment.startTime)}</td>
                      <td>{appointment.patient.user.fullName}</td>
                      <td>Dr. {appointment.doctor.user.fullName}</td>
                      <td>{statusBadge(appointment.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="stack">
            <div className="card tight">
              <div className="card-head">
                <h3>Low stock</h3>
                <Link className="small" href="/pharmacy">
                  Pharmacy
                </Link>
              </div>
              {low.length === 0 ? (
                <div className="empty">All medicines above reorder level.</div>
              ) : (
                <div style={{ padding: "4px 0" }}>
                  {low.map((item) => (
                    <div key={item.name} className="stat-line" style={{ padding: "9px 16px" }}>
                      <span>{item.name}</span>
                      <span className="mono small">
                        {item.quantity} / {item.reorderLevel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card tight">
              <div className="card-head">
                <h3>Recent activity</h3>
              </div>
              {activity.length === 0 ? (
                <div className="empty">No audit entries yet.</div>
              ) : (
                <div style={{ padding: "4px 0" }}>
                  {activity.map((entry) => (
                    <div key={entry.id} className="stat-line" style={{ padding: "8px 16px" }}>
                      <span className="small">{entry.action}</span>
                      <span className="small muted">{dateTime(entry.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  // ------------------------------------------------------------ patient view
  const patientId = user.patientId;
  const [nextAppointment, records, invoices] = await Promise.all([
    prisma.appointment.findFirst({
      where: { patientId: patientId ?? "none", startTime: { gte: new Date() } },
      include: { doctor: { include: { user: true, department: true } } },
      orderBy: { startTime: "asc" },
    }),
    prisma.medicalRecord.findMany({
      where: { patientId: patientId ?? "none" },
      include: { doctor: { include: { user: true } } },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    prisma.invoice.findMany({
      where: { patientId: patientId ?? "none" },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hello, {user.fullName.split(" ")[0]}</h1>
          <p>Your health record, appointments and bills in one place.</p>
        </div>
        <Link className="btn" href="/portal">
          Open my portal
        </Link>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Next appointment</div>
          <div className="value" style={{ fontSize: 20 }}>
            {nextAppointment ? dateTime(nextAppointment.startTime) : "None"}
          </div>
          <div className="hint">
            {nextAppointment ? `Dr. ${nextAppointment.doctor.user.fullName}` : "Book a consultation"}
          </div>
        </div>
        <div className="kpi">
          <div className="label">Records</div>
          <div className="value">{records.length}</div>
          <div className="hint">Visits on file</div>
        </div>
        <div className="kpi">
          <div className="label">Invoices</div>
          <div className="value">{invoices.length}</div>
          <div className="hint">Recent bills</div>
        </div>
        <div className="kpi">
          <div className="label">Due</div>
          <div className="value">
            {money(invoices.reduce((sum, invoice) => sum + (invoice.totalPaise - invoice.paidPaise), 0))}
          </div>
          <div className="hint">Outstanding balance</div>
        </div>
      </div>

      <div className="card tight">
        <div className="card-head">
          <h3>Recent visits</h3>
        </div>
        {records.length === 0 ? (
          <div className="empty">No visits recorded yet.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Doctor</th>
                <th>Diagnosis</th>
                <th>BMI</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td className="mono">{dateTime(record.createdAt)}</td>
                  <td>Dr. {record.doctor.user.fullName}</td>
                  <td>{record.diagnosis}</td>
                  <td>{record.bmi ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
