# MedCore HMS

A multi-tenant Hospital Management Platform built from the MedCore HMS PRD:
appointments, EMR, prescriptions, laboratory, pharmacy, billing and analytics —
one codebase, nine roles, per-hospital data isolation.

**Live demo:** https://medcore-hms-nine.vercel.app — sign in with any account from
the table below (password `Password123!`).

![Login](screenshots/login.png)

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js 15 (App Router) + React 19 + TypeScript | Server components for data-heavy pages, route handlers for the REST API |
| Data | Prisma ORM + SQLite (dev) | Same schema runs on PostgreSQL — change `provider`/`DATABASE_URL` |
| Auth | JWT access token (15 min) + rotating refresh token (7 days), bcrypt cost 12 | Matches the PRD's auth specification |
| UI | Hand-rolled CSS design system in `globals.css` | Navy/blue palette from the PRD document, no UI dependency |

Redis-backed features from the PRD (refresh-token store, rate limiting) are
implemented in-process/DB so the demo runs with zero infrastructure; both are
isolated behind `src/lib/auth.ts` and `src/lib/rate-limit.ts`.

## Run it

```bash
pnpm install
pnpm db:push        # create prisma/dev.db from the schema
pnpm db:seed        # 2 hospitals, 30 patients, 346 appointments, invoices, stock
pnpm dev            # http://localhost:3000
```

Every demo account uses the password `Password123!`:

| Role | Email |
| --- | --- |
| Super Admin | `root@medcore.test` |
| Hospital Admin | `admin@sunrise.test` |
| Doctor | `priya.nair@sunrise.test` |
| Receptionist | `reception@sunrise.test` |
| Nurse | `nurse@sunrise.test` |
| Lab Technician | `lab@sunrise.test` |
| Pharmacist | `pharmacy@sunrise.test` |
| Accountant | `accounts@sunrise.test` |
| Patient | `patient1@medcore.test` |

A second tenant (`Green Valley Medical Centre`, Pune) exists to demonstrate
isolation: `admin@greenvalley.test`, `kavita.joshi@greenvalley.test`.

## Domain model

15 Prisma models cover the PRD's core entities: `Hospital`, `Department`,
`User`, `Doctor`, `DoctorAvailability`, `Patient`, `Appointment`,
`MedicalRecord`, `Prescription(+Item)`, `Medicine`, `MedicineBatch`, `LabTest`,
`LabOrder`, `Invoice(+Item)`, `Payment`, `Notification`, `AuditLog`,
`RefreshToken`.

Rules enforced in code, not just in the UI:

* **Tenancy** — every hospital-scoped query filters `hospitalId`; `assertTenant`
  rejects cross-hospital writes (403).
* **Double booking** — `@@unique([doctorId, startTime])` plus a transaction
  means two simultaneous requests for one slot produce exactly one booking and
  one `SLOT_UNAVAILABLE`.
* **Patient overlap** — a patient cannot hold two overlapping appointments.
* **Visits** — an encounter is append-only: one record per appointment, and the
  appointment can only move PENDING → CONFIRMED → IN_PROGRESS → COMPLETED.
* **Pharmacy** — FIFO across batches; expired or quarantined stock is never
  dispensed (409 with an explanatory message).
* **Billing** — invoice totals are always recomputed from line items, so a
  consultation + lab + pharmacy visit can never drift from its detail rows.
* **Lab** — flags are derived from the test's reference range; only an
  approved report is visible to the patient.
* **Audit** — every write records actor, action, entity and metadata.

## API

All responses use one envelope:

```json
{ "success": true, "data": {}, "message": "OK" }
{ "success": false, "error": { "code": "SLOT_UNAVAILABLE", "message": "…" } }
```

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Directory | `GET /api/doctors`, `GET /api/doctors/:id/slots?date=`, `GET /api/departments`, `GET/POST /api/hospitals` |
| Patients | `GET/POST /api/patients` |
| Visits | `GET/POST /api/appointments`, `PATCH /api/appointments/:id`, `GET/POST /api/medical-records` |
| Pharmacy | `GET/POST /api/medicines`, `POST /api/medicines/:id/batches`, `GET /api/prescriptions`, `POST /api/prescriptions/:id/dispense` |
| Lab | `GET /api/lab-orders`, `PATCH /api/lab-orders/:id` (`collect` / `result` / `approve`) |
| Billing | `GET /api/invoices`, `POST /api/invoices/:id/pay` |
| Ops | `GET /api/notifications`, `PATCH /api/notifications`, `GET /api/analytics/summary` |

## Screens

| | |
| --- | --- |
| ![Admin dashboard](screenshots/admin-dashboard.png) | ![Analytics](screenshots/admin-admin.png) |
| ![Doctor dashboard](screenshots/doctor-dashboard.png) | ![Encounter](screenshots/doctor-encounter.png) |
| ![Pharmacy](screenshots/admin-pharmacy.png) | ![Billing](screenshots/admin-billing.png) |
| ![Patient portal](screenshots/patient-portal.png) | ![Laboratory](screenshots/doctor-lab.png) |

## Verify

```bash
pnpm test:api      # 21 acceptance checks against a running server
```

The suite covers tenancy isolation, patient-record isolation, RBAC, double
booking under concurrency, refresh-token reuse detection (whole family revoked),
expired-stock refusal, invoice line-item integrity, the lab flag/approval
workflow, payment states and cross-patient payment attempts.

```bash
node scripts/smoke.mjs        # every page responds 200 for each demo role
node scripts/screenshots.mjs  # regenerates screenshots/ with headless Chrome
```

## Deploy

Deployed at **https://medcore-hms-nine.vercel.app** (project `medcore-hms`,
region bom1). Redeploy with:

```bash
node scripts/deploy.mjs      # link + AUTH_SECRET + vercel --prod
```

The project is Vercel-ready: `vercel.json` sets the build command to
`scripts/vercel-build.mjs`, which prepares the database before building.

```bash
npx vercel login      # once, opens the browser
npx vercel --prod     # build + deploy; prints the production URL
```

**Database.** Two modes, chosen by `DATABASE_URL`:

* *Demo mode (default, no setup)* — the seeded SQLite snapshot in `prisma/dev.db`
  is bundled with the functions and copied to `/tmp` on cold start. Every demo
  account works immediately; writes live per instance and reset on redeploy.
* *PostgreSQL* — set `DATABASE_URL` in the Vercel project (Neon, Supabase or
  Vercel Postgres). The build switches the Prisma provider, pushes the schema
  and seeds once if the database is empty.

Environment variables for a production deployment: `DATABASE_URL` (optional),
`AUTH_SECRET` (required — 32+ random bytes).

## Report

Two documents live in `docs/`:

* **Workflow Guide** — `MedCore-HMS-Workflow-Guide.docx` (16 pages): the seven-step
  patient journey, what each role sees, what the platform writes behind each
  action, the status machines, a ten-minute demo script and an FAQ. Start here if
  you want to understand how the product works.
* **Technical Report** — `MedCore-HMS-Technical-Report.docx` (19 pages):
  architecture, data model, security and RBAC, API reference, screenshots and the
  21-check test evidence.

Both are generated from the project's own numbers by `docs/build_report.py` and
`docs/build_workflow.py`; PDFs sit beside each DOCX.

## Layout

```
prisma/
  schema.prisma        data model
  seed.mjs             deterministic demo data
src/
  app/(app)/           authenticated screens (dashboard, appointments, patients,
                       encounters, lab, pharmacy, billing, admin, portal, …)
  app/api/             REST route handlers
  app/login/           sign-in
  lib/                 auth, RBAC, api envelope, appointments, pharmacy,
                       billing, lab, notifications, rate limiting
tests/api.test.mjs     acceptance suite
scripts/               smoke, screenshots, manifest helper
```

## Production notes

* Swap SQLite for PostgreSQL: set `provider = "postgresql"` and a real
  `DATABASE_URL`, then `prisma migrate deploy`.
* Move refresh tokens and rate-limit counters to Redis (`rt:{userId}:{deviceId}`),
  as specified in the PRD.
* Replace the in-memory notification log with BullMQ queues + Resend/Twilio.
* Set a strong `AUTH_SECRET` (32+ bytes) and serve over HTTPS so the
  `secure` cookie flag applies.
