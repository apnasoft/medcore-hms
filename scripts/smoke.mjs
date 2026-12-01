/**
 * Logs in as each demo role and requests the pages they use, printing the HTTP
 * status so a broken page is obvious without opening a browser.
 */
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";

async function login(email, password = "Password123!") {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`login failed for ${email}: ${res.status}`);
  const cookies = res.headers.getSetCookie().map((c) => c.split(";")[0]);
  return cookies.join("; ");
}

async function get(path, cookie) {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
  const text = await res.text();
  const title = text.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
  return { status: res.status, length: text.length, title };
}

const plans = [
  {
    who: "hospital admin",
    email: "admin@sunrise.test",
    pages: ["/dashboard", "/appointments", "/patients", "/lab", "/pharmacy", "/billing", "/admin", "/notifications"],
  },
  {
    who: "doctor",
    email: "priya.nair@sunrise.test",
    pages: ["/dashboard", "/appointments", "/patients", "/lab"],
  },
  {
    who: "patient",
    email: "patient1@medcore.test",
    pages: ["/dashboard", "/portal", "/appointments", "/billing", "/notifications"],
  },
  {
    who: "super admin",
    email: "root@medcore.test",
    pages: ["/dashboard", "/hospitals", "/admin"],
  },
];

let failures = 0;
for (const plan of plans) {
  const cookie = await login(plan.email);
  console.log(`\n== ${plan.who} (${plan.email})`);
  for (const page of plan.pages) {
    try {
      const result = await get(page, cookie);
      const bad = result.status >= 400;
      if (bad) failures += 1;
      console.log(`  ${bad ? "FAIL" : "ok  "} ${page} → ${result.status} (${result.length}b)`);
    } catch (error) {
      failures += 1;
      console.log(`  ERR  ${page} → ${error.message}`);
    }
  }
}

// A real encounter page (the bare /encounters URL is not a route).
const prisma = new PrismaClient();
const open = await prisma.appointment.findFirst({
  where: { status: { in: ["PENDING", "CONFIRMED"] }, medicalRecord: null },
});
if (open) {
  const cookie = await login("priya.nair@sunrise.test");
  const own = await prisma.appointment.findFirst({
    where: {
      doctor: { user: { email: "priya.nair@sunrise.test" } },
      status: { in: ["PENDING", "CONFIRMED"] },
      medicalRecord: null,
    },
  });
  const result = await get(`/encounters/${own?.id ?? open.id}`, cookie);
  if (result.status !== 200) failures += 1;
  console.log(`  ${result.status === 200 ? "ok  " : "FAIL"} /encounters/[id] ? ${result.status}`);
}
await prisma.$disconnect();

console.log(`\n${failures === 0 ? "All pages responded." : `${failures} page(s) failed.`}`);
process.exit(failures === 0 ? 0 : 1);
