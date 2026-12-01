# Builds MedCore-HMS-v1.0.zip: source, docs, screenshots and a START-HERE file.
$ErrorActionPreference = 'Stop'

$root = 'C:\Users\JS\Documents\deepseek-harness\default-workspace\medcore-hms'
$stage = Join-Path $env:TEMP 'medcore-hms-stage\MedCore-HMS-v1.0'
$zip = 'C:\Users\JS\Documents\deepseek-harness\default-workspace\MedCore-HMS-v1.0.zip'

Set-Location $root
if (Test-Path (Split-Path $stage)) { Remove-Item (Split-Path $stage) -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

# --- source and configuration -------------------------------------------------
$files = @(
    'README.md',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'tsconfig.json',
    'next.config.mjs',
    'next-env.d.ts',
    'vercel.json',
    '.vercelignore',
    '.gitignore',
    '.env.example',
    'prisma/schema.prisma',
    'prisma/seed.mjs',
    'prisma/dev.db',
    'tests/api.test.mjs'
)
foreach ($f in $files) {
    $dest = Join-Path $stage $f
    New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
    Copy-Item $f $dest
}

foreach ($dir in @('src', 'scripts', 'docs', 'screenshots')) {
    Copy-Item $dir (Join-Path $stage $dir) -Recurse -Force
}

# prune build noise that may have slipped in
Get-ChildItem $stage -Recurse -File | Where-Object {
    $_.Name -like '*.log' -or $_.Name -eq 'last-run.txt' -or $_.Extension -eq '.pyc'
} | Remove-Item -Force
Get-ChildItem $stage -Recurse -Directory -Filter '__pycache__' |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

# --- START-HERE ---------------------------------------------------------------
$start = @'
MedCore HMS v1.0 — Hospital Management Platform
==============================================

A multi-tenant hospital platform built from the MedCore HMS PRD: appointments,
EMR, prescriptions, laboratory, pharmacy, billing, notifications and analytics.
Nine roles, per-hospital data isolation.

LIVE DEMO
  https://medcore-hms-nine.vercel.app
  Password for every account: Password123!

RUN IT LOCALLY (Node 20+ and pnpm)
  1. pnpm install
  2. pnpm db:push      (creates prisma/dev.db from the schema)
  3. pnpm db:seed      (2 hospitals, 30 patients, ~340 appointments)
  4. pnpm dev          → http://localhost:3000

  A pre-seeded database is already included (prisma/dev.db), so steps 2-3 are
  only needed after a schema change or to reset the demo data.

DOCUMENTS (docs/)
  MedCore-HMS-Workflow-Guide.docx / .pdf   How it works, step by step (16 pages)
  MedCore-HMS-Technical-Report.docx / .pdf Architecture, data model, API (19 pages)

SCREENSHOTS (screenshots/)
  login, dashboards, encounter, laboratory, pharmacy, billing, patient portal,
  analytics and the live deployment.

TESTS
  pnpm test:api       21 acceptance checks (server must be running)

DEMO ACCOUNTS (password Password123!)
  root@medcore.test          Super Admin
  admin@sunrise.test         Hospital Admin
  priya.nair@sunrise.test    Doctor
  reception@sunrise.test     Receptionist
  nurse@sunrise.test         Nurse
  lab@sunrise.test           Lab Technician
  pharmacy@sunrise.test      Pharmacist
  accounts@sunrise.test      Accountant
  patient1@medcore.test      Patient
  admin@greenvalley.test     Second tenant (Pune)
'@
Set-Content -Path (Join-Path $stage 'START-HERE.txt') -Value $start -Encoding utf8

# --- manifest -----------------------------------------------------------------
$manifest = Get-ChildItem $stage -Recurse -File |
    Sort-Object FullName |
    ForEach-Object {
        $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
        $kb = [math]::Round($_.Length / 1KB, 1)
        "$rel`t$kb KB"
    }
Set-Content -Path (Join-Path $stage 'MANIFEST.txt') -Value $manifest -Encoding utf8

# --- zip ----------------------------------------------------------------------
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $stage -DestinationPath $zip -CompressionLevel Optimal

$info = Get-Item $zip
"zip: $($info.FullName)"
"size: {0:N2} MB" -f ($info.Length / 1MB)
"files in package: {0}" -f (Get-ChildItem $stage -Recurse -File).Count
