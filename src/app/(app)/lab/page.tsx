import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { dateTime } from "@/lib/client";
import { LabActions } from "./lab-actions";

const STATUS_COLUMNS = ["ORDERED", "SAMPLE_COLLECTED", "RESULT_UPLOADED", "APPROVED"] as const;

export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) return null;
  const { status } = await searchParams;
  const active = status && STATUS_COLUMNS.includes(status as (typeof STATUS_COLUMNS)[number]) ? status : "ALL";

  const orders = await prisma.labOrder.findMany({
    where: {
      ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
      ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
      ...(user.role === "DOCTOR" ? { doctorId: user.doctorId ?? "none" } : {}),
      ...(active !== "ALL" ? { status: active } : {}),
    },
    include: {
      test: true,
      patient: { include: { user: true } },
      doctor: { include: { user: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  const counts = await prisma.labOrder.groupBy({
    by: ["status"],
    _count: { _all: true },
    where: {
      ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
      ...(user.role === "DOCTOR" ? { doctorId: user.doctorId ?? "none" } : {}),
    },
  });

  const canUpdate = can(user.role, "lab:update");
  const canApprove = ["LAB_TECHNICIAN", "HOSPITAL_ADMIN", "SUPER_ADMIN"].includes(user.role);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Laboratory</h1>
          <p>Sample collection, result entry and report approval workflow.</p>
        </div>
        <div className="row">
          <a className={`btn small ${active === "ALL" ? "navy" : "ghost"}`} href="/lab">
            All
          </a>
          {STATUS_COLUMNS.map((value) => (
            <a
              key={value}
              className={`btn small ${active === value ? "navy" : "ghost"}`}
              href={`/lab?status=${value}`}
            >
              {value.replaceAll("_", " ")}
              {counts.find((c) => c.status === value) ? ` (${counts.find((c) => c.status === value)!._count._all})` : ""}
            </a>
          ))}
        </div>
      </div>

      <div className="card tight">
        <div className="card-head">
          <h3>Orders</h3>
          <span className="badge gray">{orders.length} shown</span>
        </div>
        {orders.length === 0 ? (
          <div className="empty">No lab orders in this view.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>Patient</th>
                <th>Doctor</th>
                <th>Result</th>
                <th>Flag</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <strong>{order.test.name}</strong>
                    <div className="small muted">
                      {order.test.code} · ref {order.test.refLow ?? "—"}–{order.test.refHigh ?? "—"} {order.test.unit ?? ""}
                    </div>
                  </td>
                  <td>
                    {order.patient.user.fullName}
                    <div className="small muted">{order.patient.mrn}</div>
                  </td>
                  <td className="small">Dr. {order.doctor.user.fullName}</td>
                  <td className="mono">
                    {order.resultValue != null ? `${order.resultValue} ${order.resultUnit ?? ""}` : "—"}
                    <div className="small muted">{dateTime(order.createdAt)}</div>
                  </td>
                  <td>
                    {order.flag ? (
                      <span className={`badge ${order.flag === "NORMAL" ? "green" : "red"}`}>{order.flag}</span>
                    ) : (
                      <span className="badge gray">—</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${order.status === "APPROVED" ? "green" : order.status === "RESULT_UPLOADED" ? "blue" : "amber"}`}>
                      {order.status.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {canUpdate ? (
                      <LabActions
                        id={order.id}
                        status={order.status}
                        unit={order.test.unit}
                        canApprove={canApprove}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
