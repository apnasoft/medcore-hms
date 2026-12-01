import { prisma } from "@/lib/db";
import { assertTenant, audit, handle, requirePermission } from "@/lib/api";
import { permissionsFor, ROLES } from "@/lib/rbac";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "hospital:view");
    const hospitals = await prisma.hospital.findMany({
      where: user.role === "SUPER_ADMIN" ? {} : { id: user.hospitalId! },
      include: {
        _count: { select: { users: true, patients: true, doctors: true, appointments: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return hospitals.map((h) => ({
      id: h.id,
      name: h.name,
      slug: h.slug,
      city: h.city,
      beds: h.bedCount,
      verified: h.verified,
      users: h._count.users,
      patients: h._count.patients,
      doctors: h._count.doctors,
      appointments: h._count.appointments,
    }));
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "hospital:manage");
    const body = (await req.json()) as { name: string; city: string; slug?: string; bedCount?: number };
    const hospital = await prisma.hospital.create({
      data: {
        name: body.name,
        city: body.city,
        slug: body.slug ?? body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        bedCount: body.bedCount ?? 0,
        verified: false,
      },
    });
    await audit({
      userId: user.id,
      action: "hospital.create",
      entityType: "Hospital",
      entityId: hospital.id,
      metadata: { name: hospital.name },
    });
    return hospital;
  });
}
