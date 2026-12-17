// 사진(컷) 편집의 공유 계약. F04·F19·F23·F34–36.
// 좌표는 모두 사진 크기에 대한 퍼센트(0–100)다. 해상도와 무관하게 저장하고 출력 때 환산한다.

export type Pt = readonly [x: number, y: number];
/** 합성 면의 네 꼭짓점. 좌상단부터 시계 방향(화면 좌표, y는 아래로 증가). */
export type Quad = readonly [Pt, Pt, Pt, Pt];

/** F04: 정면 기준 배치. 모두 정수 퍼센트. */
export interface Placement {
  size: number; // 10–100
  x: number; // 0–100, 가로 위치
  y: number; // 0–100, 세로 위치
}

export const SIZE_MIN = 10;
export const SIZE_MAX = 100;
export const DEFAULT_PLACEMENT: Placement = { size: 64, x: 50, y: 50 };

/**
 * 사진 한 장의 로고 상태. 불가능한 조합을 타입으로 막는다(F35).
 * - pending: 아직 로고가 없어 등록을 기다림(기본 로고 자동 적용 대상)
 * - cleared: 사용자가 직접 해제함(자동 적용하지 않고 비워 둠)
 * - applied: 특정 로고가 적용됨
 */
export type LogoSlot =
  | { kind: "pending" }
  | { kind: "cleared" }
  | { kind: "applied"; logoId: string };

/** DB 행(logo_id, logo_cleared)과 LogoSlot 사이의 유일한 변환 지점. */
export function toSlot(logoId: string | null, cleared: boolean): LogoSlot {
  if (logoId) return { kind: "applied", logoId };
  return cleared ? { kind: "cleared" } : { kind: "pending" };
}
export function fromSlot(s: LogoSlot): { logo_id: string | null; logo_cleared: boolean } {
  return s.kind === "applied"
    ? { logo_id: s.logoId, logo_cleared: false }
    : { logo_id: null, logo_cleared: s.kind === "cleared" };
}

export interface LogoMeta {
  id: string;
  position: number; // 등록 순서. 가장 작은 값이 '기본' 로고(F34)
  name: string;
}

// ── 면 검증 (F19) ──────────────────────────────────────

const MIN_AREA_PCT2 = 1; // 사진의 0.01%보다 작으면 면적이 없는 것으로 본다

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export type QuadResult = { ok: true; quad: Quad } | { ok: false; error: string };

/** 서버·클라이언트 공통 경계 검증. 숫자 범위, 시계 방향, 자기 교차, 면적을 확인한다. */
export function parseQuad(raw: unknown): QuadResult {
  if (!Array.isArray(raw) || raw.length !== 4) return { ok: false, error: "네 점을 모두 지정해 주세요." };
  const pts: Pt[] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100))
      return { ok: false, error: "점 좌표가 올바르지 않아요." };
    pts.push([p[0], p[1]]);
  }
  const [a, b, c, d] = pts;
  if (segmentsIntersect(a, b, c, d) || segmentsIntersect(b, c, d, a))
    return { ok: false, error: "시계 방향으로 겹치지 않게 네 점을 지정해 주세요." };
  // 신발끈 공식: 화면 좌표(y 아래)에서 시계 방향이면 양수
  const area2 = pts.reduce((s, p, i) => s + (p[0] * pts[(i + 1) % 4][1] - pts[(i + 1) % 4][0] * p[1]), 0);
  if (Math.abs(area2) / 2 < MIN_AREA_PCT2) return { ok: false, error: "면적이 너무 작아요. 점을 다시 지정해 주세요." };
  if (area2 < 0) return { ok: false, error: "좌상단부터 시계 방향으로 지정해 주세요." };
  // 모든 모서리가 같은 방향으로 꺾여야 볼록 사각형이다(원근 합성이 가능한 조건).
  const turns = pts.map((p, i) => cross(p, pts[(i + 1) % 4], pts[(i + 2) % 4]));
  if (!turns.every((t) => t > 0)) return { ok: false, error: "볼록한 사각형이 되도록 점을 지정해 주세요." };
  return { ok: true, quad: [a, b, c, d] };
}

const isInt = (n: unknown, lo: number, hi: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi;

export function parsePlacement(raw: unknown): { ok: true; placement: Placement } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "배치 형식이 올바르지 않아요." };
  const r = raw as Record<string, unknown>;
  if (!isInt(r.size, SIZE_MIN, SIZE_MAX) || !isInt(r.x, 0, 100) || !isInt(r.y, 0, 100))
    return { ok: false, error: "크기는 10~100, 위치는 0~100 사이 정수여야 해요." };
  return { ok: true, placement: { size: r.size, x: r.x, y: r.y } };
}
