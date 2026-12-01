/**
 * MedCore HMS — API acceptance suite.
 *
 * Exercises the PRD's mandatory scenarios against a running dev server:
 *   · tenancy isolation          · patient record isolation
 *   · double-booking under load  · refresh-token reuse detection
 *   · expired stock refusal      · invoice line-item integrity
 *   · RBAC enforcement           · lab flag + approval workflow
 *
 * Run: node tests/api.test.mjs   (server must be on http://127.0.0.1:3000)
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const prisma = new PrismaClient();
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  FAIL  ${name}\n        ${error.message}`);
  }
}

function parseCookies(res) {
  const jar = {};
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(";");
    const [name, value] = pair.split("=");
    jar[name] = value;
  }
  return jar;
}

async function login(email, password = "Password123!") {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `login ${email}: ${res.status} ${JSON.stringify(body)}`);
  const jar = parseCookies(res);
  return {
    cookie: `mc_access=${jar.mc_access}; mc_refresh=${jar.mc_refresh}`,
    access: body.data.accessToken,
    user: body.data.user,
  };
}

async function call(path, { method = "GET", body, cookie, token } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

/** Next bookable weekday (IST) at least one day ahead. */
function nextBookingDate() {
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
  for (let offset = 1; offset <= 6; offset += 1) {
    const date = new Date(Date.now() + offset * 24 * 3600_000);
    const iso = formatter.format(date);
    const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    if (weekday !== 0) return iso;
  }
  throw new Error("no weekday found");
}

async function main() {
  console.log("MedCore HMS API suite\n");

  const hospitalA = await prisma.hospital.findUnique({ where: { slug: "sunrise" } });
  const hospitalB = await prisma.hospital.findUnique({ where: { slug: "greenvalley" } });
  assert.ok(hospitalA && hospitalB, "seed data present");

  const adminA = await prisma.user.findUnique({ where: { email: "admin@sunrise.test" } });
  const reception = await login("reception@sunrise.test");
  const doctorA = await login("priya.nair@sunrise.test");
  const doctorB = await login("kavita.joshi@greenvalley.test");
  const labTech = await login("lab@sunrise.test");
  const pharmacist = await login("pharmacy@sunrise.test");
  const patientA = await login("patient1@medcore.test");
  const patientA2 = await login("patient2@medcore.test");

  const doctorARecord = await prisma.doctor.findFirst({ where: { userId: doctorA.user.id } });
  const patientARecord = await prisma.patient.findFirst({
    where: { userId: patientA.user.id },
    include: { user: true },
  });
  const patientBRecord = await prisma.patient.findFirst({
    where: { hospitalId: hospitalB.id },
    include: { user: true },
  });
  const otherPatient = await prisma.patient.findFirst({
    where: { hospitalId: hospitalA.id, id: { not: patientARecord.id } },
    include: { user: true },
  });

  // ------------------------------------------------------------- 1. auth
  await check("login returns role and hospital for a scoped user", async () => {
    const me = await call("/api/auth/me", { cookie: doctorA.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.role, "DOCTOR");
    assert.equal(me.body.data.user.hospitalId, hospitalA.id);
    assert.ok(me.body.data.permissions.includes("emr:write"));
  });

  await check("wrong password is rejected", async () => {
    const res = await call("/api/auth/login", {
      method: "POST",
      body: { email: "admin@sunrise.test", password: "not-the-password" },
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "UNAUTHORIZED");
  });

  // ------------------------------------------------------------- 2. RBAC
  await check("patient cannot write a medical record (RBAC)", async () => {
    const res = await call("/api/medical-records", {
      method: "POST",
      cookie: patientA.cookie,
      body: { appointmentId: "any", chiefComplaint: "x", diagnosis: "y" },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "FORBIDDEN");
  });

  await check("receptionist cannot dispense prescriptions", async () => {
    const res = await call("/api/prescriptions/does-not-exist/dispense", {
      method: "POST",
      cookie: reception.cookie,
    });
    assert.equal(res.status, 403);
  });

  // -------------------------------------------------- 3. tenancy isolation
  await check("doctor from another hospital cannot write into this hospital", async () => {
    const foreignAppointment = await prisma.appointment.findFirst({
      where: { hospitalId: hospitalA.id, status: { in: ["PENDING", "CONFIRMED"] } },
    });
    assert.ok(foreignAppointment, "an open appointment exists in hospital A");
    const res = await call("/api/medical-records", {
      method: "POST",
      cookie: doctorB.cookie,
      body: {
        appointmentId: foreignAppointment.id,
        chiefComplaint: "attempted cross-tenant write",
        diagnosis: "should fail",
      },
    });
    assert.equal(res.status, 403);
  });

  await check("doctor only sees doctors from their own hospital", async () => {
    const res = await call("/api/doctors", { cookie: doctorB.cookie });
    assert.equal(res.status, 200);
    const ids = res.body.data.map((doctor) => doctor.hospitalId);
    assert.ok(ids.length > 0);
    assert.ok(ids.every((id) => id === hospitalB.id), "all doctors belong to hospital B");
  });

  await check("patient portal only returns that patient's records", async () => {
    const res = await call("/api/medical-records", { cookie: patientA.cookie });
    assert.equal(res.status, 200);
    const patientIds = new Set(res.body.data.map((record) => record.patientId));
    for (const id of patientIds) assert.equal(id, patientARecord.id);
  });

  await check("patient cannot read another patient's chart", async () => {
    const res = await call(`/api/medical-records?patientId=${patientBRecord.id}`, {
      cookie: patientA.cookie,
    });
    assert.equal(res.status, 403);
  });

  // ------------------------------------------------------ 4. double booking
  const date = nextBookingDate();
  const slots = await call(`/api/doctors/${doctorARecord.id}/slots?date=${date}`, {
    cookie: reception.cookie,
  });
  assert.equal(slots.status, 200);
  const openSlots = slots.body.data.slots.filter((slot) => slot.available);
  assert.ok(openSlots.length >= 3, `expected free slots on ${date}, found ${openSlots.length}`);

  // The seed gives patients history, so pick slots where neither QA patient is
  // already booked; otherwise the API correctly answers PATIENT_BUSY instead of
  // exercising the doctor-slot constraint we want to test.
  const dayStart = new Date(`${date}T00:00:00+05:30`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000);
  const busyFor = async (patientId) =>
    new Set(
      (
        await prisma.appointment.findMany({
          where: {
            patientId,
            status: { notIn: ["CANCELLED", "NO_SHOW"] },
            startTime: { gte: dayStart, lt: dayEnd },
          },
        })
      ).map((appointment) => appointment.startTime.toISOString()),
    );
  const patientABusy = await busyFor(patientARecord.id);
  const otherPatientBusy = await busyFor(otherPatient.id);
  const free = (slot) => !patientABusy.has(slot.start) && !otherPatientBusy.has(slot.start);
  const slotForBooking = openSlots.find(free);
  const slotForRace = openSlots.find((slot) => slot.start !== slotForBooking.start && free(slot));
  assert.ok(slotForBooking && slotForRace, "two slots free for both QA patients");

  let bookedAppointmentId = null;
  await check("receptionist books an appointment", async () => {
    const res = await call("/api/appointments", {
      method: "POST",
      cookie: reception.cookie,
      body: {
        doctorId: doctorARecord.id,
        patientId: patientARecord.id,
        startTime: slotForBooking.start,
        reason: "fever and cough",
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.status, "PENDING");
    bookedAppointmentId = res.body.data.id;
  });

  await check("same slot cannot be double-booked", async () => {
    const res = await call("/api/appointments", {
      method: "POST",
      cookie: reception.cookie,
      body: {
        doctorId: doctorARecord.id,
        patientId: otherPatient.id,
        startTime: slotForBooking.start,
      },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "SLOT_UNAVAILABLE");
  });

  await check("two simultaneous bookings → exactly one wins", async () => {
    const slot = slotForRace;
    const payloads = [patientARecord.id, otherPatient.id];
    const responses = await Promise.all(
      payloads.map((patientId) =>
        call("/api/appointments", {
          method: "POST",
          cookie: reception.cookie,
          body: { doctorId: doctorARecord.id, patientId, startTime: slot.start },
        }),
      ),
    );
    const successes = responses.filter((res) => res.status === 200);
    const conflicts = responses.filter((res) => res.status === 409);
    assert.equal(successes.length, 1, `expected one success, got ${successes.length}`);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].body.error.code, "SLOT_UNAVAILABLE");
  });

  await check("patient cannot book a slot already taken by someone else at the same time", async () => {
    const res = await call("/api/appointments", {
      method: "POST",
      cookie: patientA.cookie,
      body: { doctorId: doctorARecord.id, startTime: slotForBooking.start },
    });
    assert.equal(res.status, 409);
  });

  // ------------------------------------------ 5. encounter, lab and invoice
  const testCatalog = await prisma.labTest.findMany({ where: { hospitalId: hospitalA.id } });
  const haemoglobin = testCatalog.find((test) => test.code === "HB");
  const medicine = await prisma.medicine.findFirst({
    where: { hospitalId: hospitalA.id, name: "Paracetamol" },
  });
  assert.ok(haemoglobin && medicine);

  let recordId = null;
  await check("doctor completes the encounter (EMR + prescription + lab order)", async () => {
    const res = await call("/api/medical-records", {
      method: "POST",
      cookie: doctorA.cookie,
      body: {
        appointmentId: bookedAppointmentId,
        chiefComplaint: "Fever and sore throat for three days",
        symptoms: "Fatigue, mild congestion",
        diagnosis: "Acute viral pharyngitis",
        icd10: "J02.9",
        treatmentPlan: "Paracetamol 500 mg TDS, warm saline gargles",
        vitals: { bp: "118/76", pulse: 88, temperatureC: 38.2, spo2: 97, heightCm: 168, weightKg: 64 },
        prescription: [
          {
            medicineId: medicine.id,
            medicineName: medicine.name,
            dosage: "500 mg",
            frequency: "TDS",
            durationDays: 3,
            quantity: 9,
          },
        ],
        labTestIds: [haemoglobin.id],
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    recordId = res.body.data.id;

    const appointment = await prisma.appointment.findUnique({ where: { id: bookedAppointmentId } });
    assert.equal(appointment.status, "COMPLETED");
    const record = await prisma.medicalRecord.findUnique({ where: { id: recordId } });
    assert.equal(record.bmi, 22.7);
  });

  await check("encounter cannot be written twice for the same visit", async () => {
    const res = await call("/api/medical-records", {
      method: "POST",
      cookie: doctorA.cookie,
      body: { appointmentId: bookedAppointmentId, chiefComplaint: "dup", diagnosis: "dup" },
    });
    assert.equal(res.status, 409);
  });

  await check("invoice total equals the sum of its line items", async () => {
    const invoice = await prisma.invoice.findUnique({
      where: { appointmentId: bookedAppointmentId },
      include: { items: true },
    });
    assert.ok(invoice, "invoice generated on completion");
    const sum = invoice.items.reduce((total, item) => total + item.amountPaise, 0);
    assert.equal(invoice.subtotalPaise, sum);
    assert.equal(invoice.totalPaise, sum);
    assert.ok(invoice.items.some((item) => item.category === "LAB"), "lab charge billed");
    assert.ok(invoice.items.some((item) => item.category === "CONSULTATION"), "consultation billed");
  });

  await check("lab workflow: collect → result → approve with auto flag", async () => {
    const order = await prisma.labOrder.findFirst({
      where: { medicalRecordId: recordId },
    });
    assert.ok(order, "lab order created");

    const collect = await call(`/api/lab-orders/${order.id}`, {
      method: "PATCH",
      cookie: labTech.cookie,
      body: { action: "collect", sampleType: "Blood" },
    });
    assert.equal(collect.status, 200);
    assert.equal(collect.body.data.status, "SAMPLE_COLLECTED");

    const result = await call(`/api/lab-orders/${order.id}`, {
      method: "PATCH",
      cookie: labTech.cookie,
      body: { action: "result", resultValue: 9.4 },
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.flag, "LOW", "9.4 g/dL is below the 13.0 reference floor");

    const approve = await call(`/api/lab-orders/${order.id}`, {
      method: "PATCH",
      cookie: labTech.cookie,
      body: { action: "approve" },
    });
    assert.equal(approve.status, 200);
    assert.equal(approve.body.data.status, "APPROVED");
  });

  // ---------------------------------------------------------- 6. pharmacy
  await check("pharmacist dispenses the prescription (FIFO, billed)", async () => {
    const prescription = await prisma.prescription.findFirst({
      where: { medicalRecordId: recordId },
      include: { items: true },
    });
    assert.ok(prescription);
    const stockBefore = await prisma.medicineBatch.aggregate({
      _sum: { quantity: true },
      where: { medicineId: medicine.id, quarantined: false },
    });

    const res = await call(`/api/prescriptions/${prescription.id}/dispense`, {
      method: "POST",
      cookie: pharmacist.cookie,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));

    const stockAfter = await prisma.medicineBatch.aggregate({
      _sum: { quantity: true },
      where: { medicineId: medicine.id, quarantined: false },
    });
    assert.equal(
      (stockBefore._sum.quantity ?? 0) - (stockAfter._sum.quantity ?? 0),
      9,
      "stock decremented by dispensed quantity",
    );

    const invoice = await prisma.invoice.findUnique({
      where: { appointmentId: bookedAppointmentId },
      include: { items: true },
    });
    assert.ok(invoice.items.some((item) => item.category === "PHARMACY"), "pharmacy charge billed");
    const sum = invoice.items.reduce((total, item) => total + item.amountPaise, 0);
    assert.equal(invoice.totalPaise, sum, "invoice recalculated after dispensing");
  });

  await check("expired stock cannot be dispensed", async () => {
    const prescription = await prisma.prescription.findFirst({
      where: { medicalRecordId: recordId },
      include: { items: true },
    });
    const otherMedicine = await prisma.medicine.findFirst({
      where: { hospitalId: hospitalA.id, name: "Amoxicillin" },
      include: { batches: true },
    });

    const expiredPrescription = await prisma.prescription.create({
      data: {
        hospitalId: hospitalA.id,
        medicalRecordId: recordId,
        patientId: patientARecord.id,
        doctorId: doctorARecord.id,
        items: {
          create: [
            {
              medicineId: otherMedicine.id,
              medicineName: otherMedicine.name,
              dosage: "500 mg",
              frequency: "TDS",
              durationDays: 5,
              quantity: 15,
            },
          ],
        },
      },
    });

    await prisma.medicineBatch.updateMany({
      where: { medicineId: otherMedicine.id },
      data: { expiryDate: new Date(Date.now() - 24 * 3600_000) },
    });

    const res = await call(`/api/prescriptions/${expiredPrescription.id}/dispense`, {
      method: "POST",
      cookie: pharmacist.cookie,
    });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.match(res.body.error.message, /expired/i);

    // restore stock for later runs
    await prisma.medicineBatch.updateMany({
      where: { medicineId: otherMedicine.id },
      data: { expiryDate: new Date(Date.now() + 240 * 24 * 3600_000) },
    });
    await prisma.prescription.delete({ where: { id: expiredPrescription.id } });
  });

  // ------------------------------------------------------------ 7. billing
  await check("part payment then settlement updates invoice status", async () => {
    const invoice = await prisma.invoice.findUnique({ where: { appointmentId: bookedAppointmentId } });
    const half = Math.floor(invoice.totalPaise / 2);
    const partial = await call(`/api/invoices/${invoice.id}/pay`, {
      method: "POST",
      cookie: reception.cookie,
      body: { amountPaise: half, method: "UPI" },
    });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.data.status, "PARTIALLY_PAID");

    const rest = await call(`/api/invoices/${invoice.id}/pay`, {
      method: "POST",
      cookie: reception.cookie,
      body: { amountPaise: invoice.totalPaise - half, method: "CARD" },
    });
    assert.equal(rest.status, 200);
    assert.equal(rest.body.data.status, "PAID");

    const overpay = await call(`/api/invoices/${invoice.id}/pay`, {
      method: "POST",
      cookie: reception.cookie,
      body: { amountPaise: 100, method: "CASH" },
    });
    assert.equal(overpay.status, 409);
  });

  await check("patient cannot pay someone else's invoice", async () => {
    const otherInvoice = await prisma.invoice.findFirst({
      where: {
        hospitalId: hospitalA.id,
        patientId: { not: patientARecord.id },
        status: { in: ["ISSUED", "PARTIALLY_PAID"] },
      },
    });
    if (!otherInvoice) return;
    const res = await call(`/api/invoices/${otherInvoice.id}/pay`, {
      method: "POST",
      cookie: patientA.cookie,
      body: { amountPaise: 100, method: "UPI" },
    });
    assert.ok([403, 409].includes(res.status));
  });

  // ------------------------------------------------------ 8. token rotation
  await check("refresh token rotation rejects reuse and revokes the family", async () => {
    const first = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "patient2@medcore.test", password: "Password123!" }),
    });
    const firstJar = parseCookies(first);
    const oldRefresh = firstJar.mc_refresh;

    const rotate = await fetch(`${BASE}/api/auth/refresh`, {
      method: "POST",
      headers: { cookie: `mc_refresh=${oldRefresh}` },
    });
    assert.equal(rotate.status, 200);
    const secondJar = parseCookies(rotate);

    const reuse = await fetch(`${BASE}/api/auth/refresh`, {
      method: "POST",
      headers: { cookie: `mc_refresh=${oldRefresh}` },
    });
    assert.equal(reuse.status, 401, "replayed token must be rejected");

    const afterRevoke = await fetch(`${BASE}/api/auth/refresh`, {
      method: "POST",
      headers: { cookie: `mc_refresh=${secondJar.mc_refresh}` },
    });
    assert.equal(afterRevoke.status, 401, "whole family revoked after reuse detection");
  });

  // ------------------------------------------------------------- summary
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  await prisma.$disconnect();
  if (failed.length) process.exit(1);
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
