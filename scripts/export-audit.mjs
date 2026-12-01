import { PrismaClient } from "@prisma/client";
import fs from "node:fs";

const prisma = new PrismaClient();
const rows = await prisma.auditLog.findMany({
  orderBy: { createdAt: "desc" },
  take: 6,
  include: { user: { select: { fullName: true, role: true } } },
});
const payload = rows.map((row) => ({
  when: new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(row.createdAt),
  actor: row.user ? `${row.user.fullName} (${row.user.role})` : "system",
  action: row.action,
  entity: row.entityType,
}));
fs.writeFileSync("docs/audit_sample.json", JSON.stringify(payload, null, 2));
console.log(`wrote ${payload.length} audit rows`);
await prisma.$disconnect();
