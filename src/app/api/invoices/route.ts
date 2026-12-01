import { handle, requirePermission, tenantScope } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requirePermission(req, "billing:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;

    const invoices = await prisma.invoice.findMany({
      where: {
        ...tenantScope(user),
        ...(status ? { status } : {}),
        ...(user.role === "PATIENT" ? { patientId: user.patientId ?? "none" } : {}),
      },
      include: {
        patient: { include: { user: { select: { fullName: true } } } },
        appointment: { include: { doctor: { include: { user: { select: { fullName: true } } } } } },
        items: true,
        payments: true,
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    });

    return invoices.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      status: invoice.status,
      patient: invoice.patient.user.fullName,
      mrn: invoice.patient.mrn,
      doctor: invoice.appointment?.doctor.user.fullName ?? null,
      date: invoice.createdAt,
      subtotalPaise: invoice.subtotalPaise,
      taxPaise: invoice.taxPaise,
      totalPaise: invoice.totalPaise,
      paidPaise: invoice.paidPaise,
      duePaise: invoice.totalPaise - invoice.paidPaise,
      items: invoice.items.map((item) => ({
        id: item.id,
        description: item.description,
        category: item.category,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        amountPaise: item.amountPaise,
      })),
      payments: invoice.payments.map((p) => ({
        id: p.id,
        amountPaise: p.amountPaise,
        method: p.method,
        createdAt: p.createdAt,
      })),
    }));
  });
}
