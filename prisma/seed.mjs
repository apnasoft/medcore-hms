/**
 * Demo seed for MedCore HMS.
 *
 * Creates two hospitals, the full nine-role staff set, 30 patients, inventory,
 * lab catalogue, four weeks of appointment history with EMRs, prescriptions,
 * lab reports, invoices and notifications — enough for every dashboard to look
 * alive on first login.
 *
 * Run: node prisma/seed.mjs
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const PASSWORD = "Password123!";
const SLOT = 30;
const IST = 330;

let seed = 20261126;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (min, max) => min + Math.floor(rnd() * (max - min + 1));

function istInstant(dateStr, minutes) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes - IST, 0, 0));
}
function shiftDate(base, days) {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const TODAY = new Date().toISOString().slice(0, 10);

async function main() {
  console.log("Resetting database…");
  await prisma.$transaction([
    prisma.payment.deleteMany(),
    prisma.invoiceItem.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.labOrder.deleteMany(),
    prisma.prescriptionItem.deleteMany(),
    prisma.prescription.deleteMany(),
    prisma.medicalRecord.deleteMany(),
    prisma.appointment.deleteMany(),
    prisma.medicineBatch.deleteMany(),
    prisma.medicine.deleteMany(),
    prisma.labTest.deleteMany(),
    prisma.doctorAvailability.deleteMany(),
    prisma.doctor.deleteMany(),
    prisma.patient.deleteMany(),
    prisma.department.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.user.deleteMany(),
    prisma.hospital.deleteMany(),
  ]);

  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  const hospitals = [
    {
      name: "Sunrise Multispeciality Hospital",
      slug: "sunrise",
      city: "Mumbai",
      phone: "+91 22 4000 1200",
      address: "14 Marine Lines, Mumbai 400020",
      bedCount: 220,
    },
    {
      name: "Green Valley Medical Centre",
      slug: "greenvalley",
      city: "Pune",
      phone: "+91 20 6600 8800",
      address: "7 Baner Road, Pune 411045",
      bedCount: 80,
    },
  ];
  const [sunrise, greenvalley] = await Promise.all(
    hospitals.map((h) => prisma.hospital.create({ data: { ...h, verified: true } })),
  );

  // ---------------------------------------------------------------- platform
  await prisma.user.create({
    data: {
      email: "root@medcore.test",
      passwordHash,
      fullName: "Platform Administrator",
      role: "SUPER_ADMIN",
      phone: "+91 90000 10001",
    },
  });

  // ---------------------------------------------------------------- staff
  const staffPlan = [
    [sunrise, "HOSPITAL_ADMIN", "Ananya Deshpande", "admin@sunrise.test"],
    [sunrise, "RECEPTIONIST", "Farhan Qureshi", "reception@sunrise.test"],
    [sunrise, "NURSE", "Lata Sawant", "nurse@sunrise.test"],
    [sunrise, "LAB_TECHNICIAN", "Rakesh Pawar", "lab@sunrise.test"],
    [sunrise, "PHARMACIST", "Neha Bhosale", "pharmacy@sunrise.test"],
    [sunrise, "ACCOUNTANT", "Suresh Menon", "accounts@sunrise.test"],
    [greenvalley, "HOSPITAL_ADMIN", "Harpreet Singh", "admin@greenvalley.test"],
    [greenvalley, "RECEPTIONIST", "Pooja Kadam", "reception@greenvalley.test"],
    [greenvalley, "LAB_TECHNICIAN", "Sameer Gaikwad", "lab@greenvalley.test"],
    [greenvalley, "PHARMACIST", "Ritu Sharma", "pharmacy@greenvalley.test"],
  ];
  const staff = {};
  for (const [hospital, role, fullName, email] of staffPlan) {
    staff[email] = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        role,
        hospitalId: hospital.id,
        phone: `+91 90000 ${int(20000, 29999)}`,
      },
    });
  }

  // ------------------------------------------------------------- departments
  const deptNames = {
    [sunrise.id]: ["Cardiology", "General Medicine", "Orthopaedics", "Paediatrics", "Dermatology"],
    [greenvalley.id]: ["General Medicine", "Cardiology", "ENT"],
  };
  const departments = {};
  for (const [hospitalId, names] of Object.entries(deptNames)) {
    departments[hospitalId] = {};
    for (const name of names) {
      departments[hospitalId][name] = await prisma.department.create({
        data: { hospitalId, name, description: `${name} outpatient and inpatient care` },
      });
    }
  }

  const doctorPlan = [
    [sunrise, "Anil Mehta", "anil.mehta@sunrise.test", "Cardiology", "Interventional Cardiology", "MD, DM (Cardiology)", 18, 90000],
    [sunrise, "Priya Nair", "priya.nair@sunrise.test", "General Medicine", "Internal Medicine", "MBBS, MD", 11, 60000],
    [sunrise, "Rohan Kulkarni", "rohan.kulkarni@sunrise.test", "Orthopaedics", "Joint Replacement", "MS (Ortho)", 14, 80000],
    [sunrise, "Sneha Iyer", "sneha.iyer@sunrise.test", "Paediatrics", "Paediatric Care", "MBBS, DCH", 8, 55000],
    [sunrise, "Vikram Rao", "vikram.rao@sunrise.test", "Dermatology", "Clinical Dermatology", "MD (DVL)", 9, 65000],
    [greenvalley, "Kavita Joshi", "kavita.joshi@greenvalley.test", "General Medicine", "Family Medicine", "MBBS, MD", 12, 55000],
    [greenvalley, "Arjun Desai", "arjun.desai@greenvalley.test", "Cardiology", "Non-invasive Cardiology", "MD, DNB", 15, 75000],
    [greenvalley, "Meera Pillai", "meera.pillai@greenvalley.test", "ENT", "Otolaryngology", "MS (ENT)", 7, 50000],
  ];
  const doctors = [];
  for (const [hospital, name, email, dept, specialisation, qualification, experienceYears, fee] of doctorPlan) {
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: name,
        role: "DOCTOR",
        hospitalId: hospital.id,
        phone: `+91 90000 ${int(30000, 39999)}`,
      },
    });
    const doctor = await prisma.doctor.create({
      data: {
        userId: user.id,
        hospitalId: hospital.id,
        departmentId: departments[hospital.id][dept].id,
        specialisation,
        qualification,
        experienceYears,
        consultationFeePaise: fee,
        bio: `${specialisation} consultant at ${hospital.name}.`,
      },
    });
    doctors.push({ ...doctor, user });
    for (const weekday of [1, 2, 3, 4, 5, 6]) {
      await prisma.doctorAvailability.createMany({
        data: [
          { doctorId: doctor.id, weekday, startMinute: 9 * 60, endMinute: 13 * 60, slotMinutes: SLOT },
          { doctorId: doctor.id, weekday, startMinute: 15 * 60, endMinute: 18 * 60, slotMinutes: SLOT },
        ],
      });
    }
  }

  // ----------------------------------------------------------------- patients
  const firstNames = ["Aarav", "Isha", "Vivaan", "Diya", "Kabir", "Ananya", "Reyansh", "Myra", "Advait", "Saanvi", "Arjun", "Riya", "Krishna", "Ira", "Dhruv", "Aisha", "Yash", "Tara", "Neel", "Kiara", "Om", "Nitya", "Rudra", "Pari", "Aryan", "Meera", "Dev", "Sara", "Ishaan", "Aadhya"];
  const lastNames = ["Sharma", "Patel", "Reddy", "Iyer", "Khan", "Gupta", "Joshi", "Nair", "Mehta", "Kulkarni", "Das", "Bose", "Chopra", "Verma", "Shetty"];
  const bloodGroups = ["O+", "A+", "B+", "AB+", "O-", "A-", "B-"];
  const allergies = [null, null, null, "Penicillin", "Sulfa drugs", "Peanuts", "Dust, pollen"];
  const patients = [];
  for (let i = 0; i < 30; i += 1) {
    const hospital = i < 22 ? sunrise : greenvalley;
    const fullName = `${firstNames[i]} ${lastNames[i % lastNames.length]}`;
    const email = `patient${i + 1}@medcore.test`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        role: "PATIENT",
        hospitalId: hospital.id,
        phone: `+91 98${int(10000000, 99999999)}`,
      },
    });
    const patient = await prisma.patient.create({
      data: {
        userId: user.id,
        hospitalId: hospital.id,
        mrn: `${hospital.slug === "sunrise" ? "SUN" : "GVM"}-${String(1000 + i + 1)}`,
        dob: new Date(Date.UTC(int(1948, 2018), int(0, 11), int(1, 28))),
        gender: i % 2 === 0 ? "Male" : "Female",
        bloodGroup: pick(bloodGroups),
        phone: user.phone,
        address: `${int(1, 90)} ${pick(["Hill Road", "MG Road", "Linking Road", "FC Road", "Baner Road"])}, ${hospital.city}`,
        allergies: pick(allergies),
        emergencyContact: `+91 97${int(10000000, 99999999)}`,
      },
    });
    patients.push({ ...patient, user, hospital });
  }

  // ----------------------------------------------------------------- pharmacy
  const medicinePlan = [
    ["Paracetamol", "tablet", "500 mg", 300, 350, 60],
    ["Amoxicillin", "capsule", "500 mg", 900, 1050, 40],
    ["Azithromycin", "tablet", "500 mg", 1800, 2100, 30],
    ["Metformin", "tablet", "500 mg", 260, 300, 80],
    ["Amlodipine", "tablet", "5 mg", 180, 220, 60],
    ["Atorvastatin", "tablet", "10 mg", 340, 400, 50],
    ["Pantoprazole", "tablet", "40 mg", 420, 490, 40],
    ["Cetirizine", "tablet", "10 mg", 130, 160, 50],
    ["Ibuprofen", "tablet", "400 mg", 220, 260, 40],
    ["Ondansetron", "tablet", "4 mg", 310, 360, 25],
    ["ORS", "sachet", "20.5 g", 180, 220, 30],
    ["Salbutamol", "inhaler", "100 mcg", 2400, 2750, 15],
    ["Vitamin D3", "capsule", "60k IU", 700, 820, 30],
    ["Insulin Glargine", "injection", "100 IU/mL", 4200, 4800, 10],
  ];
  const medicines = {};
  for (const hospital of [sunrise, greenvalley]) {
    medicines[hospital.id] = [];
    const subset = hospital.id === sunrise.id ? medicinePlan : medicinePlan.slice(0, 8);
    for (const [name, form, strength, unitPricePaise, mrpPaise, reorderLevel] of subset) {
      const medicine = await prisma.medicine.create({
        data: {
          hospitalId: hospital.id,
          name,
          form,
          strength,
          unitPricePaise,
          mrpPaise,
          reorderLevel,
          manufacturer: pick(["Cipla", "Sun Pharma", "Dr. Reddy's", "Zydus", "Torrent"]),
        },
      });
      medicines[hospital.id].push(medicine);
    }
  }

  // Batches: healthy stock, one low-stock item, one expiring soon, one expired-only.
  const allMedicines = Object.values(medicines).flat();
  for (const medicine of allMedicines) {
    const base = medicine.name === "Insulin Glargine" ? 8 : int(60, 220);
    await prisma.medicineBatch.create({
      data: {
        medicineId: medicine.id,
        batchNo: `B${int(10000, 99999)}`,
        mfgDate: new Date(Date.UTC(2026, int(0, 5), int(1, 28))),
        expiryDate: new Date(Date.UTC(2027, int(6, 11), int(1, 28))),
        quantity: base,
        unitCostPaise: Math.round(medicine.unitPricePaise * 0.7),
        mrpPaise: medicine.mrpPaise,
      },
    });
  }
  const paracetamolSun = medicines[sunrise.id].find((m) => m.name === "Paracetamol");
  await prisma.medicineBatch.create({
    data: {
      medicineId: paracetamolSun.id,
      batchNo: "B-EXP-01",
      mfgDate: new Date(Date.UTC(2024, 0, 10)),
      expiryDate: new Date(Date.UTC(2025, 0, 10)),
      quantity: 120,
      unitCostPaise: 200,
      mrpPaise: 350,
    },
  });
  const azithroSun = medicines[sunrise.id].find((m) => m.name === "Azithromycin");
  await prisma.medicineBatch.create({
    data: {
      medicineId: azithroSun.id,
      batchNo: "B-EXP-02",
      mfgDate: new Date(Date.UTC(2024, 2, 1)),
      expiryDate: new Date(Date.UTC(2025, 2, 1)),
      quantity: 60,
      unitCostPaise: 1500,
      mrpPaise: 2100,
    },
  });
  const orsSun = medicines[sunrise.id].find((m) => m.name === "ORS");
  await prisma.medicineBatch.updateMany({
    where: { medicineId: orsSun.id },
    data: { quantity: 6 },
  });

  // -------------------------------------------------------------------- labs
  const labPlan = [
    ["Haemoglobin", "HB", "Haematology", 25000, "g/dL", 13.0, 17.5],
    ["Total WBC Count", "WBC", "Haematology", 30000, "10^3/µL", 4.0, 11.0],
    ["Fasting Blood Sugar", "FBS", "Biochemistry", 20000, "mg/dL", 70, 100],
    ["HbA1c", "HBA1C", "Biochemistry", 55000, "%", 4.0, 5.7],
    ["Total Cholesterol", "CHOL", "Lipid Profile", 22000, "mg/dL", 125, 200],
    ["TSH", "TSH", "Hormones", 45000, "µIU/mL", 0.4, 4.2],
    ["Serum Creatinine", "CREAT", "Biochemistry", 24000, "mg/dL", 0.6, 1.3],
  ];
  const labTests = {};
  for (const hospital of [sunrise, greenvalley]) {
    labTests[hospital.id] = [];
    for (const [name, code, category, pricePaise, unit, refLow, refHigh] of labPlan) {
      labTests[hospital.id].push(
        await prisma.labTest.create({
          data: { hospitalId: hospital.id, name, code, category, pricePaise, unit, refLow, refHigh },
        }),
      );
    }
  }

  // ------------------------------------------------------------ appointments
  const diagnoses = [
    ["Acute viral pharyngitis", "J02.9", "Paracetamol 500 mg TDS for 3 days, warm saline gargles"],
    ["Essential hypertension, uncontrolled", "I10", "Amlodipine 5 mg OD, low-salt diet, review in 2 weeks"],
    ["Type 2 diabetes mellitus", "E11.9", "Metformin 500 mg BD after meals, HbA1c review in 3 months"],
    ["Acute gastroenteritis", "A09", "ORS after every loose stool, Ondansetron 4 mg SOS"],
    ["Mechanical low back pain", "M54.5", "Ibuprofen 400 mg BD for 5 days, physiotherapy"],
    ["Iron deficiency anaemia", "D50.9", "Oral iron supplementation, repeat CBC in 4 weeks"],
    ["Allergic rhinitis", "J30.4", "Cetirizine 10 mg HS, avoid dust exposure"],
    ["Community-acquired pneumonia", "J18.9", "Azithromycin 500 mg OD for 5 days, chest X-ray review"],
    ["Migraine without aura", "G43.0", "Trigger diary, Paracetamol SOS, neurology review"],
    ["Dyslipidaemia", "E78.5", "Atorvastatin 10 mg HS, lipid profile in 8 weeks"],
  ];
  const complaints = [
    "Fever and sore throat for 3 days",
    "Headache and blurred vision",
    "Increased thirst and frequent urination",
    "Loose stools and vomiting since yesterday",
    "Lower back pain after lifting weights",
    "Fatigue and breathlessness on exertion",
    "Sneezing and itchy eyes every morning",
    "Cough with yellow sputum and fever",
    "Recurrent throbbing headache with nausea",
    "Routine health check-up",
  ];

  let appointmentCount = 0;
  let recordCount = 0;
  let prescriptionCount = 0;
  let labOrderCount = 0;
  let invoiceCount = 0;

  for (const doctor of doctors) {
    const hospital = doctor.hospitalId === sunrise.id ? sunrise : greenvalley;
    const hospitalPatients = patients.filter((p) => p.hospitalId === hospital.id);
    for (let dayOffset = -21; dayOffset <= 3; dayOffset += 1) {
      const dateStr = shiftDate(new Date(TODAY), dayOffset);
      const weekday = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      if (weekday === 0) continue;
      const appointmentsToday = int(1, 3);
      const usedSlots = new Set();
      for (let n = 0; n < appointmentsToday; n += 1) {
        const windowStart = n % 2 === 0 ? 9 * 60 : 15 * 60;
        let minutes = windowStart + int(0, 5) * SLOT;
        while (usedSlots.has(minutes) && minutes < windowStart + 8 * SLOT) minutes += SLOT;
        if (usedSlots.has(minutes)) continue;
        usedSlots.add(minutes);

        const start = istInstant(dateStr, minutes);
        if (start.getTime() > Date.now() + 3 * 24 * 3600_000) continue;
        const patient = pick(hospitalPatients);
        const isPast = start.getTime() < Date.now();
        const roll = rnd();
        const status = isPast
          ? roll < 0.86
            ? "COMPLETED"
            : roll < 0.94
              ? "CANCELLED"
              : "NO_SHOW"
          : roll < 0.62
            ? "CONFIRMED"
            : "PENDING";
        const type = rnd() < 0.08 ? "EMERGENCY" : rnd() < 0.2 ? "FOLLOW_UP" : "CONSULTATION";

        const appointment = await prisma.appointment.create({
          data: {
            hospitalId: hospital.id,
            doctorId: doctor.id,
            patientId: patient.id,
            departmentId: doctor.departmentId,
            startTime: start,
            endTime: new Date(start.getTime() + SLOT * 60_000),
            status,
            type,
            reason: pick(complaints),
            feePaise: doctor.consultationFeePaise,
          },
        });
        appointmentCount += 1;

        if (status !== "COMPLETED") continue;

        const [diagnosis, icd10, treatmentPlan] = pick(diagnoses);
        const heightCm = int(150, 185);
        const weightKg = int(48, 96);
        const record = await prisma.medicalRecord.create({
          data: {
            hospitalId: hospital.id,
            appointmentId: appointment.id,
            patientId: patient.id,
            doctorId: doctor.id,
            chiefComplaint: pick(complaints),
            symptoms: pick(["Fever, fatigue", "Cough, congestion", "Pain, stiffness", "Nausea, dizziness"]),
            diagnosis,
            icd10,
            treatmentPlan,
            notes: "Patient counselled on medication adherence and red-flag symptoms.",
            vitals: JSON.stringify({
              bp: `${int(105, 145)}/${int(68, 95)}`,
              pulse: int(62, 96),
              temperatureC: Number((36.4 + rnd() * 1.8).toFixed(1)),
              spo2: int(95, 100),
              heightCm,
              weightKg,
            }),
            bmi: Number((weightKg / (heightCm / 100) ** 2).toFixed(1)),
            allergies: patient.allergies,
            followUpDate: rnd() < 0.4 ? new Date(start.getTime() + int(7, 21) * 86400_000) : null,
            createdAt: new Date(start.getTime() + 25 * 60_000),
          },
        });
        recordCount += 1;

        if (rnd() < 0.72) {
          const medicineChoices = medicines[hospital.id];
          const itemCount = int(1, 3);
          const chosen = new Set();
          const items = [];
          for (let i = 0; i < itemCount; i += 1) {
            const medicine = pick(medicineChoices);
            if (chosen.has(medicine.id)) continue;
            chosen.add(medicine.id);
            items.push({
              medicineId: medicine.id,
              medicineName: medicine.name,
              form: medicine.form,
              dosage: medicine.strength ?? "1 tablet",
              frequency: pick(["OD", "BD", "TDS", "SOS"]),
              durationDays: pick([3, 5, 7, 10]),
              quantity: int(1, 3),
              instructions: pick(["After food", "Before food", "At bedtime", "With plenty of water"]),
            });
          }
          const dispensed = rnd() < 0.6;
          const prescription = await prisma.prescription.create({
            data: {
              hospitalId: hospital.id,
              medicalRecordId: record.id,
              patientId: patient.id,
              doctorId: doctor.id,
              status: dispensed ? "DISPENSED" : "ISSUED",
              createdAt: new Date(start.getTime() + 35 * 60_000),
              items: { create: items },
            },
          });
          prescriptionCount += 1;

          // Dispensed prescriptions consume stock FIFO, exactly like the live flow.
          if (dispensed) {
            for (const item of items) {
              let remaining = item.quantity;
              const batches = await prisma.medicineBatch.findMany({
                where: {
                  medicineId: item.medicineId,
                  quarantined: false,
                  expiryDate: { gt: new Date() },
                },
                orderBy: { expiryDate: "asc" },
              });
              for (const batch of batches) {
                if (remaining <= 0) break;
                const take = Math.min(batch.quantity, remaining);
                await prisma.medicineBatch.update({
                  where: { id: batch.id },
                  data: { quantity: batch.quantity - take },
                });
                remaining -= take;
              }
            }
          }
        }

        if (rnd() < 0.45) {
          const test = pick(labTests[hospital.id]);
          const value = Number(
            ((test.refLow ?? 1) + rnd() * ((test.refHigh ?? 5) - (test.refLow ?? 1)) * 1.35).toFixed(1),
          );
          const flag =
            test.refLow != null && value < test.refLow
              ? "LOW"
              : test.refHigh != null && value > test.refHigh
                ? "HIGH"
                : "NORMAL";
          const approved = rnd() < 0.7;
          await prisma.labOrder.create({
            data: {
              hospitalId: hospital.id,
              medicalRecordId: record.id,
              patientId: patient.id,
              doctorId: doctor.id,
              testId: test.id,
              status: approved ? "APPROVED" : pick(["ORDERED", "SAMPLE_COLLECTED", "RESULT_UPLOADED"]),
              sampleType: pick(["Blood", "Serum", "Urine"]),
              resultValue: approved ? value : rnd() < 0.5 ? value : null,
              resultUnit: test.unit,
              flag,
              resultNotes: approved ? "Verified against analyser calibration." : null,
              createdAt: new Date(start.getTime() + 40 * 60_000),
            },
          });
          labOrderCount += 1;
        }

        // Invoice with consultation + the visit's lab/pharmacy charges.
        const invoiceItems = [
          {
            description: `Consultation — Dr. ${doctor.user.fullName} (${hospital.name})`,
            category: "CONSULTATION",
            quantity: 1,
            unitPricePaise: doctor.consultationFeePaise,
            amountPaise: doctor.consultationFeePaise,
            referenceId: appointment.id,
          },
        ];
        const labForVisit = await prisma.labOrder.findMany({ where: { medicalRecordId: record.id } });
        for (const order of labForVisit) {
          const test = labTests[hospital.id].find((t) => t.id === order.testId);
          if (!test) continue;
          invoiceItems.push({
            description: `Lab — ${test.name}`,
            category: "LAB",
            quantity: 1,
            unitPricePaise: test.pricePaise,
            amountPaise: test.pricePaise,
            referenceId: order.id,
          });
        }
        const prescriptionForVisit = await prisma.prescription.findFirst({
          where: { medicalRecordId: record.id },
          include: { items: true },
        });
        if (prescriptionForVisit?.status === "DISPENSED") {
          for (const item of prescriptionForVisit.items) {
            const medicine = medicines[hospital.id].find((m) => m.id === item.medicineId);
            if (!medicine) continue;
            invoiceItems.push({
              description: `Pharmacy — ${item.medicineName}`,
              category: "PHARMACY",
              quantity: item.quantity,
              unitPricePaise: medicine.mrpPaise,
              amountPaise: item.quantity * medicine.mrpPaise,
              referenceId: item.id,
            });
          }
        }
        const subtotal = invoiceItems.reduce((sum, item) => sum + item.amountPaise, 0);
        const paymentRoll = rnd();
        const paid = paymentRoll < 0.6 ? subtotal : paymentRoll < 0.8 ? Math.round(subtotal * 0.5) : 0;
        const invoice = await prisma.invoice.create({
          data: {
            hospitalId: hospital.id,
            patientId: patient.id,
            appointmentId: appointment.id,
            number: `INV-${dateStr.replaceAll("-", "")}-${String(invoiceCount + 1001)}`,
            status: paid >= subtotal ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "ISSUED",
            subtotalPaise: subtotal,
            totalPaise: subtotal,
            paidPaise: paid,
            createdAt: new Date(start.getTime() + 50 * 60_000),
            items: { create: invoiceItems },
          },
        });
        invoiceCount += 1;
        if (paid > 0) {
          await prisma.payment.create({
            data: {
              invoiceId: invoice.id,
              amountPaise: paid,
              method: pick(["CARD", "UPI", "CASH"]),
              reference: `pay_${Math.random().toString(36).slice(2, 10)}`,
              createdAt: new Date(start.getTime() + 70 * 60_000),
            },
          });
        }
      }
    }
  }

  // ------------------------------------------------------------- audit trail
  const recentRecords = await prisma.medicalRecord.findMany({
    orderBy: { createdAt: "desc" },
    take: 6,
    include: { doctor: true },
  });
  const recentInvoices = await prisma.invoice.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const receptionist = staff["reception@sunrise.test"];
  const auditEntries = [
    ...recentRecords.map((record) => ({
      hospitalId: record.hospitalId,
      userId: record.doctor.userId,
      action: "emr.create",
      entityType: "MedicalRecord",
      entityId: record.id,
      createdAt: new Date(record.createdAt.getTime() + 5 * 60_000),
    })),
    ...recentInvoices.map((invoice) => ({
      hospitalId: invoice.hospitalId,
      userId: staff["admin@sunrise.test"].id,
      action: "invoice.pay",
      entityType: "Invoice",
      entityId: invoice.id,
      createdAt: new Date(invoice.createdAt.getTime() + 12 * 60_000),
    })),
    {
      hospitalId: sunrise.id,
      userId: receptionist.id,
      action: "auth.login",
      entityType: "User",
      entityId: receptionist.id,
      createdAt: new Date(Date.now() - 3 * 3600_000),
    },
    {
      hospitalId: sunrise.id,
      userId: staff["lab@sunrise.test"].id,
      action: "lab.approve",
      entityType: "LabOrder",
      entityId: "sample",
      createdAt: new Date(Date.now() - 2 * 3600_000),
    },
    {
      hospitalId: sunrise.id,
      userId: staff["pharmacy@sunrise.test"].id,
      action: "prescription.dispense",
      entityType: "Prescription",
      entityId: "sample",
      createdAt: new Date(Date.now() - 90 * 60_000),
    },
  ];
  await prisma.auditLog.createMany({ data: auditEntries });

  // ------------------------------------------------------------ notifications
  const adminSun = staff["admin@sunrise.test"];
  const priya = doctors.find((d) => d.user.email === "priya.nair@sunrise.test");
  const samplePatient = patients[0];
  const notifications = [
    [adminSun, "Low stock alert", "ORS is below the reorder level — 6 units left.", "Medicine"],
    [adminSun, "Pharmacy expiry report", "2 batches expire within 30 days. Quarantine review required.", "MedicineBatch"],
    [priya.user, "Lab reports awaiting review", "3 reports are approved and ready to view.", "LabOrder"],
    [samplePatient.user, "Appointment reminder", "You have an appointment tomorrow at 10:30 AM.", "Appointment"],
  ];
  for (const [user, title, body, entityType] of notifications) {
    await prisma.notification.create({
      data: {
        hospitalId: user.hospitalId,
        userId: user.id,
        title,
        body,
        entityType,
        channel: "IN_APP",
      },
    });
  }
  await prisma.notification.create({
    data: {
      hospitalId: samplePatient.hospitalId,
      userId: samplePatient.userId,
      title: "Invoice generated",
      body: "Your visit invoice is ready. You can pay online from the patient portal.",
      entityType: "Invoice",
      channel: "EMAIL",
    },
  });

  console.log("Seed complete", {
    hospitals: 2,
    users: await prisma.user.count(),
    patients: patients.length,
    doctors: doctors.length,
    appointments: appointmentCount,
    medicalRecords: recordCount,
    prescriptions: prescriptionCount,
    labOrders: labOrderCount,
    invoices: invoiceCount,
  });
  console.log(`Demo password for every account: ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
