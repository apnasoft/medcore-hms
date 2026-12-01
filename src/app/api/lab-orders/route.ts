import { handle, requirePermission, tenantScope } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "lab:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;

    const orders = await prisma.labOrder.findMany({
      where: {
        ...tenantScope(user),
        ...(status ? { status } : {}),
        ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
        ...(user.role === "DOCTOR" ? { doctorId: user.doctorId ?? "none" } : {}),
      },
      include: {
        test: true,
        patient: { include: { user: { select: { fullName: true } } } },
        doctor: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 80,
    });

    return orders.map((order) => ({
      id: order.id,
      status: order.status,
      test: order.test.name,
      code: order.test.code,
      unit: order.test.unit,
      refLow: order.test.refLow,
      refHigh: order.test.refHigh,
      pricePaise: order.test.pricePaise,
      patient: order.patient.user.fullName,
      mrn: order.patient.mrn,
      doctor: order.doctor.user.fullName,
      resultValue: order.resultValue,
      flag: order.flag,
      resultNotes: order.resultNotes,
      sampleType: order.sampleType,
      createdAt: order.createdAt,
    }));
  });
}
