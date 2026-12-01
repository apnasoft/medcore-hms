/**
 * Visual QA: logs in through the real UI and captures the main screens at
 * desktop width.  Run with the dev server up.
 *
 *   node scripts/screenshots.mjs
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT = "screenshots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function shoot(label, { email, password = "Password123!" }, pages) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.fill("#password", password);
  await Promise.all([page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 }), page.click("button.btn")]);
  for (const [name, path] of pages) {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: false });
    console.log("captured", `${label}-${name}.png`, path);
  }
  await context.close();
}

await shoot("admin", { email: "admin@sunrise.test" }, [
  ["dashboard", "/dashboard"],
  ["billing", "/billing"],
  ["admin", "/admin"],
  ["pharmacy", "/pharmacy"],
]);

const doctorUser = await prisma.user.findUnique({ where: { email: "priya.nair@sunrise.test" } });
const doctorProfile = await prisma.doctor.findFirst({ where: { userId: doctorUser?.id } });
const openEncounter = await prisma.appointment.findFirst({
  where: {
    doctorId: doctorProfile?.id,
    status: { in: ["CONFIRMED", "PENDING", "IN_PROGRESS"] },
    medicalRecord: null,
  },
  orderBy: { startTime: "asc" },
});

await shoot("doctor", { email: "priya.nair@sunrise.test" }, [
  ["dashboard", "/dashboard"],
  ["appointments", "/appointments"],
  ["encounter", openEncounter ? `/encounters/${openEncounter.id}` : "/appointments"],
  ["lab", "/lab"],
]);

await shoot("patient", { email: "patient1@medcore.test" }, [["portal", "/portal"]]);

// Unauthenticated login screen
const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const page = await context.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${OUT}/login.png` });
console.log("captured login.png");
await context.close();

await browser.close();
