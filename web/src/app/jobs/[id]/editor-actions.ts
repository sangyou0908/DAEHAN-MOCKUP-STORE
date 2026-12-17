"use server";

import { revalidatePath } from "next/cache";
import * as store from "@/lib/editor/store";
import { supabaseServer } from "@/lib/supabase/server";
import type { CutState, EditorState, LogoState, Result } from "@/lib/editor/store";

export type { CutState, EditorState, LogoState, Result };

const LOGIN = { ok: false as const, error: "로그인이 필요해요." };
type CutResult = Promise<Result<{ cut: CutState }>>;

/** 서버 액션은 직접 호출될 수 있으므로 매번 로그인 사용자를 확인하고, 그 사용자 권한(RLS)으로만 읽고 쓴다. */
async function session() {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  return data.user ? { userId: data.user.id, db } : null;
}

const touch = (jobId: string) => revalidatePath(`/jobs/${jobId}`);

export async function loadEditorState(jobId: string): Promise<Result<EditorState>> {
  const s = await session();
  return s ? store.listEditorState(s.db, jobId) : LOGIN;
}

/** 브라우저가 user-assets/<uid>/<jobId>/<파일>로 올린 뒤 호출한다. 서버가 파일을 받아 다시 검사한다. */
export async function registerLogoFromUpload(
  input: { jobId: string; path: string; name: string },
): Promise<Result<{ logo: LogoState; autoApplied: string[] }>> {
  const s = await session();
  if (!s) return LOGIN;
  const r = await store.registerLogo(s.db, s.userId, input);
  if (r.ok) touch(input.jobId);
  return r;
}

export async function savePlane(cutId: string, baseVersion: number, quad: unknown): CutResult {
  const s = await session();
  if (!s) return LOGIN;
  const r = await store.savePlane(s.db, cutId, baseVersion, quad);
  if (r.ok) touch(r.cut.jobId);
  return r;
}

export async function setCutLogo(cutId: string, baseVersion: number, logoId: string | null): CutResult {
  const s = await session();
  if (!s) return LOGIN;
  const r = await store.setCutLogo(s.db, cutId, baseVersion, logoId);
  if (r.ok) touch(r.cut.jobId);
  return r;
}

export async function savePlacement(cutId: string, baseVersion: number, placement: unknown): CutResult {
  const s = await session();
  if (!s) return LOGIN;
  const r = await store.savePlacement(s.db, cutId, baseVersion, placement);
  if (r.ok) touch(r.cut.jobId);
  return r;
}

/** choice: { kind: "unlink" } | { kind: "replace", logoId } */
export async function deleteLogo(logoId: string, choice: unknown): Promise<Result<{ jobId: string; changed: string[] }>> {
  const s = await session();
  if (!s) return LOGIN;
  const r = await store.deleteLogo(s.db, logoId, choice);
  if (r.ok) touch(r.jobId);
  return r;
}
