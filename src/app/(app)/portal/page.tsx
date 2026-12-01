import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dateOnly, dateTime, money } from "@/lib/client";
import { PayButton } from "../billing/pay-button";

export default async function PortalPage() {
  const user = await getSessionUser();
  if (!user || !user.patientId) {
    return <div className="card">This portal is available to patients.</div>;
  }

  const [patient, appointments, records, prescriptions, labOrders, invoices] = await Promise.all([
    prisma.patient.findUnique({ where: { id: user.patientId }, include: { user: true } }),
    prisma.appointment.findMany({
      where: { patientId: user.patientId },
      include: { doctor: { include: { user: true, department: true } } },
      orderBy: { startTime: "desc" },
      take: 12,
    }),
    prisma.medicalRecord.findMany({
      where: { patientId: user.patientId },
      include: { doctor: { include: { user: true } } },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.prescription.findMany({
      where: { patientId: user.patientId },
      include: { items: true, doctor: { include: { user: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    prisma.labOrder.findMany({
      where: { patientId: user.patientId },
      include: { test: true, doctor: { include: { user: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.invoice.findMany({
      where: { patientId: user.patientId },
      include: { items: true },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const upcoming = appointments.filter((appointment) => appointment.startTime > new Date());
  const due = invoices.reduce((sum, invoice) => sum + (invoice.totalPaise - invoice.paidPaise), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{patient?.user.fullName}</h1>
          <p>
            {patient?.mrn} · {patient?.gender} · {patient ? dateOnly(patient.dob) : ""} ·{" "}
            {patient?.bloodGroup ?? "—"}
          </p>
        </div>
        <Link className="btn" href="/appointments">
          Book appointment
        </Link>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Next visit</div>
          <div className="value" style={{ fontSize: 17 }}>
            {upcoming[0] ? dateTime(upcoming[0].startTime) : "Not scheduled"}
          </div>
          <div className="hint">
            {upcoming[0] ? `Dr. ${upcoming[0].doctor.user.fullName}` : "Book a consultation"}
          </div>
        </div>
        <div className="kpi">
          <div className="label">Visits</div>
          <div className="value">{records.length}</div>
          <div className="hint">Clinical records</div>
        </div>
        <div className="kpi">
          <div className="label">Prescriptions</div>
          <div className="value">{prescriptions.length}</div>
          <div className="hint">Issued to you</div>
        </div>
        <div className="kpi">
          <div className="label">Amount due</div>
          <div className="value">{money(due)}</div>
          <div className="hint">Across {invoices.length} invoices</div>
        </div>
      </div>

      <div className="stack" style={{ gridTemplateColumns: "1.3fr 1fr" }}>
        <div className="stack">
          <div className="card tight">
            <div className="card-head">
              <h3>Appointments</h3>
            </div>
            {appointments.length === 0 ? (
              <div className="empty">No appointments yet.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Doctor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.slice(0, 8).map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="mono small">{dateTime(appointment.startTime)}</td>
                      <td>
                        Dr. {appointment.doctor.user.fullName}
                        <div className="small muted">{appointment.doctor.department.name}</div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            appointment.status === "COMPLETED"
                              ? "green"
                              : appointment.status === "CANCELLED"
                                ? "red"
                                : "amber"
                          }`}
                        >
                          {appointment.status.replaceAll("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card tight">
            <div className="card-head">
              <h3>Lab reports</h3>
            </div>
            {labOrders.length === 0 ? (
              <div className="empty">No investigations ordered.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Test</th>
                    <th>Result</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {labOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        {order.test.name}
                        <div className="small muted">
                          {order.test.refLow ?? "—"}–{order.test.refHigh ?? "—"} {order.test.unit ?? ""}
                        </div>
                      </td>
                      <td className="mono">
                        {order.resultValue != null ? `${order.resultValue} ${order.resultUnit ?? ""}` : "—"}
                      </td>
                      <td>
                        <span className={`badge ${order.status === "APPROVED" ? "green" : "amber"}`}>
                          {order.status.replaceAll("_", " ")}
                        </span>
                        {order.flag && order.flag !== "NORMAL" ? (
                          <span className="badge red" style={{ marginLeft: 4 }}>
                            {order.flag}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="stack">
          <div className="card tight">
            <div className="card-head">
              <h3>Invoices</h3>
            </div>
            {invoices.length === 0 ? (
              <div className="empty">No bills yet.</div>
            ) : (
              <div className="card-body">
                {invoices.map((invoice) => {
                  const outstanding = invoice.totalPaise - invoice.paidPaise;
                  return (
                    <div key={invoice.id} className="timeline-item" style={{ marginBottom: 10 }}>
                      <div className="spread">
                        <strong className="mono small">{invoice.number}</strong>
                        <span
                          className={`badge ${invoice.status === "PAID" ? "green" : "amber"}`}
                        >
                          {invoice.status.replaceAll("_", " ")}
                        </span>
                      </div>
                      <div className="small muted">{dateTime(invoice.createdAt)}</div>
                      <div className="spread" style={{ marginTop: 6 }}>
                        <span>{money(invoice.totalPaise)}</span>
                        {outstanding > 0 ? <PayButton id={invoice.id} duePaise={outstanding} /> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card tight">
            <div className="card-head">
              <h3>Prescriptions</h3>
            </div>
            <div className="card-body">
              {prescriptions.length === 0 ? (
                <p className="small muted">No prescriptions yet.</p>
              ) : null}
              {prescriptions.map((prescription) => (
                <div key={prescription.id} style={{ marginBottom: 12 }}>
                  <div className="spread small">
                    <strong>Dr. {prescription.doctor.user.fullName}</strong>
                    <span className="badge gray">{prescription.status}</span>
                  </div>
                  <ul className="small" style={{ margin: "6px 0 0 18px", padding: 0 }}>
                    {prescription.items.map((item) => (
                      <li key={item.id}>
                        {item.medicineName} — {item.dosage}, {item.frequency}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
