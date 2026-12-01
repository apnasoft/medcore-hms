import { PrismaClient } from "@prisma/client";
import fs from "node:fs";

const prisma = new PrismaClient();
const models = [
  "hospital", "user", "patient", "doctor", "appointment", "medicalRecord",
  "prescription", "labOrder", "invoice", "payment", "medicine", "medicineBatch",
  "labTest", "notification", "auditLog",
];
const counts = {};
for (const model of models) counts[model] = await prisma[model].count();
console.log(JSON.stringify(counts, null, 1));

let files = 0;
let loc = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!["node_modules", ".next"].includes(entry.name)) walk(full);
    } else if (/\.(ts|tsx|mjs|prisma|css)$/.test(entry.name)) {
      files += 1;
      loc += fs.readFileSync(full, "utf8").split("\n").length;
    }
  }
};
for (const dir of ["src", "prisma", "tests", "scripts"]) walk(dir);
console.log("source files", files, "lines", loc);
await prisma.$disconnect();
