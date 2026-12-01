"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, money } from "@/lib/client";

type DoctorOption = { id: string; name: string; department: string; feePaise: number };
type PatientOption = { id: string; name: string; mrn: string };
type Slot = { start: string; end: string; label: string; available: boolean };

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export function BookingPanel({
  doctors,
  patients,
  selfBooking,
}: {
  doctors: DoctorOption[];
  patients: PatientOption[];
  selfBooking: boolean;
}) {
  const router = useRouter();
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? "");
  const [patientId, setPatientId] = useState(patients[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [type, setType] = useState("CONSULTATION");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSlots = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    setSelected(null);
    try {
      const data = await api<{ slots: Slot[] }>(`/api/doctors/${doctorId}/slots?date=${date}`);
      setSlots(data.slots);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [doctorId, date]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const doctor = doctors.find((d) => d.id === doctorId);

  async function submit() {
    if (!selected) {
      setError("Pick a time slot first.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await api("/api/appointments", {
        method: "POST",
        body: JSON.stringify({
          doctorId,
          patientId: selfBooking ? undefined : patientId,
          startTime: selected,
          type,
          reason: reason || undefined,
        }),
      });
      setSuccess("Appointment booked.");
      setReason("");
      await loadSlots();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h3>Book an appointment</h3>
      <p className="small muted" style={{ marginTop: 4 }}>
        Slots are generated from the doctor&apos;s weekly availability and locked on booking.
      </p>

      {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}
      {success ? <div className="notice" style={{ marginTop: 10 }}>{success}</div> : null}

      <div className="field" style={{ marginTop: 12 }}>
        <label>Doctor</label>
        <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
          {doctors.map((option) => (
            <option key={option.id} value={option.id}>
              Dr. {option.name} — {option.department} ({money(option.feePaise)})
            </option>
          ))}
        </select>
      </div>

      {patients.length ? (
        <div className="field">
          <label>Patient</label>
          <select value={patientId} onChange={(event) => setPatientId(event.target.value)}>
            {patients.map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.name} — {patient.mrn}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="grid-2">
        <div className="field">
          <label>Date</label>
          <input type="date" value={date} min={today} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="field">
          <label>Type</label>
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="CONSULTATION">Consultation</option>
            <option value="FOLLOW_UP">Follow-up</option>
            <option value="EMERGENCY">Emergency</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label>Available slots {loading ? "· loading…" : ""}</label>
        <div className="slot-grid">
          {slots.length === 0 && !loading ? (
            <span className="small muted">No slots published for this day.</span>
          ) : null}
          {slots.map((slot) => (
            <button
              key={slot.start}
              type="button"
              className={`slot${selected === slot.start ? " active" : ""}`}
              disabled={!slot.available}
              onClick={() => setSelected(slot.start)}
            >
              {slot.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Reason (optional)</label>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. fever since three days"
        />
      </div>

      <button className="btn" style={{ width: "100%" }} onClick={submit} disabled={busy || !doctor}>
        {busy ? "Booking…" : "Confirm booking"}
      </button>
    </div>
  );
}
