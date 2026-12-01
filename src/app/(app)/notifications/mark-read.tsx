"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function MarkRead({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function markAll() {
    setBusy(true);
    try {
      await api("/api/notifications", { method: "PATCH", body: JSON.stringify({ all: true }) });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn ghost small" onClick={markAll} disabled={disabled || busy}>
      {busy ? "Marking…" : "Mark all read"}
    </button>
  );
}
