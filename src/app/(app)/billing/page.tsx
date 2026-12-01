import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { dateTime, money } from "@/lib/client";
import { PayButton } from "./pay-button";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) return null;
  const { status } = await searchParams;

  const invoices = await prisma.invoice.findMany({
    where: {
      ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
      ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      patient: { include: { user: true } },
      appointment: { include: { doctor: { include: { user: true } } } },
      items: true,
      payments: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const totals = await prisma.invoice.aggregate({
    _sum: { totalPaise: true, paidPaise: true },
    where: {
      ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
      ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
      status: { not: "VOID" },
    },
  });

  const billed = totals._sum.totalPaise ?? 0;
  const collected = totals._sum.paidPaise ?? 0;
  const canPay = can(user.role, "billing:pay");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Billing</h1>
          <p>Invoices assembled from consultation, lab, pharmacy and room charges.</p>
        </div>
        <form method="get" className="row">
          <select name="status" defaultValue={status ?? ""} style={{ width: 170 }}>
            <option value="">All invoices</option>
            {["ISSUED", "PARTIALLY_PAID", "PAID", "VOID"].map((value) => (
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

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Billed</div>
          <div className="value">{money(billed)}</div>
          <div className="hint">{invoices.length} invoices in view</div>
        </div>
        <div className="kpi">
          <div className="label">Collected</div>
          <div className="value">{money(collected)}</div>
          <div className="hint">{billed ? Math.round((collected / billed) * 100) : 0}% realised</div>
        </div>
        <div className="kpi">
          <div className="label">Outstanding</div>
          <div className="value">{money(billed - collected)}</div>
          <div className="hint">Awaiting payment</div>
        </div>
        <div className="kpi">
          <div className="label">Average invoice</div>
          <div className="value">{money(invoices.length ? billed / invoices.length : 0)}</div>
          <div className="hint">Per visit</div>
        </div>
      </div>

      <div className="stack">
        {invoices.length === 0 ? (
          <div className="card empty">No invoices match this filter.</div>
        ) : null}
        {invoices.map((invoice) => {
          const due = invoice.totalPaise - invoice.paidPaise;
          return (
            <div key={invoice.id} className="card">
              <div className="spread">
                <div>
                  <div className="row">
                    <strong className="mono">{invoice.number}</strong>
                    <span
                      className={`badge ${
                        invoice.status === "PAID" ? "green" : invoice.status === "VOID" ? "gray" : "amber"
                      }`}
                    >
                      {invoice.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div className="small muted">
                    {invoice.patient.user.fullName} · {invoice.patient.mrn}
                    {invoice.appointment ? ` · Dr. ${invoice.appointment.doctor.user.fullName}` : ""} ·{" "}
                    {dateTime(invoice.createdAt)}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: "var(--navy)" }}>
                    {money(invoice.totalPaise)}
                  </div>
                  <div className="small muted">
                    {due > 0 ? `${money(due)} due` : "Settled"}
                  </div>
                  {due > 0 && canPay ? <PayButton id={invoice.id} duePaise={due} /> : null}
                </div>
              </div>

              <div className="divider" />
              <table>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Category</th>
                    <th style={{ textAlign: "right" }}>Qty</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.description}</td>
                      <td>
                        <span className="badge gray">{item.category}</span>
                      </td>
                      <td style={{ textAlign: "right" }}>{item.quantity}</td>
                      <td style={{ textAlign: "right" }} className="mono">
                        {money(item.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {invoice.payments.length ? (
                <div className="small muted" style={{ marginTop: 8 }}>
                  Payments:{" "}
                  {invoice.payments
                    .map((payment) => `${money(payment.amountPaise)} via ${payment.method}`)
                    .join(" · ")}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
