import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertTenant, audit, badRequest, handle, notFound, requirePermission } from "@/lib/api";
import { approveLabReport, recordLabResult } from "@/lib/lab";
import { notify } from "@/lib/notifications";

const schema = z.object({
  action: z.enum(["collect", "result", "approve"]),
  resultValue: z.coerce.number().optional(),
  resultNotes: z.string().max(500).optional(),
  sampleType: z.string().max(40).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requirePermission(req, "lab:update");
    const { id } = await params;
    const body = schema.parse(await req.json());

    const order = await prisma.labOrder.findUnique({
      where: { id },
      include: { test: true, patient: { include: { user: true } }, doctor: { include: { user: true } } },
    });
    if (!order) throw notFound("Lab order not found.");
    assertTenant(user, order.hospitalId);

    if (body.action === "collect") {
      const updated = await prisma.labOrder.update({
        where: { id },
        data: { status: "SAMPLE_COLLECTED", sampleType: body.sampleType ?? order.sampleType ?? "Blood" },
      });
      await audit({
        userId: user.id,
        hospitalId: order.hospitalId,
        action: "lab.collect",
        entityType: "LabOrder",
        entityId: id,
      });
      return { id: updated.id, status: updated.status };
    }

    if (body.action === "result") {
      if (body.resultValue == null) throw badRequest("RESULT_REQUIRED", "Enter the measured value.");
      const updated = await recordLabResult(id, {
        resultValue: body.resultValue,
        resultNotes: body.resultNotes,
        reportedById: user.id,
      });
      await audit({
        userId: user.id,
        hospitalId: order.hospitalId,
        action: "lab.result",
        entityType: "LabOrder",
        entityId: id,
        metadata: { flag: updated.flag, value: updated.resultValue },
      });
      return { id: updated.id, status: updated.status, flag: updated.flag };
    }

    if (!["LAB_TECHNICIAN", "HOSPITAL_ADMIN", "SUPER_ADMIN"].includes(user.role)) {
      throw badRequest("FORBIDDEN", "Only a senior technician or admin can approve a report.");
    }
    const approved = await approveLabReport(id, user.id);
    await notify({
      hospitalId: order.hospitalId,
      userId: order.patient.userId,
      title: "Lab report approved",
      body: `${order.test.name} report is now available in your portal.`,
      entityType: "LabOrder",
      entityId: id,
      channels: ["IN_APP", "EMAIL"],
    });
    await notify({
      hospitalId: order.hospitalId,
      userId: order.doctor.userId,
      title: "Lab report approved",
      body: `${order.test.name} for ${order.patient.mrn} is ready to review.`,
      entityType: "LabOrder",
      entityId: id,
      channels: ["IN_APP"],
    });
    await audit({
      userId: user.id,
      hospitalId: order.hospitalId,
      action: "lab.approve",
      entityType: "LabOrder",
      entityId: id,
    });
    return { id: approved.id, status: approved.status };
  });
}
