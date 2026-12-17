// 1단계 mock 생성 공급자. 2단계에서 같은 인터페이스로 실제 모델을 연결한다.
import type { SupabaseClient } from "@supabase/supabase-js";

export const MOCK_GENERATION_MS = 4000;

export type JobStatus = "waiting" | "generating" | "reviewing" | "ready" | "failed";

/** 생성 중인 작업이 mock 처리 시간을 지났는지. */
export const mockFinished = (createdAt: string, now = Date.now()) =>
  now - new Date(createdAt).getTime() >= MOCK_GENERATION_MS;

/** mock 결과 사진 한 장. 배경 이미지는 아직 없고(null), 면 미지정·로고 대기 상태로 시작한다. */
export function mockCutRow(jobId: string, conditions: unknown) {
  const target = (conditions as { target?: unknown } | null)?.target;
  return { job_id: jobId, target: typeof target === "string" ? target : "", background_path: null, plane: null };
}

export type SettleOutcome = "created" | "already" | "failed";

/**
 * 생성 완료 처리. generating→reviewing 비교-교환에 이긴 호출만 사진을 만든다(동시 새로고침에도 한 장).
 * 사진을 못 만들면 상태를 되돌려 다음 조회가 다시 시도한다.
 */
export async function settleMockJob(db: SupabaseClient, jobId: string, conditions: unknown): Promise<SettleOutcome> {
  const won = await db.from("jobs").update({ status: "reviewing", updated_at: new Date().toISOString() })
    .eq("id", jobId).eq("status", "generating").select("id");
  if (won.error) return "failed";
  if (!won.data.length) return "already";
  const cut = await db.from("cuts").insert(mockCutRow(jobId, conditions));
  if (cut.error) {
    await db.from("jobs").update({ status: "generating" }).eq("id", jobId).eq("status", "reviewing");
    return "failed";
  }
  await db.from("generation_requests").update({ state: "reviewing" }).eq("job_id", jobId);
  return "created";
}

export const STATUS_LABEL: Record<JobStatus, string> = {
  waiting: "대기 중",
  generating: "생성 중",
  reviewing: "검토 대기",
  ready: "편집 가능",
  failed: "실패",
};
