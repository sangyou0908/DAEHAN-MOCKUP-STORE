// 사진 편집 저장 경로(F02·F19·F22·F23·F34–F36·F50). 사용자 권한(RLS) 클라이언트를 받아 동작한다.
// next·server-only·별칭 import가 없어 검증 스크립트(node)가 그대로 불러 쓴다.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fromSlot, parsePlacement, parseQuad, toSlot, type LogoMeta, type LogoSlot, type Placement, type Quad,
} from "../domain/editor-types";
import {
  applyFirstLogoToPending, checkLogoBytes, extKind, isLogoPath, parseDeleteChoice, planLogoDelete, settleSlot,
} from "../domain/logos";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** 낡은 version으로 저장하면 이 오류로 실패한다. 화면은 최신 상태를 다시 읽고 편집을 다시 적용한다. */
export const CONFLICT = "conflict";

export interface CutState {
  id: string;
  jobId: string;
  target: string;
  backgroundPath: string | null;
  plane: Quad | null;
  slot: LogoSlot;
  placement: Placement;
  version: number;
}

export interface LogoState extends LogoMeta {
  storagePath: string;
  tags: string[];
}

export interface EditorState {
  job: { id: string; name: string; status: string; conditions: unknown };
  cuts: CutState[];
  /** position 순. url은 1시간짜리 서명 URL(비공개 버킷). */
  logos: (LogoState & { url: string | null })[];
}

const BUCKET = "user-assets";
const CUT_COLS = "id, job_id, target, background_path, plane, logo_id, logo_cleared, size_pct, x_pct, y_pct, version";
const LOGO_COLS = "id, position, name, storage_path, tags";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isVersion = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;

const fail = (error: string) => ({ ok: false as const, error });
const BAD_REQUEST = fail("요청 형식이 올바르지 않아요.");
const CUT_MISSING = fail("사진을 찾을 수 없어요.");
const JOB_MISSING = fail("작업을 찾을 수 없어요.");
const SAVE_FAILED = fail("저장하지 못했어요. 다시 시도해 주세요.");

interface CutRow {
  id: string; job_id: string; target: string; background_path: string | null; plane: unknown;
  logo_id: string | null; logo_cleared: boolean; size_pct: number; x_pct: number; y_pct: number; version: number;
}
interface LogoRow { id: string; position: number; name: string; storage_path: string; tags: string[] }

function toCut(r: CutRow): CutState {
  const plane = r.plane == null ? null : parseQuad(r.plane);
  return {
    id: r.id,
    jobId: r.job_id,
    target: r.target,
    backgroundPath: r.background_path,
    plane: plane?.ok ? plane.quad : null,
    slot: toSlot(r.logo_id, r.logo_cleared),
    placement: { size: r.size_pct, x: r.x_pct, y: r.y_pct },
    version: r.version,
  };
}
const toLogo = (r: LogoRow): LogoState =>
  ({ id: r.id, position: r.position, name: r.name, storagePath: r.storage_path, tags: r.tags });

async function readCut(db: SupabaseClient, id: string): Promise<CutState | null> {
  const { data } = await db.from("cuts").select(CUT_COLS).eq("id", id).maybeSingle();
  return data ? toCut(data as CutRow) : null;
}
async function jobCuts(db: SupabaseClient, jobId: string): Promise<CutState[] | null> {
  const { data, error } = await db.from("cuts").select(CUT_COLS).eq("job_id", jobId).order("created_at").order("id");
  return error ? null : (data as CutRow[]).map(toCut);
}
async function jobLogos(db: SupabaseClient, jobId: string): Promise<LogoState[] | null> {
  const { data, error } = await db.from("logos").select(LOGO_COLS).eq("job_id", jobId).order("position");
  return error ? null : (data as LogoRow[]).map(toLogo);
}

/** F23·F50: baseVersion이 그대로일 때만 쓴다. 늦게 도착한 저장은 최신 편집을 덮지 못한다. */
async function casUpdate(
  db: SupabaseClient, cutId: string, baseVersion: number, patch: Record<string, unknown>,
): Promise<Result<{ cut: CutState }>> {
  const r = await db.from("cuts").update({ ...patch, version: baseVersion + 1 })
    .eq("id", cutId).eq("version", baseVersion).select(CUT_COLS).maybeSingle();
  if (r.error) return SAVE_FAILED;
  if (r.data) return { ok: true, cut: toCut(r.data as CutRow) };
  return (await readCut(db, cutId)) ? fail(CONFLICT) : CUT_MISSING;
}

/** 서버가 여러 컷의 로고 상태를 바꿀 때. 컷마다 version을 확인하고, 그 사이 바뀌었으면 다시 읽어 규칙을 재적용한다. */
async function rewriteSlots(
  db: SupabaseClient, cuts: CutState[], next: (c: CutState) => LogoSlot | null,
): Promise<string[]> {
  const done = await Promise.all(cuts.map(async (cut) => {
    let c: CutState | null = cut;
    for (let i = 0; c && i < 5; i++) {
      const slot = next(c);
      if (!slot) return null;
      const r = await db.from("cuts").update({ ...fromSlot(slot), version: c.version + 1 })
        .eq("id", c.id).eq("version", c.version).select("id").maybeSingle();
      if (r.data) return c.id;
      c = await readCut(db, c.id);
    }
    return null;
  }));
  return done.filter((id): id is string => id !== null);
}

/** F35: 면이 확정된 대기 컷에 기본 로고를 적용한다. 바뀐 컷 id를 돌려준다. */
async function settleJobCuts(db: SupabaseClient, jobId: string): Promise<string[]> {
  const [logos, cuts] = await Promise.all([jobLogos(db, jobId), jobCuts(db, jobId)]);
  if (!logos || !cuts) return [];
  return rewriteSlots(db, cuts, (c) => applyFirstLogoToPending([c], logos)[0]?.slot ?? null);
}

export async function listEditorState(db: SupabaseClient, jobId: string): Promise<Result<EditorState>> {
  if (!isId(jobId)) return JOB_MISSING;
  const [job, cuts, logos] = await Promise.all([
    db.from("jobs").select("id, name, status, conditions").eq("id", jobId).maybeSingle(),
    jobCuts(db, jobId),
    jobLogos(db, jobId),
  ]);
  if (job.error || !cuts || !logos) return fail("작업을 불러오지 못했어요.");
  if (!job.data) return JOB_MISSING;
  const signed = logos.length
    ? (await db.storage.from(BUCKET).createSignedUrls(logos.map((l) => l.storagePath), 3600)).data ?? []
    : [];
  const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return {
    ok: true,
    job: job.data as EditorState["job"],
    cuts,
    logos: logos.map((l) => ({ ...l, url: urls.get(l.storagePath) ?? null })),
  };
}

/**
 * F02·F34·F35: 브라우저가 user-assets/<owner>/<job>/에 올린 파일을 로고로 등록한다.
 * 업로드는 위조될 수 있어 서버가 파일을 직접 받아 검사하고, 안전하지 않으면 지우고 거절한다.
 * 같은 경로를 다시 등록하면 기존 로고를 돌려준다(중복 제출에도 한 건).
 */
export async function registerLogo(
  db: SupabaseClient, ownerId: string, input: { jobId: string; path: string; name: string },
): Promise<Result<{ logo: LogoState; autoApplied: string[] }>> {
  const { jobId, path, name } = input ?? {};
  if (!isId(jobId) || !isLogoPath(ownerId, jobId, path)) return fail("파일 경로가 올바르지 않아요.");
  const job = await db.from("jobs").select("id").eq("id", jobId).maybeSingle();
  if (!job.data) return JOB_MISSING;

  const same = await db.from("logos").select(LOGO_COLS).eq("job_id", jobId).eq("storage_path", path).limit(1).maybeSingle();
  if (same.data) return { ok: true, logo: toLogo(same.data as LogoRow), autoApplied: [] };

  const file = await db.storage.from(BUCKET).download(path);
  if (file.error || !file.data) return fail("올린 파일을 찾을 수 없어요. 다시 올려 주세요.");
  const bad = checkLogoBytes(extKind(path)!, new Uint8Array(await file.data.arrayBuffer()));
  if (bad) {
    await db.storage.from(BUCKET).remove([path]);
    return fail(bad);
  }

  const label = (typeof name === "string" ? name.trim().slice(0, 60) : "") || path.slice(path.lastIndexOf("/") + 1);
  let logo: LogoRow | null = null;
  // position = 현재 최대값 + 1. unique(job_id, position) 충돌(동시 등록)이면 다시 계산한다.
  for (let i = 0; i <= 5 && !logo; i++) {
    const last = await db.from("logos").select("position").eq("job_id", jobId)
      .order("position", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return SAVE_FAILED;
    const ins = await db.from("logos")
      .insert({ job_id: jobId, position: ((last.data?.position as number | undefined) ?? 0) + 1, name: label, storage_path: path })
      .select(LOGO_COLS).single();
    if (!ins.error) logo = ins.data as LogoRow;
    else if (ins.error.code !== "23505") return fail("로고를 등록하지 못했어요. 다시 시도해 주세요.");
  }
  if (!logo) return fail("등록이 몰리고 있어요. 다시 시도해 주세요.");
  return { ok: true, logo: toLogo(logo), autoApplied: await settleJobCuts(db, jobId) };
}

/** F19·F34: 면 저장. 대기 컷은 기본 로고를 함께 받는다. 로고 선택·배치는 유지한다(F06·F57). */
export async function savePlane(
  db: SupabaseClient, cutId: string, baseVersion: number, rawQuad: unknown,
): Promise<Result<{ cut: CutState }>> {
  if (!isId(cutId) || !isVersion(baseVersion)) return BAD_REQUEST;
  const q = parseQuad(rawQuad);
  if (!q.ok) return fail(q.error);
  const cut = await readCut(db, cutId);
  if (!cut) return CUT_MISSING;
  if (cut.version !== baseVersion) return fail(CONFLICT);
  let slot = cut.slot;
  if (slot.kind === "pending") {
    const logos = await jobLogos(db, cut.jobId);
    if (!logos) return SAVE_FAILED;
    slot = settleSlot(slot, true, logos);
  }
  return casUpdate(db, cutId, baseVersion, { plane: q.quad, ...fromSlot(slot) });
}

/** F03: 로고 선택(id) 또는 해제(null). 같은 작업의 로고만 고를 수 있다. */
export async function setCutLogo(
  db: SupabaseClient, cutId: string, baseVersion: number, logoId: string | null,
): Promise<Result<{ cut: CutState }>> {
  if (!isId(cutId) || !isVersion(baseVersion) || (logoId !== null && !isId(logoId))) return BAD_REQUEST;
  if (logoId) {
    const cut = await readCut(db, cutId);
    if (!cut) return CUT_MISSING;
    const own = await db.from("logos").select("id").eq("id", logoId).eq("job_id", cut.jobId).maybeSingle();
    if (!own.data) return fail("이 작업에 등록된 로고만 고를 수 있어요.");
  }
  const slot: LogoSlot = logoId ? { kind: "applied", logoId } : { kind: "cleared" };
  return casUpdate(db, cutId, baseVersion, fromSlot(slot));
}

/** F04: 배치 저장. 생성 호출·차감은 없다. */
export async function savePlacement(
  db: SupabaseClient, cutId: string, baseVersion: number, rawPlacement: unknown,
): Promise<Result<{ cut: CutState }>> {
  if (!isId(cutId) || !isVersion(baseVersion)) return BAD_REQUEST;
  const p = parsePlacement(rawPlacement);
  if (!p.ok) return fail(p.error);
  const { size, x, y } = p.placement;
  return casUpdate(db, cutId, baseVersion, { size_pct: size, x_pct: x, y_pct: y });
}

/**
 * F22·F36: 로고 삭제. 연결된 컷은 대체 로고로 바꾸거나(replace) 비워 둔다(unlink → cleared).
 * 비운 컷은 이후 로고를 등록해도 자동으로 채우지 않는다. 기본 로고가 지워지면 다음 position이 기본이 된다.
 */
export async function deleteLogo(
  db: SupabaseClient, logoId: string, rawChoice: unknown,
): Promise<Result<{ jobId: string; changed: string[] }>> {
  const choice = parseDeleteChoice(rawChoice);
  if (!isId(logoId) || !choice) return BAD_REQUEST;
  const target = await db.from("logos").select("job_id, storage_path").eq("id", logoId).maybeSingle();
  if (!target.data) return fail("로고를 찾을 수 없어요.");
  const { job_id: jobId, storage_path: storagePath } = target.data as { job_id: string; storage_path: string };

  const [logos, cuts] = await Promise.all([jobLogos(db, jobId), jobCuts(db, jobId)]);
  if (!logos || !cuts) return SAVE_FAILED;
  const plan = planLogoDelete(cuts, logos, logoId, choice);
  if (!plan.ok) return plan;
  const changed = await rewriteSlots(db, plan.linked, (c) =>
    c.slot.kind === "applied" && c.slot.logoId === logoId ? plan.slot : null);

  // 연결이 남은 채 지우면 FK(on delete set null)가 그 컷을 '대기'로 되돌려 자동 적용 대상이 된다.
  const left = await db.from("cuts").select("id").eq("logo_id", logoId).limit(1);
  if (left.error || left.data.length) return fail(CONFLICT);
  const del = await db.from("logos").delete().eq("id", logoId).select("id");
  if (del.error || !del.data.length) return fail("로고를 삭제하지 못했어요. 다시 시도해 주세요.");
  await db.storage.from(BUCKET).remove([storagePath]);
  return { ok: true, jobId, changed };
}
