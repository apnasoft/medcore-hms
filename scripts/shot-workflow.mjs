/**
 * Captures the receptionist booking panel with real available slots (future
 * weekday) and the laboratory action row.
 */
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3000";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function session(email) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.fill("#password", "Password123!");
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 }),
    page.click("button.btn"),
  ]);
  return { context, page };
}

// Receptionist: appointments + booking panel showing free slots on a weekday.
{
  const { context, page } = await session("reception@sunrise.test");
  await page.goto(`${BASE}/appointments`, { waitUntil: "networkidle" });
  const future = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  while (future.getDay() === 0) future.setDate(future.getDate() + 1);
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(future);
  await page.locator('input[type="date"]').nth(1).fill(iso);
  await page.waitForSelector("button.slot", { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: "screenshots/reception-appointments.png" });
  console.log("captured reception-appointments", iso);
  await context.close();
}

// Laboratory technician: order queue with action buttons.
{
  const { context, page } = await session("lab@sunrise.test");
  await page.goto(`${BASE}/lab`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: "screenshots/labtech-lab.png" });
  console.log("captured labtech-lab");
  await context.close();
}

await browser.close();
