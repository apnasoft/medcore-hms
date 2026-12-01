"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function AppointmentActions({
  id,
  status,
  isDoctor,
}: {
  id: string;
  status: string;
  isDoctor: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options: Array<{ label: string; value: string }> = [];
  if (status === "PENDING") options.push({ label: "Confirm", value: "CONFIRMED" });
  if (status === "CONFIRMED") options.push({ label: "Complete", value: "COMPLETED" });
  if (status === "IN_PROGRESS") options.push({ label: "Complete", value: "COMPLETED" });
  if (status === "PENDING" || status === "CONFIRMED") options.push({ label: "Cancel", value: "CANCELLED" });

  if (!options.length) return null;

  async function update(value: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/appointments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: value }),
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      {options.map((option) => (
        <button
          key={option.value}
          className={`btn small ${option.value === "CANCELLED" ? "ghost" : "navy"}`}
          disabled={busy}
          onClick={() => update(option.value)}
          title={isDoctor ? "Doctor action" : undefined}
        >
          {option.label}
        </button>
      ))}
      {error ? <span className="small" style={{ color: "var(--red)" }}>{error}</span> : null}
    </span>
  );
}
