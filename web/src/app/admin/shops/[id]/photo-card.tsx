"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FLAGS, FLAG_LABEL, PHOTO_TAGS, TAG_LABEL, type Flag, type TagKey } from "@/lib/domain/admin";
import { Line, field } from "@/components/ui";
import { setFlag, updatePhoto } from "../../actions";

export interface Photo {
  id: string; tags: Partial<Record<TagKey, string>>; description: string;
  active: boolean; approved_for_reference: boolean; approved_for_training: boolean; commercial_use_confirmed: boolean;
}

export function PhotoCard({ photo, previewUrl }: { photo: Photo; previewUrl: string | null }) {
  const router = useRouter();
  const [tags, setTags] = useState(photo.tags);
  const [desc, setDesc] = useState(photo.description);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function flag(f: Flag, v: boolean) {
    // 철회는 신규 작업에서 즉시 제외된다. 실수로 누르지 않게 한 번 확인한다(F43).
    if (!v && f !== "active" && !window.confirm(`${FLAG_LABEL[f]}을(를) 철회할까요? 신규 작업에서 바로 제외돼요.`)) return;
    setBusy(true); setErr(null);
    const r = await setFlag(photo.id, f, v);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    router.refresh();
  }
  async function save() {
    setBusy(true); setErr(null);
    const r = await updatePhoto(photo.id, tags, desc);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    router.refresh();
  }

  return (
    <div className="rounded-[14px] border border-line bg-surface p-4">
      <div className="mb-3 grid aspect-[1.5] place-items-center overflow-hidden rounded-xl bg-soft text-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {previewUrl ? <img src={previewUrl} alt="비식별 사본" className="h-full w-full object-cover" /> : "사본 없음"}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(PHOTO_TAGS) as TagKey[]).map((k) => (
          <label key={k} className="text-sm">{TAG_LABEL[k]}
            <select className={`${field} min-h-9 text-sm`} value={tags[k] ?? ""} onChange={(e) => setTags((t) => ({ ...t, [k]: e.target.value || undefined }))}>
              <option value="">-</option>{PHOTO_TAGS[k].map((x) => <option key={x}>{x}</option>)}
            </select></label>
        ))}
      </div>
      <textarea aria-label="설명" className={`${field} mt-2 h-14 py-2 text-sm`} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} />
      <Line className="mt-2 min-h-9 text-sm" disabled={busy} onClick={save}>태그·설명 저장</Line>
      <fieldset className="mt-3 grid gap-1" disabled={busy}>
        {FLAGS.map((f) => (
          <label key={f} className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={photo[f]} onChange={(e) => flag(f, e.target.checked)} />
            {FLAG_LABEL[f]}
          </label>
        ))}
      </fieldset>
      {err && <p role="alert" className="mt-2 text-sm text-accent">{err}</p>}
    </div>
  );
}
