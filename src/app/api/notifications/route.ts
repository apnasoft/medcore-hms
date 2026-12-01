import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, requireUser } from "@/lib/api";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const unread = url.searchParams.get("unread") === "1";
    const notifications = await prisma.notification.findMany({
      where: { userId: user.id, channel: "IN_APP", ...(unread ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    const unreadCount = await prisma.notification.count({
      where: { userId: user.id, channel: "IN_APP", readAt: null },
    });
    return { items: notifications, unreadCount };
  });
}

const readSchema = z.object({ id: z.string().optional(), all: z.boolean().optional() });

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = readSchema.parse(await req.json());
    if (body.all) {
      await prisma.notification.updateMany({
        where: { userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
    } else if (body.id) {
      await prisma.notification.updateMany({
        where: { id: body.id, userId: user.id },
        data: { readAt: new Date() },
      });
    }
    return { updated: true };
  });
}
