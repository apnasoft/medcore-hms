"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function LabActions({
  id,
  status,
  unit,
  canApprove,
}: {
  id: string;
  status: string;
  unit: string | null;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: "collect" | "result" | "approve", extra?: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/lab-orders/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...extra }),
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (status === "ORDERED") {
    return (
      <button className="btn small" disabled={busy} onClick={() => run("collect", { sampleType: "Blood" })}>
        Collect sample
      </button>
    );
  }

  if (status === "SAMPLE_COLLECTED" || status === "RESULT_UPLOADED") {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
        <input
          style={{ width: 90 }}
          placeholder={unit ? `value ${unit}` : "value"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button
          className="btn small"
          disabled={busy || value === ""}
          onClick={() => run("result", { resultValue: Number(value) })}
        >
          Save result
        </button>
        {status === "RESULT_UPLOADED" && canApprove ? (
          <button className="btn small navy" disabled={busy} onClick={() => run("approve")}>
            Approve
          </button>
        ) : null}
        {error ? <span className="small" style={{ color: "var(--red)" }}>{error}</span> : null}
      </span>
    );
  }

  return <span className="small muted">Locked</span>;
}
