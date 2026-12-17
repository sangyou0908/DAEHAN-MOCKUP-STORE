// 1단계 mock 생성 공급자. 2단계에서 같은 인터페이스로 실제 모델을 연결한다.
export const MOCK_GENERATION_MS = 4000;

export type JobStatus = "waiting" | "generating" | "reviewing" | "ready" | "failed";

/** 생성 중인 작업이 mock 처리 시간을 지났는지. */
export const mockFinished = (createdAt: string, now = Date.now()) =>
  now - new Date(createdAt).getTime() >= MOCK_GENERATION_MS;

export const STATUS_LABEL: Record<JobStatus, string> = {
  waiting: "대기 중",
  generating: "생성 중",
  reviewing: "검토 대기",
  ready: "편집 가능",
  failed: "실패",
};
