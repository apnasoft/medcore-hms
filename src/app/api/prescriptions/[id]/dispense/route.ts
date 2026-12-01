import { prisma } from "@/lib/db";
import { assertTenant, audit, forbidden, handle, notFound, requirePermission } from "@/lib/api";
import { dispensePrescription } from "@/lib/pharmacy";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requirePermission(req, "prescription:dispense");
    const { id } = await params;

    const prescription = await prisma.prescription.findUnique({ where: { id } });
    if (!prescription) throw notFound("Prescription not found.");
    assertTenant(user, prescription.hospitalId);
    if (!user.hospitalId) throw forbidden("A pharmacist must belong to a hospital.");

    const result = await dispensePrescription(id, user.id);
    await audit({
      userId: user.id,
      hospitalId: prescription.hospitalId,
      action: "prescription.dispense",
      entityType: "Prescription",
      entityId: prescription.id,
      metadata: { lines: result.lines.length },
    });
    return result;
  });
}
