import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, badRequest, handle, requirePermission, tenantScope } from "@/lib/api";
import { hashPassword } from "@/lib/auth";

const createSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8).default("Password123!"),
  phone: z.string().optional(),
  dob: z.string().min(8),
  gender: z.enum(["Male", "Female", "Other"]),
  bloodGroup: z.string().optional(),
  address: z.string().optional(),
  allergies: z.string().optional(),
  emergencyContact: z.string().optional(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "patient:read");
    const url = new URL(req.url);
    const search = url.searchParams.get("search")?.trim();
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
    const limit = Math.min(50, Math.max(5, Number(url.searchParams.get("limit") ?? 12)));

    const where = {
      ...tenantScope(user),
      ...(search
        ? {
            OR: [
              { mrn: { contains: search } },
              { user: { fullName: { contains: search } } },
              { user: { email: { contains: search } } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    };

    const [total, patients] = await Promise.all([
      prisma.patient.count({ where }),
      prisma.patient.findMany({
        where,
        include: {
          user: { select: { fullName: true, email: true } },
          _count: { select: { appointments: true, medicalRecords: true } },
          appointments: {
            orderBy: { startTime: "desc" },
            take: 1,
            select: { startTime: true, status: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items: patients.map((p) => ({
        id: p.id,
        mrn: p.mrn,
        name: p.user.fullName,
        email: p.user.email,
        phone: p.phone,
        gender: p.gender,
        dob: p.dob,
        bloodGroup: p.bloodGroup,
        allergies: p.allergies,
        visits: p._count.appointments,
        records: p._count.medicalRecords,
        lastVisit: p.appointments[0]?.startTime ?? null,
      })),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "patient:write");
    const body = createSchema.parse(await req.json());
    if (!user.hospitalId) throw badRequest("NO_HOSPITAL", "A super admin must impersonate a hospital to register patients.");

    const email = body.email.toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) throw badRequest("EMAIL_IN_USE", "A user with this email already exists.");

    const count = await prisma.patient.count({ where: { hospitalId: user.hospitalId } });
    const hospital = await prisma.hospital.findUnique({ where: { id: user.hospitalId } });

    const patient = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash: await hashPassword(body.password),
          fullName: body.fullName,
          role: "PATIENT",
          hospitalId: user.hospitalId!,
          phone: body.phone,
        },
      });
      return tx.patient.create({
        data: {
          userId: created.id,
          hospitalId: user.hospitalId!,
          mrn: `${hospital?.slug === "sunrise" ? "SUN" : "GVM"}-${String(1000 + count + 1)}`,
          dob: new Date(body.dob),
          gender: body.gender,
          bloodGroup: body.bloodGroup,
          phone: body.phone,
          address: body.address,
          allergies: body.allergies,
          emergencyContact: body.emergencyContact,
        },
      });
    });

    await audit({
      userId: user.id,
      hospitalId: user.hospitalId,
      action: "patient.create",
      entityType: "Patient",
      entityId: patient.id,
      metadata: { mrn: patient.mrn },
    });

    return { id: patient.id, mrn: patient.mrn };
  });
}
