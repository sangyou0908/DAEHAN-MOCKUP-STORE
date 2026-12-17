"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Cta, Line, field } from "@/components/ui";
import type { LogoSlot } from "@/lib/domain/editor-types";
import { defaultLogo, extKind, planLogoDelete, validateLogoFile, type DeleteChoice } from "@/lib/domain/logos";
import type { CutState, EditorState, Result } from "@/lib/editor/store";
import { supabaseBrowser } from "@/lib/supabase/client";
import { deleteLogo, registerLogoFromUpload } from "../editor-actions";

type Logo = EditorState["logos"][number];

const BUCKET = "user-assets";
const cutName = (cuts: CutState[], c: CutState) => `${cuts.indexOf(c) + 1} · ${c.target}`;

interface Props {
  jobId: string;
  userId: string;
  logos: Logo[];
  cuts: CutState[];
  /** 현재 사진의 로고 상태. */
  slot: LogoSlot;
  onSelect(logoId: string | null): void;
  /** 썸네일을 불러오면 원본 가로세로비를, 실패하면 null을 알린다. */
  onAspect(logoId: string, aspect: number | null): void;
  reload(): Promise<Result<EditorState>>;
}

export function LogoPanel({ jobId, userId, logos, cuts, slot, onSelect, onAspect, reload }: Props) {
  const inputId = useId();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<Logo | null>(null);
  const first = defaultLogo(logos);
  const applied = slot.kind === "applied" ? slot.logoId : null;

  // F34: 목록 순서대로 하나씩 등록해야 기본 로고가 고른 순서를 따른다. 한 파일이 실패해도 나머지는 계속한다.
  async function upload(files: File[]) {
    const failed: string[] = [];
    let registered = 0;
    setErrors([]);
    setProgress({ done: 0, total: files.length });
    const storage = supabaseBrowser().storage.from(BUCKET);
    for (const [i, f] of files.entries()) {
      const bad = validateLogoFile(f);
      if (bad) failed.push(bad);
      else {
        try {
          const path = `${userId}/${jobId}/${crypto.randomUUID()}.${extKind(f.name)}`;
          const up = await storage.upload(path, f, { contentType: f.type, upsert: false });
          const r = up.error
            ? { ok: false as const, error: "파일을 올리지 못했어요. 다시 시도해 주세요." }
            : await registerLogoFromUpload({ jobId, path, name: f.name });
          if (r.ok) registered++;
          else failed.push(`${f.name}: ${r.error}`);
        } catch {
          failed.push(`${f.name}: 연결이 끊겨 올리지 못했어요. 다시 시도해 주세요.`);
        }
      }
      setProgress({ done: i + 1, total: files.length });
    }
    // 새 로고의 서명 URL과 기본 로고가 자동 적용된 사진을 함께 받아 온다.
    if (registered) {
      const s = await reload();
      if (!s.ok) failed.push(s.error);
    }
    setProgress(null);
    setErrors(failed);
  }

  return (
    <section aria-labelledby={`${inputId}-h`} className="grid gap-3">
      <div>
        <h3 id={`${inputId}-h`} className="text-[17px] font-semibold">작업 로고</h3>
        <small className="text-muted">투명 PNG · SVG / 파일당 10MB 이하 / 여러 개를 한 번에 골라도 돼요</small>
      </div>
      <label htmlFor={inputId} className="sr-only">로고 파일 선택</label>
      <input id={inputId} type="file" multiple accept=".png,.svg,image/png,image/svg+xml" disabled={progress !== null}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void upload(files);
        }}
        className={`${field} py-2 file:mr-3 file:rounded-lg file:border file:border-line file:bg-soft file:px-3 file:py-1 file:font-semibold`} />
      {progress && <p role="status" className="text-sm text-muted">올리는 중… {progress.done} / {progress.total}</p>}
      {errors.length > 0 && (
        <ul role="alert" className="grid gap-1 text-sm text-accent">
          {errors.map((m, i) => <li key={i}>{m}</li>)}
        </ul>
      )}

      {logos.length > 0 ? (
        <ul className="grid gap-2" aria-label="등록한 로고">
          {logos.map((l) => {
            const on = applied === l.id;
            return (
              <li key={l.id} className={`flex items-center gap-2 rounded-xl border p-2 ${on ? "border-accent bg-soft" : "border-line"}`}>
                <button type="button" aria-pressed={on} onClick={() => onSelect(l.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left">
                  <Thumb logo={l} onAspect={onAspect} />
                  <span className="min-w-0">
                    <b className="block truncate font-semibold">{l.name}</b>
                    <small className="text-muted">
                      {[l.id === first?.id && "기본", on && "이 사진에 적용 중"].filter(Boolean).join(" · ") || "눌러서 이 사진에 적용"}
                    </small>
                  </span>
                </button>
                <button type="button" onClick={() => setDeleting(l)} aria-label={`${l.name} 삭제`}
                  className="min-h-11 rounded-lg px-3 text-sm text-muted hover:bg-soft">삭제</button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">첫 로고를 올리면 면을 정한 사진에 바로 합성돼요.</p>
      )}

      <div>
        <Line type="button" aria-pressed={slot.kind === "cleared"} onClick={() => onSelect(null)}
          className={slot.kind === "cleared" ? "border-accent text-accent" : ""}>
          {slot.kind === "cleared" ? "로고 없음 (해제됨)" : "로고 없음"}
        </Line>
        <p className="mt-1 text-sm text-muted">
          로고를 해제한 사진은 새 로고를 올려도 비워 둬요. 다운로드 전에 로고 없는 사진을 한 번 더 알려 드려요.
        </p>
      </div>

      {deleting && (
        <DeleteDialog logo={deleting} logos={logos} cuts={cuts} reload={reload} onClose={() => setDeleting(null)} />
      )}
    </section>
  );
}

function Thumb({ logo, onAspect }: { logo: Logo; onAspect(id: string, aspect: number | null): void }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-[conic-gradient(#e6e6e6_25%,#fff_0_50%,#e6e6e6_0_75%,#fff_0)] bg-[length:12px_12px]">
      {logo.url && (
        // eslint-disable-next-line @next/next/no-img-element -- 비공개 버킷의 서명 URL이라 next/image를 쓰지 않는다
        <img src={logo.url} alt="" className="max-h-full max-w-full object-contain"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            onAspect(logo.id, w > 0 && h > 0 ? w / h : null);
          }}
          onError={() => onAspect(logo.id, null)} />
      )}
    </span>
  );
}

/** F22: 연결된 사진 수와 이름을 보여 주고, 대체·연결 해제·취소 중에서 고르게 한다. */
function DeleteDialog({ logo, logos, cuts, reload, onClose }: {
  logo: Logo; logos: Logo[]; cuts: CutState[]; reload(): Promise<Result<EditorState>>; onClose(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const others = logos.filter((l) => l.id !== logo.id);
  const plan = planLogoDelete(cuts, logos, logo.id, { kind: "unlink" });
  const linked = plan.ok ? plan.linked : [];
  const [mode, setMode] = useState<DeleteChoice["kind"]>(others.length ? "replace" : "unlink");
  const [replacement, setReplacement] = useState(others[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const choice: DeleteChoice = linked.length && mode === "replace" ? { kind: "replace", logoId: replacement } : { kind: "unlink" };
    const check = planLogoDelete(cuts, logos, logo.id, choice);
    if (!check.ok) return setError(check.error);
    setBusy(true);
    setError(null);
    try {
      const r = await deleteLogo(logo.id, choice);
      if (!r.ok) return setError(r.error);
      const s = await reload();
      if (!s.ok) return setError(s.error);
      ref.current?.close();
    } catch {
      setError("연결이 끊겨 삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="delete-logo-h"
      className="m-auto w-[min(440px,calc(100%-32px))] rounded-[18px] bg-surface p-6 text-ink backdrop:bg-black/40">
      <form onSubmit={submit} className="grid gap-4">
        <h2 id="delete-logo-h" className="text-[20px] font-semibold">‘{logo.name}’ 로고를 삭제할까요?</h2>
        {linked.length === 0 ? (
          <p className="text-muted">이 로고를 쓰는 사진은 없어요. 삭제하면 되돌릴 수 없어요.</p>
        ) : (
          <>
            <div>
              <p>이 로고를 쓰는 사진 {linked.length}장</p>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {linked.map((c) => <li key={c.id}>{cutName(cuts, c)}</li>)}
              </ul>
            </div>
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-semibold">이 사진들은 어떻게 할까요?</legend>
              <label className={`flex items-start gap-2 ${others.length ? "" : "opacity-40"}`}>
                <input type="radio" name="mode" className="mt-1.5 accent-[var(--accent)]" disabled={!others.length}
                  checked={mode === "replace"} onChange={() => setMode("replace")} />
                <span className="flex-1">
                  다른 로고로 대체
                  {others.length ? (
                    <select aria-label="대체할 로고" className={field} value={replacement} disabled={mode !== "replace"}
                      onChange={(e) => setReplacement(e.target.value)}>
                      {others.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  ) : (
                    <small className="block text-muted">대체할 다른 로고가 없어요.</small>
                  )}
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="mode" className="mt-1.5 accent-[var(--accent)]"
                  checked={mode === "unlink"} onChange={() => setMode("unlink")} />
                <span>
                  연결 해제 후 삭제
                  <small className="block text-muted">사진은 로고 없이 비워 두고, 다운로드 전에 다시 알려 드려요.</small>
                </span>
              </label>
            </fieldset>
          </>
        )}
        {error && <p role="alert" className="text-accent">{error}</p>}
        <div className="flex justify-end gap-2">
          <Line type="button" onClick={() => ref.current?.close()}>취소</Line>
          <Cta type="submit" disabled={busy}>{busy ? "삭제 중…" : "삭제"}</Cta>
        </div>
      </form>
    </dialog>
  );
}
