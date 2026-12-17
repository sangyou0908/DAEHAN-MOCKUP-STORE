"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cta, field } from "@/components/ui";
import { createShop } from "./actions";

export function NewShop() {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    const r = await createShop(label);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    router.push(`/admin/shops/${r.id}`);
  }
  return (
    <form onSubmit={submit} className="flex max-w-[520px] items-end gap-2">
      <label className="flex-1">새 매장 이름<input className={field} value={label} maxLength={60} placeholder="예: 매장 001 (붉은 벽돌 한식당)" onChange={(e) => setLabel(e.target.value)} /></label>
      <Cta disabled={busy || !label.trim()}>매장 추가</Cta>
      {err && <small role="alert" className="text-accent">{err}</small>}
    </form>
  );
}
