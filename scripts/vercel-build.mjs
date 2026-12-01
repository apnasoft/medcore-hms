/**
 * Vercel build entry point.
 *
 *  - DATABASE_URL starts with postgres  -> switch the Prisma provider, push the
 *    schema, seed once if the database is empty, then build.
 *  - otherwise                          -> run the demo on a bundled SQLite
 *    snapshot copied into the function's writable /tmp directory.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const schemaPath = "prisma/schema.prisma";
const prismaCli = "node_modules/prisma/build/index.js";
const nextCli = "node_modules/next/dist/bin/next";
const databaseUrl = process.env.DATABASE_URL ?? "";
const isPostgres = databaseUrl.startsWith("postgres");

function run(args) {
  console.log(`[vercel] ${args.join(" ")}`);
  execFileSync(process.execPath, args, { stdio: "inherit", env: process.env });
}

if (isPostgres) {
  const schema = fs.readFileSync(schemaPath, "utf8");
  fs.writeFileSync(
    schemaPath,
    schema.replace('provider = "sqlite"', 'provider = "postgresql"'),
  );
  console.log("[vercel] target: PostgreSQL");
} else {
  const tmpDb = path.join(os.tmpdir(), "medcore.db");
  process.env.DATABASE_URL = `file:${tmpDb}`;
  if (!fs.existsSync(tmpDb)) {
    fs.copyFileSync("prisma/dev.db", tmpDb);
    console.log(`[vercel] target: SQLite demo snapshot at ${tmpDb}`);
  }
}

run([prismaCli, "generate"]);

if (isPostgres) {
  run([prismaCli, "db", "push", "--skip-generate"]);

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const hospitals = await prisma.hospital.count();
  await prisma.$disconnect();
  if (hospitals === 0) {
    console.log("[vercel] empty database — seeding demo data");
    run(["prisma/seed.mjs"]);
  }
}

run([nextCli, "build"]);
