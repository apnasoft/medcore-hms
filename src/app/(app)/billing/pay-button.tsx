"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, money } from "@/lib/client";

export function PayButton({ id, duePaise }: { id: string; duePaise: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState("UPI");
  const [amount, setAmount] = useState(String(Math.round(duePaise / 100)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/invoices/${id}/pay`, {
        method: "POST",
        body: JSON.stringify({ amountPaise: Math.round(Number(amount) * 100), method }),
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="btn small" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>
        Collect payment
      </button>
    );
  }

  return (
    <div style={{ marginTop: 8, display: "grid", gap: 6, justifyItems: "end" }}>
      <div className="row" style={{ gap: 6 }}>
        <input
          style={{ width: 92 }}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-label="Amount in rupees"
        />
        <select style={{ width: 108 }} value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="UPI">UPI</option>
          <option value="CARD">Card</option>
          <option value="CASH">Cash</option>
          <option value="INSURANCE">Insurance</option>
        </select>
        <button className="btn small" onClick={pay} disabled={busy}>
          {busy ? "…" : "Pay"}
        </button>
        <button className="btn ghost small" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
      <span className="small muted">{money(Number(amount) * 100)} against {money(duePaise)} due</span>
      {error ? <span className="small" style={{ color: "var(--red)" }}>{error}</span> : null}
    </div>
  );
}
