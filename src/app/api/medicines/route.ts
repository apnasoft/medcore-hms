import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, badRequest, handle, requirePermission, requireUser } from "@/lib/api";
import { stockSummary } from "@/lib/pharmacy";

async function resolveHospitalId(user: { hospitalId: string | null }, url: URL) {
  if (user.hospitalId) return user.hospitalId;
  const requested = url.searchParams.get("hospitalId");
  if (requested) return requested;
  const first = await prisma.hospital.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
  if (!first) throw badRequest("NO_HOSPITAL", "Create a hospital first.");
  return first.id;
}

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "pharmacy:read");
    const hospitalId = await resolveHospitalId(user, new URL(req.url));
    const stock = await stockSummary(hospitalId);
    return stock.map((m) => ({
      id: m.id,
      name: m.name,
      form: m.form,
      strength: m.strength,
      mrpPaise: m.mrpPaise,
      reorderLevel: m.reorderLevel,
      quantity: m.quantity,
      expiredQuantity: m.expiredQuantity,
      lowStock: m.lowStock,
      nearestExpiry: m.nearestExpiry,
      batches: m.batches
        .filter((b) => b.quantity > 0)
        .map((b) => ({
          id: b.id,
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          quantity: b.quantity,
          expired: b.expiryDate.getTime() <= Date.now(),
          quarantined: b.quarantined,
        })),
    }));
  });
}

const createSchema = z.object({
  name: z.string().min(2),
  form: z.string().default("tablet"),
  strength: z.string().optional(),
  unitPricePaise: z.coerce.number().min(0),
  mrpPaise: z.coerce.number().min(0),
  reorderLevel: z.coerce.number().min(0).default(20),
});

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "pharmacy:write");
    const hospitalId = await resolveHospitalId(user, new URL(req.url));
    const body = createSchema.parse(await req.json());
    const medicine = await prisma.medicine.create({
      data: {
        hospitalId,
        name: body.name,
        form: body.form,
        strength: body.strength,
        unitPricePaise: body.unitPricePaise,
        mrpPaise: body.mrpPaise,
        reorderLevel: body.reorderLevel,
      },
    });
    await audit({
      userId: user.id,
      hospitalId,
      action: "medicine.create",
      entityType: "Medicine",
      entityId: medicine.id,
    });
    return medicine;
  });
}
