"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { homeFor } from "@/lib/rbac";

const DEMOS = [
  { label: "Hospital Admin", email: "admin@sunrise.test" },
  { label: "Doctor", email: "priya.nair@sunrise.test" },
  { label: "Receptionist", email: "reception@sunrise.test" },
  { label: "Lab Technician", email: "lab@sunrise.test" },
  { label: "Pharmacist", email: "pharmacy@sunrise.test" },
  { label: "Accountant", email: "accounts@sunrise.test" },
  { label: "Patient", email: "patient1@medcore.test" },
  { label: "Super Admin", email: "root@medcore.test" },
];

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@sunrise.test");
  const [password, setPassword] = useState("Password123!");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ user: { role: string } }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push(homeFor(data.user.role));
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {error ? <div className="error">{error}</div> : null}
      <div className="field">
        <label htmlFor="email">Work email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>
      <button className="btn" style={{ width: "100%" }} disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>

      <div className="divider" />
      <p className="small muted" style={{ marginBottom: 8 }}>
        Demo accounts — password <span className="mono">Password123!</span>
      </p>
      <div className="row" style={{ gap: 6 }}>
        {DEMOS.map((demo) => (
          <button
            key={demo.email}
            type="button"
            className="btn ghost small"
            onClick={() => {
              setEmail(demo.email);
              setPassword("Password123!");
            }}
          >
            {demo.label}
          </button>
        ))}
      </div>
    </form>
  );
}
