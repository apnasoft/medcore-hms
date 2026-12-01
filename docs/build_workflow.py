"""Generates MedCore-HMS-Workflow-Guide.docx — how the platform works, step by step."""

from docx.shared import Inches

from report_lib import (
    BODY, CONTENT_W, DOCS, MUTED, NAVY, OUT, PALE, SHOTS,
    body_text, bullets, callout, code_block, cover, data_table, gap,
    heading, image_with_caption, para_format, run, section_page, setup,
)

OUT = DOCS / "MedCore-HMS-Workflow-Guide.docx"

doc = Document = None  # placeholder to keep linters quiet
from docx import Document as _Document  # noqa: E402

doc = _Document()
setup(doc, label="Workflow Guide", note="How it works, end to end")
cover(
    doc,
    eyebrow="WORKFLOW GUIDE",
    subtitle="How a patient moves through MedCore HMS, step by step",
    strip=[
        ("Journey", "7 steps"),
        ("Roles", "9 roles"),
        ("Screens", "12 captures"),
        ("Live", "Vercel"),
    ],
)

# ------------------------------------------------------------------- 01
section_page(doc, "01", "How this guide works")
body_text(
    doc,
    "This guide follows a single patient from the first phone call to a paid invoice, and shows what "
    "each role sees at that moment and what the platform writes behind the screen. Read it straight "
    "through for the whole picture, or jump to the step whose screen you are looking at.",
)
body_text(
    doc,
    "Every step below is real behaviour from the deployed application: the screenshots were captured "
    "from the running platform, and the status names are the ones stored in the database.",
)

heading(doc, "The nine roles and where they start", 2)
data_table(
    doc,
    ["Role", "Lands on", "Main job in the journey"],
    [
        ["Patient", "/portal", "Books a visit, reads reports, pays the bill"],
        ["Receptionist", "/appointments", "Books and confirms visits, raises invoices, takes payment"],
        ["Doctor", "/dashboard", "Runs the encounter: notes, prescription, lab orders"],
        ["Nurse", "/patients", "Vitals and ward context, read-only for notes"],
        ["Lab Technician", "/lab", "Collects the sample, enters the result, approves the report"],
        ["Pharmacist", "/pharmacy", "Dispenses the prescription and bills the medicines"],
        ["Accountant", "/billing", "Chases outstanding invoices, reconciles payments"],
        ["Hospital Admin", "/admin", "Watches volume, revenue, stock alerts and the audit trail"],
        ["Super Admin", "/hospitals", "Manages tenants across the platform"],
    ],
    [1.35, 1.15, 4.5],
    font_size=9,
)

callout(
    doc,
    "Live demo",
    "medcore-hms-nine.vercel.app — password Password123! for every account. The login screen has a "
    "button per role, so you can switch hats in one click while following this guide.",
)

heading(doc, "The accounts you will need", 2)
data_table(
    doc,
    ["Role", "Email", "Use it for"],
    [
        ["Receptionist", "reception@sunrise.test", "Booking, confirming, collecting money"],
        ["Doctor", "priya.nair@sunrise.test", "The encounter and the prescription"],
        ["Lab Technician", "lab@sunrise.test", "Sample, result and approval"],
        ["Pharmacist", "pharmacy@sunrise.test", "Dispensing and stock"],
        ["Patient", "patient1@medcore.test", "The portal and paying online"],
        ["Hospital Admin", "admin@sunrise.test", "Dashboard, analytics, audit"],
    ],
    [1.35, 2.15, 3.5],
    font_size=9,
)
body_text(
    doc,
    "Every account uses the password Password123!. The remaining roles (nurse, accountant, super "
    "admin, a second hospital) are one click away on the login screen.",
    size=9,
)

# ------------------------------------------------------------------- 02
section_page(doc, "02", "The journey at a glance", "Seven steps from booking to a settled invoice.")
data_table(
    doc,
    ["#", "Who", "What they do", "What the platform records"],
    [
        ["1", "Patient or receptionist", "Picks a doctor, a date and a free slot", "Appointment — PENDING"],
        ["2", "Receptionist or doctor", "Confirms the visit", "Appointment — CONFIRMED"],
        ["3", "Doctor", "Writes vitals, diagnosis, prescription, lab orders", "Medical record, prescription, lab orders, invoice — COMPLETED"],
        ["4", "Lab technician", "Collects the sample, enters the value, approves", "Lab order — APPROVED, with a flag"],
        ["5", "Pharmacist", "Dispenses the prescription", "Prescription DISPENSED, stock down, pharmacy charge added"],
        ["6", "Patient or accountant", "Pays the invoice", "Payment recorded, invoice PAID"],
        ["7", "Patient", "Reads reports and pays from the portal", "—"],
    ],
    [0.35, 1.35, 2.4, 2.9],
    font_size=9,
)

heading(doc, "One loop, four departments", 2)
code_block(
    doc,
    """
  Patient / Receptionist                Doctor                    Laboratory
          │                               │                           │
          │ 1 book slot                   │ 3 encounter               │ 4 collect → result
          ▼                               ▼                           ▼
     Appointment ─────────────────► Medical record ──────────► Lab order ──► approved
       PENDING                        + prescription                 │
          │ 2 confirm                     + lab orders                │
          ▼                               │                           │
      CONFIRMED ──────────────────────► Invoice ◄──── 5 pharmacy charge
                                          │
                                          ▼ 6 payment
                                         PAID  ──► 7 patient portal
""",
)
callout(
    doc,
    "Nothing happens silently",
    "Each arrow above writes an audit entry and, where a person needs to know, a notification. That is "
    "why the admin dashboard can show recent activity and why the patient hears about a report before "
    "the receptionist does.",
)

heading(doc, "What the patient receives, and when", 2)
data_table(
    doc,
    ["Moment", "Channels", "Message"],
    [
        ["Booking created", "in-app, email, SMS", "Your appointment with Dr. … is booked for 30 Nov, 9:00 am (consultation)."],
        ["Visit confirmed", "in-app, SMS", "Dr. … confirmed your appointment."],
        ["Laboratory report approved", "in-app, email", "Haemoglobin report is now available in your portal."],
        ["Prescription dispensed", "in-app, SMS", "Your medicines have been dispensed and added to your invoice."],
        ["Payment received", "in-app, email", "We received your payment for invoice INV-202611-08182."],
    ],
    [1.6, 1.4, 4.0],
    font_size=8.5,
)

# ------------------------------------------------------------------- 03
section_page(doc, "03", "Step 1 — Booking", "A slot only exists if the doctor works then, and only one patient can hold it.")
body_text(
    doc,
    "Booking can start from either side: a patient signs in and books for themselves, or the front "
    "desk books on their behalf. Both paths run the same validation.",
)
bullets(
    doc,
    [
        "The doctor's weekly windows (for example Mon–Sat, 09:00–13:00 and 15:00–18:00) are cut into 30-minute slots.",
        "Slots already taken are struck through; past slots never appear.",
        "The receptionist picks the patient, date and type (consultation, follow-up or emergency).",
        "Booking validates the window, then the patient's own calendar, then lets the database arbitrate.",
        "The appointment starts as PENDING and the patient is notified immediately.",
        "An emergency booking skips the slot grid and is created CONFIRMED — the patient is already in front of the doctor.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "reception-appointments.png",
    "Front desk view: the day's schedule on the left, the booking panel on the right with live slot availability.",
)
data_table(
    doc,
    ["Behind the screen", "Detail"],
    [
        ["Writes", "One Appointment row (hospital, doctor, patient, department, start, end, fee, type)."],
        ["Conflict safety", "A unique index on (doctorId, startTime) — two people tapping the same slot produce one booking and one SLOT_UNAVAILABLE."],
        ["Patient clash", "A patient cannot hold two overlapping appointments with any doctor (PATIENT_BUSY)."],
        ["Notifies", "Patient: in-app, email and SMS stub."],
        ["Audits", "appointment.create with actor, slot and type."],
    ],
    [1.3, 5.7],
    font_size=9,
)

# ------------------------------------------------------------------- 04
section_page(doc, "04", "Step 2 — Confirmation", "From a request to a promised appointment.")
body_text(
    doc,
    "A PENDING booking is a request. Someone at the hospital confirms it — usually the front desk, "
    "sometimes the doctor — and only then does the patient get a confirmed time.",
)
bullets(
    doc,
    [
        "Receptionist or doctor opens Appointments and presses Confirm on the row.",
        "The status moves to CONFIRMED and the patient receives a confirmation (in-app and SMS).",
        "If plans change, either side can cancel; the slot is released and can be booked again.",
        "A no-show is marked explicitly rather than deleted, so the appointment history stays honest.",
    ],
    size=10,
)
data_table(
    doc,
    ["From", "To", "Who can do it"],
    [
        ["PENDING", "CONFIRMED / CANCELLED / NO_SHOW", "Receptionist, doctor, hospital or super admin"],
        ["CONFIRMED", "IN_PROGRESS / COMPLETED / CANCELLED / NO_SHOW", "Doctor, receptionist"],
        ["IN_PROGRESS", "COMPLETED / CANCELLED", "Doctor"],
    ],
    [1.4, 3.2, 2.4],
    font_size=9,
)
callout(
    doc,
    "Patients can only cancel",
    "The patient role is allowed to cancel their own appointment and nothing else — every other "
    "transition is rejected with a permission error, even if the request is crafted by hand.",
)

heading(doc, "The messages involved", 2)
code_block(
    doc,
    """
Booked    "Your appointment with Dr. Priya Nair is booked for 30 Nov 2026, 9:00 am (consultation)."
Confirmed "Dr. Priya Nair confirmed your appointment."
Cancelled "Your appointment on 30 Nov 2026 has been cancelled."
""",
)

# ------------------------------------------------------------------- 05
section_page(doc, "05", "Step 3 — The encounter", "One screen that turns a visit into a clinical record, a prescription, lab orders and a bill.")
body_text(
    doc,
    "The doctor opens the appointment and works down the page: vitals, clinical note, prescription, "
    "investigations. Nothing is saved until the visit is completed, and then everything is saved together.",
)
bullets(
    doc,
    [
        "Vitals: blood pressure, pulse, temperature, SpO₂, height and weight — BMI is calculated server-side.",
        "Clinical note: chief complaint, symptoms, diagnosis, ICD-10 code, treatment plan, follow-up date.",
        "Prescription: pick a medicine from the stocked catalogue, set dose, frequency, duration and quantity.",
        "Investigations: tick the tests to order; the price of each is added to the visit.",
        "Complete encounter writes the record, the prescription and the lab orders in one transaction.",
        "The appointment flips to COMPLETED and the invoice is raised with the consultation line.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "doctor-encounter.png",
    "The encounter screen: the visit header carries the patient, the status and the allergies recorded at registration.",
)
callout(
    doc,
    "Append-only by design",
    "A medical record belongs to exactly one appointment and cannot be rewritten. A second POST for the "
    "same visit returns RECORD_EXISTS — the clinical trail is not editable after the fact.",
)

# ------------------------------------------------------------------- 06
section_page(doc, "06", "Step 4 — Laboratory", "Order, sample, result, approval — with the flag computed for you.")
bullets(
    doc,
    [
        "The doctor's order appears on the lab board as ORDERED, with the patient, the doctor and the test.",
        "Collect sample moves it to SAMPLE_COLLECTED and records the sample type.",
        "Enter value stores the measurement and compares it with the test's reference range.",
        "The platform sets the flag: LOW below the floor, HIGH above the ceiling, NORMAL in between — the report highlights it in red or green.",
        "Approve is a separate permission; approval notifies the patient and the ordering doctor and makes the report visible in the portal.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "labtech-lab.png",
    "Laboratory board: one row per order, with the reference range, the current value and the action for that state.",
)
data_table(
    doc,
    ["State", "What it means", "Action available"],
    [
        ["ORDERED", "Doctor asked for the test", "Collect sample"],
        ["SAMPLE_COLLECTED", "Specimen in the lab", "Enter result"],
        ["RESULT_UPLOADED", "Value stored and flagged", "Approve (lab or admin)"],
        ["APPROVED", "Visible to patient and doctor", "Locked"],
    ],
    [1.5, 3.2, 2.3],
    font_size=9,
)

# ------------------------------------------------------------------- 07
section_page(doc, "07", "Step 5 — Pharmacy", "Oldest batch first, expired stock never.")
body_text(
    doc,
    "A dispensed prescription is both a clinical act and a financial one: stock leaves the shelf and a "
    "line appears on the patient's invoice.",
)
bullets(
    doc,
    [
        "The pharmacist opens the dispensing queue; each card shows the patient, the doctor, the time and every line.",
        "Dispense consumes batches in expiry order (first in, first out), never touching expired or quarantined stock.",
        "If only unusable stock remains, the request is refused with a plain explanation instead of substituting something else.",
        "The prescription moves to DISPENSED and the medicines are added to the visit invoice at MRP.",
        "Stock falling to or below the reorder level raises a low-stock alert to the pharmacist and the hospital admin.",
        "A nightly job in the PRD's design would report batches expiring within 30 days; the dashboard already surfaces the same signal.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "admin-pharmacy.png",
    "Pharmacy: pending prescriptions on the left, stock on the right with reorder and expiry warnings.",
)
callout(
    doc,
    "Why FIFO matters",
    "Dispensing the newest batch first leaves older stock to expire on the shelf — a patient-safety and "
    "inventory problem. The queue always takes the batch closest to expiry, and blocks it the moment it "
    "passes.",
)

# ------------------------------------------------------------------- 08
section_page(doc, "08", "Step 6 — Billing", "One invoice per visit, assembled from every department that touched it.")
bullets(
    doc,
    [
        "The invoice is born when the encounter completes, carrying the consultation charge.",
        "Lab charges are appended when the doctor orders tests; pharmacy charges when medicines are dispensed.",
        "Reception or the accountant collects payment: card, UPI, cash or insurance.",
        "Part payments are allowed; the status becomes PARTIALLY_PAID and the remaining balance stays visible.",
        "When the balance reaches zero the invoice becomes PAID — and refuses further payment.",
        "Totals are always recomputed from the line items, so the amount billed can never drift from the detail.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "admin-billing.png",
    "Billing: each card is one invoice, with its line items, categories, payment history and a collect-payment action.",
)
data_table(
    doc,
    ["Invoice state", "Meaning"],
    [
        ["ISSUED", "Raised, waiting for payment"],
        ["PARTIALLY_PAID", "Something was paid, a balance remains"],
        ["PAID", "Settled — no further changes allowed"],
        ["VOID", "Cancelled; kept for the audit trail"],
    ],
    [1.6, 5.4],
    font_size=9,
)

# ------------------------------------------------------------------- 09
section_page(doc, "09", "Step 7 — What the patient sees", "Every clinical event above lands in one portal.")
body_text(
    doc,
    "The patient never needs to call the lab. As soon as a report is approved, a prescription dispensed or "
    "an invoice raised, the portal reflects it — and the notifications badge counts what is new.",
)
bullets(
    doc,
    [
        "Next visit, visits so far, prescriptions issued and the amount due — at a glance.",
        "Appointments with doctor, department and status; cancelled visits stay visible.",
        "Lab reports with reference ranges, results and the LOW / HIGH flag where it applies.",
        "Prescriptions with dose, frequency and duration.",
        "Invoices with a pay action that settles the outstanding balance from the portal.",
    ],
    size=10,
)
image_with_caption(
    doc,
    "patient-portal.png",
    "The patient portal: appointments, lab reports and prescriptions on the left, invoices with a pay action on the right.",
)

# ------------------------------------------------------------------- 10
section_page(doc, "10", "The admin view", "The same events, rolled up into the numbers a hospital runs on.")
body_text(
    doc,
    "Every action in the journey becomes a row the administration can act on: volume, money, stock, and "
    "who did what.",
)
image_with_caption(
    doc,
    "admin-dashboard.png",
    "Operational snapshot: appointments today, revenue, outstanding balance, low stock and the latest audit entries.",
)
image_with_caption(
    doc,
    "admin-admin.png",
    "Analytics: 14-day appointment and revenue trends, status mix and department load.",
)

# ------------------------------------------------------------------- 11
section_page(doc, "11", "Behind the scenes", "Exactly what each action writes, tells and records.")
data_table(
    doc,
    ["Action", "Rows written", "Who is notified", "Audit entry"],
    [
        ["Login", "Refresh token row", "—", "auth.login"],
        ["Book appointment", "Appointment (PENDING)", "Patient (in-app, email, SMS)", "appointment.create"],
        ["Confirm / cancel", "Appointment status", "Patient (SMS on confirm)", "appointment.confirmed / cancelled"],
        ["Complete encounter", "Medical record, prescription (+items), lab orders, invoice", "Lab technicians", "emr.create"],
        ["Lab result", "Lab order value + flag", "—", "lab.result"],
        ["Approve report", "Lab order APPROVED", "Patient (email), doctor (in-app)", "lab.approve"],
        ["Dispense", "Prescription DISPENSED, stock decrement, invoice lines", "Patient, pharmacist and admin on low stock", "prescription.dispense"],
        ["Payment", "Payment row, invoice paid amount and status", "Patient (email + in-app)", "invoice.pay"],
        ["Add stock batch", "Medicine batch", "—", "medicine.batch.create"],
    ],
    [1.35, 2.35, 1.9, 1.4],
    font_size=8.5,
)

heading(doc, "What a notification looks like", 2)
code_block(
    doc,
    """
Lab report approved
Haemoglobin report is now available in your portal.
[IN_APP · EMAIL]  entity: LabOrder/cmx0myipm011xuvhcrgl72l3d
""",
)
heading(doc, "What an audit row looks like", 2)
code_block(
    doc,
    """
{ action: "prescription.dispense", userId: "…", hospitalId: "…",
  entityType: "Prescription", entityId: "…",
  metadata: { lines: 2 }, createdAt: "2026-11-28T17:40:12Z" }
""",
)

# ------------------------------------------------------------------- 12
section_page(doc, "12", "Status machines", "The three lifecycles the platform enforces.")
heading(doc, "Appointment", 2)
data_table(
    doc,
    ["State", "Meaning", "Can move to"],
    [
        ["PENDING", "Requested, not yet promised", "CONFIRMED, CANCELLED, NO_SHOW"],
        ["CONFIRMED", "Promised to the patient", "IN_PROGRESS, COMPLETED, CANCELLED, NO_SHOW"],
        ["IN_PROGRESS", "Doctor has started", "COMPLETED, CANCELLED"],
        ["COMPLETED", "Encounter written, invoice raised", "—"],
        ["CANCELLED / NO_SHOW", "Closed without a visit", "—"],
    ],
    [1.6, 2.6, 2.8],
    font_size=9,
)
heading(doc, "Laboratory order", 2)
data_table(
    doc,
    ["State", "Meaning", "Can move to"],
    [
        ["ORDERED", "Raised by the doctor", "SAMPLE_COLLECTED"],
        ["SAMPLE_COLLECTED", "Specimen received", "RESULT_UPLOADED"],
        ["RESULT_UPLOADED", "Value stored, flag computed", "APPROVED"],
        ["APPROVED", "Released to patient and doctor", "—"],
    ],
    [1.6, 2.6, 2.8],
    font_size=9,
)
heading(doc, "Invoice", 2)
data_table(
    doc,
    ["State", "Meaning", "Can move to"],
    [
        ["DRAFT", "Items still being added", "ISSUED"],
        ["ISSUED", "Presented to the patient", "PARTIALLY_PAID, PAID, VOID"],
        ["PARTIALLY_PAID", "Balance outstanding", "PAID, VOID"],
        ["PAID", "Settled", "—"],
    ],
    [1.6, 2.6, 2.8],
    font_size=9,
)

# ------------------------------------------------------------------- 13
section_page(doc, "13", "Ten-minute demo script", "Follow this in order to see the whole loop on the live site.")
heading(doc, "Before you start", 2)
bullets(
    doc,
    [
        "Keep the live URL open in one tab and sign in as one role at a time; the role badge in the top-right confirms who you are.",
        "Open a private window for the patient, so a staff session and a patient session can be on screen together.",
        "The seeded hospital already has four weeks of history, so every dashboard and queue has rows in it.",
    ],
    size=9.5,
)
gap(doc, 8)
body_text(
    doc,
    "The whole loop takes about five minutes. The only step that needs a number typed in is the lab "
    "result; everything else is a click or two.",
    size=9,
)

data_table(
    doc,
    ["#", "Sign in as", "Do this", "You should see"],
    [
        ["1", "Receptionist", "Appointments → pick a doctor, date (tomorrow), a free slot → Confirm booking", "New row, status PENDING"],
        ["2", "Receptionist", "Press Confirm on that row", "Status CONFIRMED"],
        ["3", "Doctor (that doctor)", "Dashboard → today's list → Start encounter", "Encounter screen"],
        ["4", "Doctor", "Fill vitals, diagnosis, add one medicine, tick one lab test → Complete encounter", "Record saved, visit COMPLETED"],
        ["5", "Lab Technician", "Lab → the new order → Collect sample → enter a value → Approve", "Flag LOW/HIGH/NORMAL, report approved"],
        ["6", "Pharmacist", "Pharmacy → the new prescription → Dispense", "Prescription DISPENSED, stock reduced"],
        ["7", "Receptionist or Accountant", "Billing → open the new invoice → Collect payment", "Balance drops, status PAID when settled"],
        ["8", "Patient (that patient)", "Portal", "Visit, report, prescription and invoice are all there"],
        ["9", "Hospital Admin", "Dashboard and Analytics", "Counters and trends moved"],
    ],
    [0.35, 1.35, 3.0, 2.3],
    font_size=8.5,
)
callout(
    doc,
    "Tip",
    "Use the role buttons on the login screen — you do not need to remember the emails while demoing. "
    "Every account uses the password Password123!",
)

# ------------------------------------------------------------------- 14
section_page(doc, "14", "If something goes wrong", "The messages you are most likely to meet, and what they mean.")
data_table(
    doc,
    ["Message", "Why it happens", "What to do"],
    [
        ["This slot was just booked by another patient", "Two people took the same slot; the database kept one", "Pick another slot — the grid refreshes"],
        ["The patient already has an appointment in this slot", "The patient is already booked with another doctor", "Choose a different time"],
        ["The doctor does not consult at that time", "Slot outside the weekly windows", "Pick a slot from the grid"],
        ["Only expired or quarantined stock remains", "The batch on the shelf is unusable", "Add fresh stock from Pharmacy"],
        ["A medical record already exists for this appointment", "The encounter was completed earlier", "Open the visit to read the record"],
        ["This invoice is already settled", "No balance is left", "Nothing to collect"],
        ["Payment exceeds the outstanding balance", "Amount typed is larger than the due", "Enter the exact balance"],
        ["You do not have access to this resource", "The role is not allowed this action", "Sign in with the right role"],
        ["No slots published for this day", "Sunday, or a date outside the doctor's windows", "Try a weekday"],
        ["Incorrect email or password", "Typo, or the demo seed is not loaded", "Use the role button on the login screen"],
        ["The encounter button is missing", "You are signed in as a role that cannot write notes", "Sign in as the treating doctor"],
        ["Everything looks reset after a redeploy", "The deployed demo keeps its data per instance", "Attach PostgreSQL for durable data (see the technical report)"],
    ],
    [2.4, 2.4, 2.2],
    font_size=8.5,
)
gap(doc, 4)
body_text(
    doc,
    "Errors are designed to be readable: the API returns a code and a sentence, and the screen shows "
    "the sentence rather than a stack trace.",
    size=9,
)

# ------------------------------------------------------------------- 15
section_page(doc, "15", "Where the code lives")
data_table(
    doc,
    ["Workflow", "Files"],
    [
        ["Booking and slots", "src/lib/appointments.ts · src/app/api/appointments/route.ts · appointments/booking-panel.tsx"],
        ["Encounter", "src/app/api/medical-records/route.ts · encounters/[id]/encounter-form.tsx"],
        ["Laboratory", "src/lib/lab.ts · src/app/api/lab-orders/[id]/route.ts"],
        ["Pharmacy", "src/lib/pharmacy.ts · src/app/api/prescriptions/[id]/dispense/route.ts"],
        ["Billing", "src/lib/billing.ts · src/app/api/invoices/[id]/pay/route.ts"],
        ["Permissions", "src/lib/rbac.ts · src/lib/api.ts (requirePermission, tenantScope)"],
        ["Status machines", "route handlers, plus the tables in section 12"],
    ],
    [1.8, 5.2],
    font_size=9,
)
body_text(
    doc,
    "The technical report (docs/MedCore-HMS-Technical-Report.docx) goes one level deeper: schema, "
    "security model, API reference and test evidence. This guide is the map; that report is the wiring "
    "diagram.",
    size=9,
)

heading(doc, "The vocabulary used in this guide", 2)
data_table(
    doc,
    ["Term", "What it means here"],
    [
        ["Encounter", "One visit: vitals, notes, prescription and orders for a single appointment"],
        ["Slot", "A 30-minute bookable window cut from the doctor's weekly availability"],
        ["Dispense", "Hand the medicines over, take stock out and bill the visit"],
        ["Flag", "LOW / HIGH / NORMAL, computed from the test's reference range"],
        ["Tenant", "A hospital. Every record carries its hospital id"],
        ["Audit entry", "A row recording who did what, when"],
    ],
    [1.3, 5.7],
    font_size=9,
)

doc.core_properties.title = "MedCore HMS — Workflow Guide"
doc.core_properties.subject = "How the platform works, end to end"
doc.core_properties.author = "MedCore HMS"
doc.core_properties.category = "Workflow Guide"
doc.core_properties.comments = "Version 1.0 — companion to the technical report"

doc.save(OUT)
print("saved", OUT, "tables", len(doc.tables))
