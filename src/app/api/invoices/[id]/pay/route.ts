import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertTenant, audit, forbidden, handle, notFound, requirePermission } from "@/lib/api";
import { payInvoice } from "@/lib/billing";
import { notify } from "@/lib/notifications";

const schema = z.object({
  amountPaise: z.coerce.number().min(1),
  method: z.enum(["CARD", "UPI", "CASH", "INSURANCE"]).default("CARD"),
  reference: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requirePermission(req, "billing:pay");
    const { id } = await params;
    const body = schema.parse(await req.json());

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { patient: { include: { user: true } } },
    });
    if (!invoice) throw notFound("Invoice not found.");
    assertTenant(user, invoice.hospitalId);
    if (user.role === "PATIENT" && invoice.patientId !== user.patientId) {
      throw forbidden("You can only pay your own invoices.");
    }

    const updated = await payInvoice(id, body.amountPaise, body.method, body.reference);

    await notify({
      hospitalId: invoice.hospitalId,
      userId: invoice.patient.userId,
      title: "Payment received",
      body: `We received your payment for invoice ${invoice.number}. Status: ${updated.status.replaceAll("_", " ").toLowerCase()}.`,
      entityType: "Invoice",
      entityId: invoice.id,
      channels: ["IN_APP", "EMAIL"],
    });

    await audit({
      userId: user.id,
      hospitalId: invoice.hospitalId,
      action: "invoice.pay",
      entityType: "Invoice",
      entityId: invoice.id,
      metadata: { amountPaise: body.amountPaise, method: body.method },
    });

    return {
      id: updated.id,
      status: updated.status,
      paidPaise: updated.paidPaise,
      totalPaise: updated.totalPaise,
    };
  });
}
