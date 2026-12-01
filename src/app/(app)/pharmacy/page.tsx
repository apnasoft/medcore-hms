import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { stockSummary } from "@/lib/pharmacy";
import { dateOnly, dateTime, money } from "@/lib/client";
import { DispenseButton } from "./dispense-button";

export default async function PharmacyPage() {
  const user = await getSessionUser();
  if (!user) return null;
  if (!user.hospitalId) {
    return <div className="card">Select a hospital to manage its pharmacy.</div>;
  }

  const [stock, queue] = await Promise.all([
    stockSummary(user.hospitalId),
    prisma.prescription.findMany({
      where: { hospitalId: user.hospitalId, status: "ISSUED" },
      include: {
        items: true,
        patient: { include: { user: true } },
        doctor: { include: { user: true } },
        medicalRecord: { include: { appointment: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 30,
    }),
  ]);

  const lowStock = stock.filter((m) => m.lowStock);
  const expiring = stock.filter(
    (m) => m.nearestExpiry && m.nearestExpiry.getTime() - Date.now() < 30 * 24 * 3600_000,
  );
  const expiredValue = stock.reduce((sum, m) => sum + m.expiredQuantity, 0);
  const canDispense = can(user.role, "prescription:dispense");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pharmacy</h1>
          <p>FIFO dispensing, expiry control and stock alerts.</p>
        </div>
        <span className="pill">{stock.length} medicines</span>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Pending prescriptions</div>
          <div className="value">{queue.length}</div>
          <div className="hint">Awaiting dispensing</div>
        </div>
        <div className="kpi">
          <div className="label">Low stock</div>
          <div className="value">{lowStock.length}</div>
          <div className="hint">At or below reorder level</div>
        </div>
        <div className="kpi">
          <div className="label">Expiring / expired</div>
          <div className="value">{expiring.length}</div>
          <div className="hint">{expiredValue} expired units excluded</div>
        </div>
        <div className="kpi">
          <div className="label">Stock value</div>
          <div className="value">{money(stock.reduce((sum, m) => sum + m.quantity * m.mrpPaise, 0))}</div>
          <div className="hint">At MRP</div>
        </div>
      </div>

      <div className="stack" style={{ gridTemplateColumns: "1.1fr 1fr" }}>
        <div className="card tight">
          <div className="card-head">
            <h3>Dispensing queue</h3>
            <span className="badge amber">{queue.length} pending</span>
          </div>
          {queue.length === 0 ? (
            <div className="empty">No prescriptions waiting.</div>
          ) : (
            <div className="card-body">
              <div className="timeline">
                {queue.map((prescription) => (
                  <div key={prescription.id} className="timeline-item">
                    <div className="spread">
                      <div>
                        <strong>{prescription.patient.user.fullName}</strong>
                        <div className="small muted">
                          {prescription.patient.mrn} · Dr. {prescription.doctor.user.fullName} ·{" "}
                          {dateTime(prescription.createdAt)}
                        </div>
                      </div>
                      {canDispense ? <DispenseButton id={prescription.id} /> : <span className="badge amber">Pending</span>}
                    </div>
                    <ul className="small" style={{ margin: "8px 0 0 18px", padding: 0 }}>
                      {prescription.items.map((item) => (
                        <li key={item.id}>
                          {item.medicineName} — {item.dosage}, {item.frequency}, {item.durationDays}d · qty {item.quantity}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card tight">
          <div className="card-head">
            <h3>Stock on hand</h3>
          </div>
          <table>
            <thead>
              <tr>
                <th>Medicine</th>
                <th>Stock</th>
                <th>Nearest expiry</th>
              </tr>
            </thead>
            <tbody>
              {stock.slice(0, 14).map((medicine) => (
                <tr key={medicine.id}>
                  <td>
                    <strong>{medicine.name}</strong>
                    <div className="small muted">{medicine.strength ?? medicine.form}</div>
                  </td>
                  <td>
                    <span className={`badge ${medicine.lowStock ? "red" : "green"}`}>{medicine.quantity}</span>
                    {medicine.expiredQuantity > 0 ? (
                      <div className="small muted">{medicine.expiredQuantity} expired</div>
                    ) : null}
                  </td>
                  <td className="small">
                    {medicine.nearestExpiry ? dateOnly(medicine.nearestExpiry) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
