"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { autoJobName, checkSupported, parseDraft } from "@/lib/domain/options";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** F46: 요청 확정 → 작업 자동 생성 + 1회 차감. 같은 키의 재전송은 중복 처리하지 않는다. */
export async function submitGeneration(rawDraft: unknown, key: string): Promise<Result<{ jobId: string }>> {
  const user = await currentUser();
  if (!user) return { ok: false, error: "로그인이 필요해요." };
  if (typeof key !== "string" || !/^[\w-]{8,64}$/.test(key)) return { ok: false, error: "요청 형식이 올바르지 않아요." };

  const parsed = parseDraft(rawDraft);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const unsupported = checkSupported(parsed.draft);
  if (unsupported) return { ok: false, error: `${unsupported.reason} ${unsupported.alternative}` };

  const db = supabaseAdmin();

  // 1) 멱등 키 선점. 이미 있으면 기존 결과를 돌려준다(작업·차감 중복 없음).
  const ins = await db
    .from("generation_requests")
    .insert({ owner_id: user.id, kind: "new", idempotency_key: key })
    .select("id")
    .single();
  if (ins.error) {
    if (ins.error.code === "23505") {
      const prev = await db
        .from("generation_requests").select("job_id")
        .eq("owner_id", user.id).eq("idempotency_key", key).single();
      return prev.data?.job_id
        ? { ok: true, jobId: prev.data.job_id }
        : { ok: false, error: "이전 요청을 처리하고 있어요. 잠시 후 내 작업에서 확인해 주세요." };
    }
    return { ok: false, error: "요청을 접수하지 못했어요. 다시 시도해 주세요." };
  }
  const requestId = ins.data.id;
  const abort = async (error: string) => {
    await db.from("generation_requests").delete().eq("id", requestId);
    return { ok: false as const, error };
  };

  // 2) 한도 차감: 읽은 값이 그대로일 때만 갱신하는 비교-교환. 동시 요청에도 음수가 되지 않는다.
  let charged = false;
  for (let i = 0; i < 5 && !charged; i++) {
    const p = await db.from("profiles").select("generations_left").eq("id", user.id).single();
    if (p.error || !p.data) return abort("계정 정보를 불러오지 못했어요.");
    if (p.data.generations_left < 1) return abort("남은 생성 횟수가 없어요.");
    const u = await db
      .from("profiles").update({ generations_left: p.data.generations_left - 1 })
      .eq("id", user.id).eq("generations_left", p.data.generations_left).select("id");
    charged = !u.error && (u.data?.length ?? 0) === 1;
  }
  if (!charged) return abort("요청이 몰리고 있어요. 다시 시도해 주세요.");

  const refund = async () => {
    for (let i = 0; i < 5; i++) {
      const p = await db.from("profiles").select("generations_left").eq("id", user.id).single();
      if (!p.data) return;
      const u = await db.from("profiles").update({ generations_left: p.data.generations_left + 1 })
        .eq("id", user.id).eq("generations_left", p.data.generations_left).select("id");
      if (u.data?.length) return;
    }
  };

  // 3) 작업 생성. 실패하면 환불하고 요청을 실패로 남긴다(미차감).
  const job = await db
    .from("jobs")
    .insert({ owner_id: user.id, name: autoJobName(parsed.draft), conditions: parsed.draft, status: "generating" })
    .select("id").single();
  if (job.error || !job.data) {
    await refund();
    await db.from("generation_requests").update({ state: "failed", failure_reason: "job_create_failed" }).eq("id", requestId);
    return { ok: false, error: "작업을 만들지 못했어요. 횟수는 차감되지 않았어요." };
  }
  await db.from("generation_requests")
    .update({ job_id: job.data.id, state: "generating", charged: true, model_version: "mock-1" })
    .eq("id", requestId);
  revalidatePath("/jobs");
  return { ok: true, jobId: job.data.id };
}

export async function renameJob(id: string, name: string): Promise<Result> {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) return { ok: false, error: "이름을 입력해 주세요." };
  const s = await supabaseServer();
  const { data, error } = await s.from("jobs").update({ name: trimmed, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "이름을 바꾸지 못했어요." };
  revalidatePath("/jobs");
  return { ok: true };
}

export async function deleteJob(id: string): Promise<Result> {
  const s = await supabaseServer();
  const { data, error } = await s.from("jobs").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "삭제하지 못했어요." };
  revalidatePath("/jobs");
  return { ok: true };
}

export async function signOut() {
  const s = await supabaseServer();
  await s.auth.signOut();
  redirect("/");
}
