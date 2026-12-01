import { prisma } from "@/lib/db";
import { handle, requireUser, tenantScope } from "@/lib/api";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const departmentId = url.searchParams.get("departmentId") ?? undefined;
    const specialisation = url.searchParams.get("specialisation") ?? undefined;
    const search = url.searchParams.get("search")?.trim();

    const doctors = await prisma.doctor.findMany({
      where: {
        ...tenantScope(user),
        ...(departmentId ? { departmentId } : {}),
        ...(specialisation ? { specialisation: { contains: specialisation } } : {}),
        ...(search ? { user: { fullName: { contains: search } } } : {}),
      },
      include: { user: { select: { fullName: true, email: true, phone: true } }, department: true },
      orderBy: { user: { fullName: "asc" } },
    });
    return doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.user.fullName,
      email: doctor.user.email,
      phone: doctor.user.phone,
      specialisation: doctor.specialisation,
      qualification: doctor.qualification,
      experienceYears: doctor.experienceYears,
      feePaise: doctor.consultationFeePaise,
      departmentId: doctor.departmentId,
      department: doctor.department.name,
      hospitalId: doctor.hospitalId,
    }));
  });
}
