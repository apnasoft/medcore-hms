import { handle, requirePermission, tenantScope } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "emr:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;
    const patientId = url.searchParams.get("patientId") ?? undefined;

    const prescriptions = await prisma.prescription.findMany({
      where: {
        ...tenantScope(user),
        ...(status ? { status } : {}),
        ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : patientId ? { patientId } : {}),
      },
      include: {
        items: true,
        patient: { include: { user: { select: { fullName: true } } } },
        doctor: { include: { user: { select: { fullName: true } } } },
        medicalRecord: { include: { appointment: { select: { startTime: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return prescriptions;
  });
}
