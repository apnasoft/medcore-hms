import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dateOnly, dateTime } from "@/lib/client";
import { EncounterForm } from "./encounter-form";

export default async function EncounterPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return null;
  const { id } = await params;

  const appointment = await prisma.appointment.findFirst({
    where: { id, ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}) },
    include: {
      patient: { include: { user: true } },
      doctor: { include: { user: true, department: true } },
      department: true,
      medicalRecord: {
        include: {
          prescriptions: { include: { items: true } },
          labOrders: { include: { test: true } },
        },
      },
      invoice: { include: { items: true } },
    },
  });
  if (!appointment) notFound();

  const [medicines, labTests] = await Promise.all([
    prisma.medicine.findMany({
      where: { hospitalId: appointment.hospitalId },
      include: { batches: true },
      orderBy: { name: "asc" },
    }),
    prisma.labTest.findMany({
      where: { hospitalId: appointment.hospitalId },
      orderBy: { name: "asc" },
    }),
  ]);

  const record = appointment.medicalRecord;
  const isOwner = user.role === "DOCTOR" && user.doctorId === appointment.doctorId;
  const canWrite = user.role === "SUPER_ADMIN" || isOwner;
  const patient = appointment.patient;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Encounter · {patient.user.fullName}</h1>
          <p>
            {patient.mrn} · {patient.gender} · {dateOnly(patient.dob)} ·{" "}
            {dateTime(appointment.startTime)}
          </p>
        </div>
        <div className="row">
          <Link className="btn ghost" href="/appointments">
            Back to schedule
          </Link>
          <Link className="btn ghost" href={`/patients/${patient.id}`}>
            Patient chart
          </Link>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Doctor</div>
          <div className="value" style={{ fontSize: 17 }}>
            Dr. {appointment.doctor.user.fullName}
          </div>
          <div className="hint">{appointment.doctor.department.name}</div>
        </div>
        <div className="kpi">
          <div className="label">Status</div>
          <div className="value" style={{ fontSize: 17 }}>
            {appointment.status.replaceAll("_", " ")}
          </div>
          <div className="hint">{appointment.type}</div>
        </div>
        <div className="kpi">
          <div className="label">Allergies</div>
          <div className="value" style={{ fontSize: 15 }}>
            {patient.allergies ?? "None"}
          </div>
          <div className="hint">Recorded at registration</div>
        </div>
        <div className="kpi">
          <div className="label">Invoice</div>
          <div className="value" style={{ fontSize: 15 }}>
            {appointment.invoice ? appointment.invoice.status.replaceAll("_", " ") : "Not raised"}
          </div>
          <div className="hint">{appointment.invoice ? appointment.invoice.number : "Generated on completion"}</div>
        </div>
      </div>

      {record ? (
        <div className="stack" style={{ gridTemplateColumns: "1.4fr 1fr" }}>
          <div className="card">
            <div className="spread">
              <h3>Medical record</h3>
              <span className="badge green">Append-only</span>
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Written {dateTime(record.createdAt)}
            </div>

            <div className="divider" />
            <div className="grid-2">
              <div>
                <div className="small muted">Chief complaint</div>
                <p>{record.chiefComplaint}</p>
              </div>
              <div>
                <div className="small muted">Diagnosis</div>
                <p>
                  {record.diagnosis}
                  {record.icd10 ? ` (${record.icd10})` : ""}
                </p>
              </div>
            </div>
            <div className="grid-2">
              <div>
                <div className="small muted">Symptoms</div>
                <p>{record.symptoms ?? "—"}</p>
              </div>
              <div>
                <div className="small muted">Follow-up</div>
                <p>{record.followUpDate ? dateOnly(record.followUpDate) : "—"}</p>
              </div>
            </div>

            <div className="divider" />
            <div className="small muted">Vitals</div>
            {(() => {
              const vitals = record.vitals ? JSON.parse(record.vitals) : {};
              return (
                <div className="row" style={{ gap: 18, marginTop: 6 }}>
                  <span>BP {vitals.bp ?? "—"}</span>
                  <span>Pulse {vitals.pulse ?? "—"} bpm</span>
                  <span>Temp {vitals.temperatureC ?? "—"} °C</span>
                  <span>SpO₂ {vitals.spo2 ?? "—"} %</span>
                  <span>Height {vitals.heightCm ?? "—"} cm</span>
                  <span>Weight {vitals.weightKg ?? "—"} kg</span>
                  <span>
                    <strong>BMI {record.bmi ?? "—"}</strong>
                  </span>
                </div>
              );
            })()}

            {record.treatmentPlan ? (
              <>
                <div className="divider" />
                <div className="small muted">Treatment plan</div>
                <p>{record.treatmentPlan}</p>
              </>
            ) : null}
            {record.notes ? (
              <>
                <div className="divider" />
                <div className="small muted">Clinical notes</div>
                <p>{record.notes}</p>
              </>
            ) : null}
          </div>

          <div className="stack">
            {record.prescriptions.map((prescription) => (
              <div key={prescription.id} className="card tight">
                <div className="card-head">
                  <h3>Prescription</h3>
                  <span className={`badge ${prescription.status === "DISPENSED" ? "green" : "amber"}`}>
                    {prescription.status}
                  </span>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Dose</th>
                      <th>Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prescription.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.medicineName}</strong>
                          <div className="small muted">
                            {item.frequency} × {item.durationDays} days
                          </div>
                        </td>
                        <td className="small">{item.dosage}</td>
                        <td>{item.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="card-body">
                  <Link className="btn ghost small" href="/pharmacy">
                    Open pharmacy queue
                  </Link>
                </div>
              </div>
            ))}

            {record.labOrders.map((order) => (
              <div key={order.id} className="card">
                <div className="spread">
                  <strong>{order.test.name}</strong>
                  <span className={`badge ${order.flag === "HIGH" || order.flag === "LOW" ? "red" : "gray"}`}>
                    {order.status.replaceAll("_", " ")}
                  </span>
                </div>
                <div className="small muted" style={{ marginTop: 4 }}>
                  Reference {order.test.refLow ?? "—"}–{order.test.refHigh ?? "—"} {order.test.unit ?? ""}
                </div>
                <div className="mono" style={{ fontSize: 20, marginTop: 6 }}>
                  {order.resultValue ?? "Pending"} {order.resultUnit ?? ""}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : canWrite ? (
        <EncounterForm
          appointmentId={appointment.id}
          patientName={patient.user.fullName}
          medicines={medicines.map((medicine) => ({
            id: medicine.id,
            name: medicine.name,
            form: medicine.form,
            strength: medicine.strength,
            pricePaise: medicine.mrpPaise,
            inStock: medicine.batches
              .filter((b) => !b.quarantined && b.expiryDate.getTime() > Date.now())
              .reduce((sum, b) => sum + b.quantity, 0),
          }))}
          labTests={labTests.map((test) => ({
            id: test.id,
            name: test.name,
            pricePaise: test.pricePaise,
            unit: test.unit,
          }))}
        />
      ) : (
        <div className="card">Only the treating doctor can write this encounter.</div>
      )}
    </>
  );
}
