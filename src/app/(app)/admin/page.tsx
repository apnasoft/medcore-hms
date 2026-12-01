import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { addMinutes, istDateString, startOfIstDay, todayIst } from "@/lib/time";
import { money } from "@/lib/client";
import { stockSummary } from "@/lib/pharmacy";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";

export default async function AnalyticsPage() {
  const user = await getSessionUser();
  if (!user) return null;
  if (!can(user.role, "analytics:read")) redirect("/dashboard");

  const hospitalId = user.hospitalId ?? undefined;
  const dayStart = startOfIstDay(todayIst());
  const monthStart = new Date(dayStart);
  monthStart.setUTCDate(1);

  const days = [...Array(14)].map((_, index) => {
    const offset = 13 - index;
    const start = addMinutes(dayStart, -offset * 24 * 60);
    return { start, end: addMinutes(start, 24 * 60) };
  });

  const [appointmentCounts, paymentTotals, statusGroups, departmentGroups, stock, doctors, patients] =
    await Promise.all([
      Promise.all(
        days.map((day) =>
          prisma.appointment.count({
            where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: day.start, lt: day.end } },
          }),
        ),
      ),
      Promise.all(
        days.map((day) =>
          prisma.payment.aggregate({
            _sum: { amountPaise: true },
            where: {
              ...(hospitalId ? { invoice: { hospitalId } } : {}),
              createdAt: { gte: day.start, lt: day.end },
            },
          }),
        ),
      ),
      prisma.appointment.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: addMinutes(dayStart, -30 * 24 * 60) } },
      }),
      prisma.appointment.groupBy({
        by: ["departmentId"],
        _count: { _all: true },
        where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: monthStart } },
      }),
      hospitalId ? stockSummary(hospitalId) : Promise.resolve([]),
      prisma.doctor.count({ where: { ...(hospitalId ? { hospitalId } : {}) } }),
      prisma.patient.count({ where: { ...(hospitalId ? { hospitalId } : {}) } }),
    ]);

  const departmentNames = await prisma.department.findMany({
    where: { id: { in: departmentGroups.map((d) => d.departmentId) } },
    select: { id: true, name: true },
  });

  const revenue = paymentTotals.reduce((sum, item) => sum + (item._sum.amountPaise ?? 0), 0);
  const appointments = appointmentCounts.reduce((sum, value) => sum + value, 0);
  const maxAppointments = Math.max(...appointmentCounts, 1);
  const maxRevenue = Math.max(...paymentTotals.map((p) => p._sum.amountPaise ?? 0), 1);

  const statusColors: Record<string, string> = {
    COMPLETED: "green",
    CONFIRMED: "blue",
    PENDING: "amber",
    CANCELLED: "red",
    NO_SHOW: "gray",
    IN_PROGRESS: "blue",
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p>{user.hospitalName ?? "All hospitals"} · last 14 days</p>
        </div>
        <span className="pill">{doctors} doctors · {patients} patients</span>
      </div>

      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="label">Revenue (14 days)</div>
          <div className="value">{money(revenue)}</div>
          <div className="hint">Payments received</div>
        </div>
        <div className="kpi">
          <div className="label">Appointments</div>
          <div className="value">{appointments}</div>
          <div className="hint">In the same window</div>
        </div>
        <div className="kpi">
          <div className="label">Avg per day</div>
          <div className="value">{Math.round(appointments / 14)}</div>
          <div className="hint">Consultations</div>
        </div>
        <div className="kpi">
          <div className="label">Stock alerts</div>
          <div className="value">{stock.filter((m) => m.lowStock).length}</div>
          <div className="hint">Below reorder level</div>
        </div>
      </div>

      <div className="stack" style={{ gridTemplateColumns: "1.4fr 1fr" }}>
        <div className="card">
          <div className="spread">
            <h3>Appointment volume</h3>
            <span className="legend">
              <span>Appointments</span>
            </span>
          </div>
          <div className="bar-chart">
            {appointmentCounts.map((value, index) => (
              <div key={index} className="bar-col" title={`${istDateString(days[index].start)}: ${value}`}>
                <div className="bar" style={{ height: `${(value / maxAppointments) * 100}%` }} />
                <span className="bar-label">
                  {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit" }).format(
                    days[index].start,
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Revenue collected</h3>
          <div className="bar-chart">
            {paymentTotals.map((item, index) => (
              <div key={index} className="bar-col" title={money(item._sum.amountPaise ?? 0)}>
                <div
                  className="bar alt"
                  style={{ height: `${((item._sum.amountPaise ?? 0) / maxRevenue) * 100}%` }}
                />
                <span className="bar-label">
                  {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit" }).format(
                    days[index].start,
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="stack" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 16 }}>
        <div className="card tight">
          <div className="card-head">
            <h3>Status mix (30 days)</h3>
          </div>
          <div className="card-body">
            {statusGroups.map((group) => {
              const total = statusGroups.reduce((sum, item) => sum + item._count._all, 0);
              const share = Math.round((group._count._all / total) * 100);
              return (
                <div key={group.status} style={{ marginBottom: 10 }}>
                  <div className="spread small">
                    <span className={`badge ${statusColors[group.status] ?? "gray"}`}>
                      {group.status.replaceAll("_", " ")}
                    </span>
                    <span>
                      {group._count._all} · {share}%
                    </span>
                  </div>
                  <div style={{ height: 6, background: "#eef2f8", borderRadius: 4, marginTop: 6 }}>
                    <div
                      style={{
                        width: `${share}%`,
                        height: 6,
                        borderRadius: 4,
                        background: "var(--blue)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card tight">
          <div className="card-head">
            <h3>Department load (this month)</h3>
          </div>
          <div className="card-body">
            {departmentGroups
              .map((group) => ({
                name: departmentNames.find((d) => d.id === group.departmentId)?.name ?? "Unknown",
                count: group._count._all,
              }))
              .sort((a, b) => b.count - a.count)
              .map((row) => {
                const max = Math.max(
                  ...departmentGroups.map((group) => group._count._all),
                  1,
                );
                return (
                  <div key={row.name} style={{ marginBottom: 10 }}>
                    <div className="spread small">
                      <span>{row.name}</span>
                      <span>{row.count}</span>
                    </div>
                    <div style={{ height: 6, background: "#eef2f8", borderRadius: 4, marginTop: 6 }}>
                      <div
                        style={{
                          width: `${(row.count / max) * 100}%`,
                          height: 6,
                          borderRadius: 4,
                          background: "var(--navy)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </>
  );
}
