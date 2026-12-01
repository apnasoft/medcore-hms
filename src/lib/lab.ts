import { prisma } from "@/lib/db";
import { conflict, notFound } from "@/lib/api";

export function flagFor(test: { refLow: number | null; refHigh: number | null }, value: number) {
  if (test.refLow != null && value < test.refLow) return "LOW";
  if (test.refHigh != null && value > test.refHigh) return "HIGH";
  return "NORMAL";
}

/**
 * Records an uploaded result. Out-of-range values are flagged automatically from
 * the test's reference range, which is what the report highlights in red.
 */
export async function recordLabResult(
  orderId: string,
  input: { resultValue: number; resultNotes?: string; reportedById: string },
) {
  const order = await prisma.labOrder.findUnique({ where: { id: orderId }, include: { test: true } });
  if (!order) throw notFound("Lab order not found.");
  if (["APPROVED"].includes(order.status)) {
    throw conflict("ORDER_LOCKED", "An approved report cannot be edited.");
  }
  const flag = flagFor(order.test, input.resultValue);
  return prisma.labOrder.update({
    where: { id: orderId },
    data: {
      resultValue: input.resultValue,
      resultUnit: order.test.unit,
      flag,
      resultNotes: input.resultNotes,
      reportedById: input.reportedById,
      status: "RESULT_UPLOADED",
    },
  });
}

export async function approveLabReport(orderId: string, approverId: string) {
  const order = await prisma.labOrder.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Lab order not found.");
  if (order.status !== "RESULT_UPLOADED") {
    throw conflict("RESULT_MISSING", "Upload a result before approving the report.");
  }
  return prisma.labOrder.update({
    where: { id: orderId },
    data: { status: "APPROVED", approvedById: approverId },
  });
}
