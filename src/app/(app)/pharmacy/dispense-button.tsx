"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function DispenseButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function dispense() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/prescriptions/${id}/dispense`, { method: "POST" });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ textAlign: "right" }}>
      <button className="btn small navy" disabled={busy} onClick={dispense}>
        {busy ? "Dispensing…" : "Dispense"}
      </button>
      {error ? (
        <div className="small" style={{ color: "var(--red)", maxWidth: 220, marginTop: 4 }}>
          {error}
        </div>
      ) : null}
    </span>
  );
}
