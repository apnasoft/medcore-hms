"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

const empty = {
  fullName: "",
  email: "",
  phone: "",
  dob: "",
  gender: "Male",
  bloodGroup: "O+",
  address: "",
  allergies: "",
  emergencyContact: "",
};

export function AddPatient() {
  const router = useRouter();
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  function set(key: keyof typeof empty, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const data = await api<{ mrn: string }>("/api/patients", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setCreated(`Registered ${form.fullName} (${data.mrn}). Default password: Password123!`);
      setForm(empty);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Register a patient</h3>
      <p className="small muted" style={{ marginTop: 4 }}>
        Creates the portal login and the clinical chart in one step.
      </p>
      {error ? <div className="error" style={{ marginTop: 10 }}>{error}</div> : null}
      {created ? <div className="notice" style={{ marginTop: 10 }}>{created}</div> : null}

      <div className="field" style={{ marginTop: 12 }}>
        <label>Full name</label>
        <input value={form.fullName} onChange={(e) => set("fullName", e.target.value)} required />
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Email</label>
          <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required />
        </div>
        <div className="field">
          <label>Phone</label>
          <input value={form.phone} onChange={(e) => set("phone", e.target.value)} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Date of birth</label>
          <input type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} required />
        </div>
        <div className="field">
          <label>Gender</label>
          <select value={form.gender} onChange={(e) => set("gender", e.target.value)}>
            <option>Male</option>
            <option>Female</option>
            <option>Other</option>
          </select>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Blood group</label>
          <select value={form.bloodGroup} onChange={(e) => set("bloodGroup", e.target.value)}>
            {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Allergies</label>
          <input value={form.allergies} onChange={(e) => set("allergies", e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Address</label>
        <input value={form.address} onChange={(e) => set("address", e.target.value)} />
      </div>
      <div className="field">
        <label>Emergency contact</label>
        <input value={form.emergencyContact} onChange={(e) => set("emergencyContact", e.target.value)} />
      </div>
      <button className="btn" style={{ width: "100%" }} disabled={busy}>
        {busy ? "Saving…" : "Create patient"}
      </button>
    </form>
  );
}
