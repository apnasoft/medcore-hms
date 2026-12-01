"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, money } from "@/lib/client";

type Medicine = {
  id: string;
  name: string;
  form: string;
  strength: string | null;
  pricePaise: number;
  inStock: number;
};
type LabTest = { id: string; name: string; pricePaise: number; unit: string | null };

type Item = {
  medicineId: string;
  dosage: string;
  frequency: string;
  durationDays: number;
  quantity: number;
  instructions: string;
};

const blankItem = (medicineId: string): Item => ({
  medicineId,
  dosage: "1 tablet",
  frequency: "BD",
  durationDays: 5,
  quantity: 10,
  instructions: "After food",
});

export function EncounterForm({
  appointmentId,
  patientName,
  medicines,
  labTests,
}: {
  appointmentId: string;
  patientName: string;
  medicines: Medicine[];
  labTests: LabTest[];
}) {
  const router = useRouter();
  const [vitals, setVitals] = useState({
    bp: "",
    pulse: "",
    temperatureC: "",
    spo2: "",
    heightCm: "",
    weightKg: "",
  });
  const [form, setForm] = useState({
    chiefComplaint: "",
    symptoms: "",
    diagnosis: "",
    icd10: "",
    treatmentPlan: "",
    notes: "",
    followUpDate: "",
  });
  const [items, setItems] = useState<Item[]>(medicines.length ? [blankItem(medicines[0].id)] : []);
  const [tests, setTests] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bmi =
    Number(vitals.heightCm) > 0 && Number(vitals.weightKg) > 0
      ? (Number(vitals.weightKg) / (Number(vitals.heightCm) / 100) ** 2).toFixed(1)
      : null;

  function setField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateItem(index: number, patch: Partial<Item>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const prescription = items
        .filter((item) => item.medicineId)
        .map((item) => {
          const medicine = medicines.find((m) => m.id === item.medicineId)!;
          return {
            medicineId: medicine.id,
            medicineName: medicine.name,
            form: medicine.form,
            dosage: item.dosage,
            frequency: item.frequency,
            durationDays: Number(item.durationDays),
            quantity: Number(item.quantity),
            instructions: item.instructions || undefined,
          };
        });

      const payload = {
        appointmentId,
        chiefComplaint: form.chiefComplaint,
        symptoms: form.symptoms || undefined,
        diagnosis: form.diagnosis,
        icd10: form.icd10 || undefined,
        treatmentPlan: form.treatmentPlan || undefined,
        notes: form.notes || undefined,
        followUpDate: form.followUpDate || undefined,
        vitals: Object.fromEntries(
          Object.entries(vitals).filter(([, value]) => value !== "").map(([key, value]) => [key, Number(value) || value]),
        ),
        prescription: prescription.length ? prescription : undefined,
        labTestIds: tests.length ? tests : undefined,
      };

      await api("/api/medical-records", { method: "POST", body: JSON.stringify(payload) });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <div className="card">
        <div className="spread">
          <h3>Vitals — {patientName}</h3>
          {bmi ? <span className="badge blue">BMI {bmi}</span> : null}
        </div>
        {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}
        <div className="grid-3" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Blood pressure</label>
            <input
              placeholder="120/80"
              value={vitals.bp}
              onChange={(e) => setVitals({ ...vitals, bp: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Pulse (bpm)</label>
            <input
              type="number"
              value={vitals.pulse}
              onChange={(e) => setVitals({ ...vitals, pulse: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Temperature (°C)</label>
            <input
              type="number"
              step="0.1"
              value={vitals.temperatureC}
              onChange={(e) => setVitals({ ...vitals, temperatureC: e.target.value })}
            />
          </div>
          <div className="field">
            <label>SpO₂ (%)</label>
            <input
              type="number"
              value={vitals.spo2}
              onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Height (cm)</label>
            <input
              type="number"
              value={vitals.heightCm}
              onChange={(e) => setVitals({ ...vitals, heightCm: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Weight (kg)</label>
            <input
              type="number"
              value={vitals.weightKg}
              onChange={(e) => setVitals({ ...vitals, weightKg: e.target.value })}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Clinical note</h3>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Chief complaint *</label>
            <input
              required
              value={form.chiefComplaint}
              onChange={(e) => setField("chiefComplaint", e.target.value)}
              placeholder="Fever and sore throat for 3 days"
            />
          </div>
          <div className="field">
            <label>Symptoms</label>
            <input
              value={form.symptoms}
              onChange={(e) => setField("symptoms", e.target.value)}
              placeholder="Fever, fatigue"
            />
          </div>
          <div className="field">
            <label>Diagnosis *</label>
            <input
              required
              value={form.diagnosis}
              onChange={(e) => setField("diagnosis", e.target.value)}
              placeholder="Acute viral pharyngitis"
            />
          </div>
          <div className="field">
            <label>ICD-10 code</label>
            <input value={form.icd10} onChange={(e) => setField("icd10", e.target.value)} placeholder="J02.9" />
          </div>
        </div>
        <div className="field">
          <label>Treatment plan</label>
          <textarea
            value={form.treatmentPlan}
            onChange={(e) => setField("treatmentPlan", e.target.value)}
            placeholder="Medication, lifestyle advice, review interval"
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label>Clinical notes</label>
            <textarea value={form.notes} onChange={(e) => setField("notes", e.target.value)} />
          </div>
          <div className="field">
            <label>Follow-up date</label>
            <input
              type="date"
              value={form.followUpDate}
              onChange={(e) => setField("followUpDate", e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="spread">
          <h3>Prescription</h3>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setItems([...items, blankItem(medicines[0]?.id ?? "")])}
            disabled={!medicines.length}
          >
            + Add medicine
          </button>
        </div>
        {items.length === 0 ? (
          <p className="small muted" style={{ marginTop: 8 }}>
            No medicines stocked yet.
          </p>
        ) : null}
        {items.map((item, index) => {
          const medicine = medicines.find((m) => m.id === item.medicineId);
          return (
            <div key={index} className="timeline-item" style={{ marginTop: 10 }}>
              <div className="grid-2">
                <div className="field">
                  <label>Medicine</label>
                  <select
                    value={item.medicineId}
                    onChange={(e) => updateItem(index, { medicineId: e.target.value })}
                  >
                    {medicines.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name} {option.strength ?? ""} ({option.inStock} in stock)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Dosage</label>
                  <input value={item.dosage} onChange={(e) => updateItem(index, { dosage: e.target.value })} />
                </div>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label>Frequency</label>
                  <select
                    value={item.frequency}
                    onChange={(e) => updateItem(index, { frequency: e.target.value })}
                  >
                    {["OD", "BD", "TDS", "QID", "SOS"].map((frequency) => (
                      <option key={frequency}>{frequency}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Duration (days)</label>
                  <input
                    type="number"
                    min={1}
                    value={item.durationDays}
                    onChange={(e) => updateItem(index, { durationDays: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label>Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => updateItem(index, { quantity: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="spread">
                <span className="small muted">
                  {medicine ? `${money(medicine.pricePaise)} per unit` : ""}
                </span>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Lab investigations</h3>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          {labTests.map((test) => (
            <label
              key={test.id}
              className={`badge ${tests.includes(test.id) ? "blue" : "gray"}`}
              style={{ cursor: "pointer", textTransform: "none", fontWeight: 600 }}
            >
              <input
                type="checkbox"
                style={{ width: "auto", marginRight: 6 }}
                checked={tests.includes(test.id)}
                onChange={(e) =>
                  setTests((prev) =>
                    e.target.checked ? [...prev, test.id] : prev.filter((id) => id !== test.id),
                  )
                }
              />
              {test.name} · {money(test.pricePaise)}
            </label>
          ))}
        </div>
      </div>

      <div className="row">
        <button className="btn navy" disabled={busy}>
          {busy ? "Saving encounter…" : "Complete encounter & raise invoice"}
        </button>
        <span className="small muted">
          Completing the visit locks the record, generates the invoice and queues lab orders.
        </span>
      </div>
    </form>
  );
}
