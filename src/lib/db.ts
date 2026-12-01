import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Serverless demo mode: Vercel's filesystem is read-only apart from /tmp, so the
// bundled SQLite snapshot is copied there on cold start. Set DATABASE_URL to a
// PostgreSQL connection string to run against a real database instead.
if (!process.env.DATABASE_URL) {
  const dbPath = path.join(os.tmpdir(), "medcore.db").replaceAll("\\", "/");
  process.env.DATABASE_URL = `file:${dbPath}`;
  if (!existsSync(dbPath)) {
    try {
      mkdirSync(path.dirname(dbPath), { recursive: true });
      copyFileSync(path.join(process.cwd(), "prisma", "dev.db"), dbPath);
      console.log(`[db] demo snapshot copied to ${dbPath}`);
    } catch (error) {
      console.error("[db] could not prepare the demo database", error);
    }
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
