"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PHOTO_TAGS, TAG_LABEL, checkImage, type TagKey } from "@/lib/domain/admin";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Cta, field } from "@/components/ui";
import { registerPhoto } from "../../actions";

/** 캔버스로 다시 그려 JPEG로 저장하면 EXIF·GPS 등 위치 메타데이터가 남지 않는다. */
async function stripMetadata(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const c = document.createElement("canvas");
  c.width = bmp.width; c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("변환 실패"))), "image/jpeg", 0.92));
}

export function UploadForm({ shopId }: { shopId: string }) {
  const router = useRouter();
  const [orig, setOrig] = useState<File | null>(null);
  const [red, setRed] = useState<File | null>(null);
  const [tags, setTags] = useState<Partial<Record<TagKey, string>>>({});
  const [desc, setDesc] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !orig || !red) return;
    const bad = checkImage(orig) ?? checkImage(red);
    if (bad) return setErr(bad);
    setBusy(true); setErr(null);
    const sb = supabaseBrowser();
    const id = crypto.randomUUID();
    const oPath = `shops/${shopId}/${id}-orig.${orig.type === "image/png" ? "png" : orig.type === "image/webp" ? "webp" : "jpg"}`;
    const rPath = `shops/${shopId}/${id}-redacted.jpg`;
    const uploaded: string[] = [];
    try {
      const clean = await stripMetadata(red);
      const u1 = await sb.storage.from("operator-assets").upload(oPath, orig, { contentType: orig.type });
      if (u1.error) throw new Error("원본을 올리지 못했어요.");
      uploaded.push(oPath);
      const u2 = await sb.storage.from("operator-assets").upload(rPath, clean, { contentType: "image/jpeg" });
      if (u2.error) throw new Error("비식별 사본을 올리지 못했어요.");
      uploaded.push(rPath);
      const r = await registerPhoto({ shopId, originalPath: oPath, redactedPath: rPath, tags, description: desc });
      if (!r.ok) throw new Error(r.error);
      setOrig(null); setRed(null); setTags({}); setDesc("");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch (ex) {
      if (uploaded.length) await sb.storage.from("operator-assets").remove(uploaded); // 고아 파일을 남기지 않는다
      setErr(ex instanceof Error ? ex.message : "등록하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-[18px] border border-line bg-surface p-5">
      <h2 className="text-[17px] font-semibold">사진 등록</h2>
      <p className="mb-3 text-muted">얼굴·차량 번호·전화번호·기존 상호와 로고를 가린 사본을 함께 올려 주세요. 사본은 올릴 때 위치 정보가 제거돼요.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>원본 (내부 보관)<input className={field} type="file" accept="image/jpeg,image/png,image/webp" required onChange={(e) => setOrig(e.target.files?.[0] ?? null)} /></label>
        <label>비식별 사본<input className={field} type="file" accept="image/jpeg,image/png,image/webp" required onChange={(e) => setRed(e.target.files?.[0] ?? null)} /></label>
        {(Object.keys(PHOTO_TAGS) as TagKey[]).map((k) => (
          <label key={k}>{TAG_LABEL[k]}
            <select className={field} value={tags[k] ?? ""} onChange={(e) => setTags((t) => ({ ...t, [k]: e.target.value || undefined }))}>
              <option value="">선택 안 함</option>{PHOTO_TAGS[k].map((x) => <option key={x}>{x}</option>)}
            </select></label>
        ))}
      </div>
      <label className="mt-3 block">설명<textarea className={`${field} h-16 py-2`} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
      {err && <p role="alert" className="mt-3 text-accent">{err}</p>}
      <Cta className="mt-4" disabled={busy || !orig || !red}>{busy ? "올리는 중…" : "등록하기"}</Cta>
    </form>
  );
}
