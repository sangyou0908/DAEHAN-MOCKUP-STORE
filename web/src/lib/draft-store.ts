import type { Draft } from "./domain/options";

// F45: 인증 왕복 중에도 같은 브라우저에서 선택한 조건을 유지한다. 로그인 전에는 서버에 보내지 않는다.
const KEY = "daehan.draft.v1";
export interface Stored { draft: Draft; requestKey: string }

export const newKey = () => crypto.randomUUID();

export function saveDraft(draft: Draft, requestKey?: string) {
  try {
    const prev = loadDraft();
    localStorage.setItem(KEY, JSON.stringify({ draft, requestKey: requestKey ?? prev?.requestKey ?? newKey() }));
  } catch {}
}
export function loadDraft(): Stored | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? (JSON.parse(v) as Stored) : null;
  } catch {
    return null;
  }
}
export function clearDraft() {
  try { localStorage.removeItem(KEY); } catch {}
}
