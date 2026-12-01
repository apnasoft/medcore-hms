import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { dateOnly, dateTime, money } from "@/lib/client";

export default async function PatientChart({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return null;
  const { id } = await params;

  const patient = await prisma.patient.findFirst({
    where: { id, ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}) },
    include: {
      user: true,
      medicalRecords: {
        include: {
          doctor: { include: { user: true, department: true } },
          prescriptions: { include: { items: true } },
          labOrders: { include: { test: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      invoices: { include: { items: true, payments: true }, orderBy: { createdAt: "desc" } },
      appointments: { orderBy: { startTime: "desc" }, take: 8 },
    },
  });
  if (!patient) notFound();

  const outstanding = patient.invoices.reduce(
    (sum, invoice) => sum + (invoice.totalPaise - invoice.paidPaise),
    0,
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{patient.user.fullName}</h1>
          <p>
            {patient.mrn} · {patient.gender} · {dateOnly(patient.dob)} ({Math.floor(
              (Date.now() - patient.dob.getTime()) / (365.25 * 24 * 3600_000),
            )} yrs)
          </p>
        </div>
        <div className="row">
          <Link className="btn ghost" href="/patients">
            Back to register
          </Link>
          {can(user.role, "appointment:write") ? (
            <Link className="btn" href="/appointments">
              Book visit
            </Link>
          ) : null}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Blood group</div>
          <div className="value">{patient.bloodGroup ?? "—"}</div>
          <div className="hint">{patient.allergies ? `Allergies: ${patient.allergies}` : "No allergies recorded"}</div>
        </div>
        <div className="kpi">
          <div className="label">Visits</div>
          <div className="value">{patient.medicalRecords.length}</div>
          <div className="hint">Encounter records</div>
        </div>
        <div className="kpi">
          <div className="label">Invoices</div>
          <div className="value">{patient.invoices.length}</div>
          <div className="hint">{money(outstanding)} outstanding</div>
        </div>
        <div className="kpi">
          <div className="label">Contact</div>
          <div className="value" style={{ fontSize: 15 }}>
            {patient.phone ?? "—"}
          </div>
          <div className="hint">{patient.user.email}</div>
        </div>
      </div>

      <div className="stack" style={{ gridTemplateColumns: "1.55fr 1fr" }}>
        <div className="stack">
          <div className="card tight">
            <div className="card-head">
              <h3>Clinical timeline</h3>
              <span className="badge gray">{patient.medicalRecords.length} records</span>
            </div>
            {patient.medicalRecords.length === 0 ? (
              <div className="empty">No encounters recorded for this patient.</div>
            ) : (
              <div className="card-body">
                <div className="timeline">
                  {patient.medicalRecords.map((record) => {
                    const vitals = record.vitals ? JSON.parse(record.vitals) : {};
                    return (
                      <div key={record.id} className="timeline-item">
                        <div className="spread">
                          <strong>{record.diagnosis}</strong>
                          <span className="small muted">{dateTime(record.createdAt)}</span>
                        </div>
                        <div className="small muted">
                          Dr. {record.doctor.user.fullName} · {record.doctor.department.name}
                          {record.icd10 ? ` · ICD-10 ${record.icd10}` : ""}
                        </div>
                        <div className="row small" style={{ marginTop: 8, gap: 14 }}>
                          <span>BP {vitals.bp ?? "—"}</span>
                          <span>Pulse {vitals.pulse ?? "—"}</span>
                          <span>Temp {vitals.temperatureC ?? "—"}°C</span>
                          <span>SpO₂ {vitals.spo2 ?? "—"}%</span>
                          <span>BMI {record.bmi ?? "—"}</span>
                        </div>
                        {record.treatmentPlan ? (
                          <div className="small" style={{ marginTop: 6 }}>
                            <strong>Plan:</strong> {record.treatmentPlan}
                          </div>
                        ) : null}
                        {record.prescriptions.map((prescription) => (
                          <div key={prescription.id} style={{ marginTop: 8 }}>
                            <span className={`badge ${prescription.status === "DISPENSED" ? "green" : "amber"}`}>
                              {prescription.status}
                            </span>
                            <ul className="small" style={{ margin: "6px 0 0 18px", padding: 0 }}>
                              {prescription.items.map((item) => (
                                <li key={item.id}>
                                  {item.medicineName} — {item.dosage}, {item.frequency} × {item.durationDays}d
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                        {record.labOrders.length ? (
                          <div className="small" style={{ marginTop: 8 }}>
                            {record.labOrders.map((order) => (
                              <div key={order.id} className="spread" style={{ padding: "2px 0" }}>
                                <span>
                                  {order.test.name} {order.resultValue != null ? `— ${order.resultValue} ${order.test.unit ?? ""}` : "— pending"}
                                </span>
                                {order.flag ? (
                                  <span className={`badge ${order.flag === "NORMAL" ? "green" : "red"}`}>{order.flag}</span>
                                ) : (
                                  <span className="badge gray">{order.status.replaceAll("_", " ")}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="stack">
          <div className="card tight">
            <div className="card-head">
              <h3>Invoices</h3>
            </div>
            {patient.invoices.length === 0 ? (
              <div className="empty">No invoices raised.</div>
            ) : (
              <table>
                <tbody>
                  {patient.invoices.slice(0, 6).map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <strong className="mono small">{invoice.number}</strong>
                        <div className="small muted">{dateTime(invoice.createdAt)}</div>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div>{money(invoice.totalPaise)}</div>
                        <span
                          className={`badge ${
                            invoice.status === "PAID" ? "green" : invoice.status === "VOID" ? "gray" : "amber"
                          }`}
                        >
                          {invoice.status.replaceAll("_", " ")}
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
              <h3>Recent appointments</h3>
            </div>
            <table>
              <tbody>
                {patient.appointments.map((appointment) => (
                  <tr key={appointment.id}>
                    <td className="small mono">{dateTime(appointment.startTime)}</td>
                    <td className="small" style={{ textAlign: "right" }}>
                      {appointment.status.replaceAll("_", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
