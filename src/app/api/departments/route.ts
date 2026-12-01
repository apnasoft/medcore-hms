import { prisma } from "@/lib/db";
import { handle, requireUser, tenantScope } from "@/lib/api";
import { permissionsFor } from "@/lib/rbac";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const departments = await prisma.department.findMany({
      where: { ...tenantScope(user) },
      include: { _count: { select: { doctors: true } } },
      orderBy: { name: "asc" },
    });
    return departments.map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      doctors: d._count.doctors,
    }));
  });
}
