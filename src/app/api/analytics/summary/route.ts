import { prisma } from "@/lib/db";
import { handle, requirePermission } from "@/lib/api";
import { addMinutes, istDateString, startOfIstDay, todayIst } from "@/lib/time";
import { stockSummary } from "@/lib/pharmacy";

function dayKey(date: Date) {
  return istDateString(date);
}

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "analytics:read");
    const hospitalId = user.hospitalId ?? undefined;
    const today = todayIst();
    const dayStart = startOfIstDay(today);
    const dayEnd = addMinutes(dayStart, 24 * 60);
    const monthStart = new Date(dayStart);
    monthStart.setUTCDate(1);

    const [appointmentsToday, revenueMonth, doctors, patients, pendingLab, outstanding, lowStock] =
      await Promise.all([
        prisma.appointment.count({
          where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: dayStart, lt: dayEnd } },
        }),
        prisma.payment.aggregate({
          _sum: { amountPaise: true },
          where: {
            ...(hospitalId ? { invoice: { hospitalId } } : {}),
            createdAt: { gte: monthStart },
          },
        }),
        prisma.doctor.count({ where: { ...(hospitalId ? { hospitalId } : {}) } }),
        prisma.patient.count({ where: { ...(hospitalId ? { hospitalId } : {}) } }),
        prisma.labOrder.count({
          where: {
            ...(hospitalId ? { hospitalId } : {}),
            status: { in: ["ORDERED", "SAMPLE_COLLECTED", "RESULT_UPLOADED"] },
          },
        }),
        prisma.invoice.aggregate({
          _sum: { totalPaise: true, paidPaise: true },
          where: { ...(hospitalId ? { hospitalId } : {}), status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        }),
        hospitalId ? stockSummary(hospitalId) : Promise.resolve([]),
      ]);

    const last7 = [...Array(7)].map((_, index) => {
      const offset = 6 - index;
      const start = addMinutes(dayStart, -offset * 24 * 60);
      return { start, end: addMinutes(start, 24 * 60), label: dayKey(start) };
    });

    const [appointmentsByDay, paymentsByDay, statusGroups, departments] = await Promise.all([
      Promise.all(
        last7.map((day) =>
          prisma.appointment.count({
            where: { ...(hospitalId ? { hospitalId } : {}), startTime: { gte: day.start, lt: day.end } },
          }),
        ),
      ),
      Promise.all(
        last7.map((day) =>
          prisma.payment.aggregate({
            _sum: { amountPaise: true },
            where: { ...(hospitalId ? { invoice: { hospitalId } } : {}), createdAt: { gte: day.start, lt: day.end } },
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
    ]);

    const departmentNames = await prisma.department.findMany({
      where: { id: { in: departments.map((d) => d.departmentId) } },
      select: { id: true, name: true },
    });

    return {
      kpis: {
        appointmentsToday,
        revenueMonthPaise: revenueMonth._sum.amountPaise ?? 0,
        doctors,
        patients,
        pendingLab,
        outstandingPaise:
          (outstanding._sum.totalPaise ?? 0) - (outstanding._sum.paidPaise ?? 0),
        lowStock: lowStock.filter((m) => m.lowStock).length,
        expiringSoon: lowStock.filter(
          (m) => m.nearestExpiry && m.nearestExpiry.getTime() - Date.now() < 30 * 24 * 3600_000,
        ).length,
      },
      appointmentTrend: last7.map((day, index) => ({ label: day.label, value: appointmentsByDay[index] })),
      revenueTrend: last7.map((day, index) => ({
        label: day.label,
        value: paymentsByDay[index]._sum.amountPaise ?? 0,
      })),
      statusBreakdown: statusGroups.map((group) => ({ status: group.status, count: group._count._all })),
      departmentLoad: departments
        .map((d) => ({
          name: departmentNames.find((n) => n.id === d.departmentId)?.name ?? "Unknown",
          count: d._count._all,
        }))
        .sort((a, b) => b.count - a.count),
    };
  });
}
