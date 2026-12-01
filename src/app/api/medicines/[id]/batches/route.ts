import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, handle, notFound, requirePermission } from "@/lib/api";
import { addMedicineBatch } from "@/lib/pharmacy";

const schema = z.object({
  batchNo: z.string().min(1),
  mfgDate: z.string().min(8),
  expiryDate: z.string().min(8),
  quantity: z.coerce.number().min(1),
  unitCostPaise: z.coerce.number().min(0).default(0),
  mrpPaise: z.coerce.number().min(0).default(0),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requirePermission(req, "pharmacy:write");
    const { id } = await params;
    const medicine = await prisma.medicine.findUnique({ where: { id } });
    if (!medicine) throw notFound("Medicine not found.");
    const body = schema.parse(await req.json());
    const batch = await addMedicineBatch({ medicineId: id, ...body });
    await audit({
      userId: user.id,
      hospitalId: medicine.hospitalId,
      action: "medicine.batch.create",
      entityType: "MedicineBatch",
      entityId: batch.id,
      metadata: { batchNo: batch.batchNo, quantity: batch.quantity },
    });
    return { id: batch.id, batchNo: batch.batchNo, quantity: batch.quantity };
  });
}
