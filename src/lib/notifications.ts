import { prisma } from "@/lib/db";

type NotifyInput = {
  hospitalId: string;
  userId: string;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  channels?: Array<"IN_APP" | "EMAIL" | "SMS">;
};

/**
 * Fan-out notification writer. Each channel is persisted as its own row so the
 * in-app feed and the (simulated) email/SMS workers read independent queues —
 * a failing SMS can never block the email, mirroring the BullMQ design in the PRD.
 */
export async function notify(input: NotifyInput) {
  const channels = input.channels ?? ["IN_APP"];
  await prisma.notification.createMany({
    data: channels.map((channel) => ({
      hospitalId: input.hospitalId,
      userId: input.userId,
      channel,
      title: input.title,
      body: input.body,
      entityType: input.entityType,
      entityId: input.entityId,
    })),
  });
  if (channels.includes("EMAIL") || channels.includes("SMS")) {
    console.log(
      `[notify] ${channels.join("+")} → user ${input.userId}: ${input.title} — ${input.body}`,
    );
  }
}

export async function notifyRole(
  hospitalId: string,
  role: string,
  input: Omit<NotifyInput, "hospitalId" | "userId">,
) {
  const users = await prisma.user.findMany({
    where: { hospitalId, role, isActive: true },
    select: { id: true },
  });
  await Promise.all(users.map((u) => notify({ ...input, hospitalId, userId: u.id })));
}
