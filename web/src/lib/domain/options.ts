// PRD 3절 · 기능명세서 F52–F54, F32 기준의 생성 조건 정의.

export const AUTO = "자동" as const;

export const TARGETS = [
  "정면 간판",
  "돌출간판",
  "입간판",
  "외벽 표지판",
  "유리창",
  "메뉴판",
  "명함",
  "종이 쇼핑백",
] as const;
export type Target = (typeof TARGETS)[number];

export const SUB_INDUSTRIES = {
  카페: ["디저트 카페", "커피 전문점", "차 전문점"],
  음식점: ["한식·백반", "분식", "일식", "중식", "양식"],
  베이커리: ["빵 전문점", "제과점", "베이커리 카페"],
} as const;
export type Industry = keyof typeof SUB_INDUSTRIES;
export const INDUSTRIES = Object.keys(SUB_INDUSTRIES) as Industry[];

export const MOODS = ["모던", "힙한", "심플", "레트로", "따뜻한", "내추럴"] as const;
export const SPACES = [
  "한옥",
  "제주 돌담",
  "붉은 벽돌",
  "주택 개조형",
  "노출 콘크리트",
  "통유리 상가",
] as const;
export const COMPOSITIONS = ["정면", "약간 측면"] as const;
export const TIMES = ["오전", "낮", "해 질 무렵"] as const;

/** 사용자가 고른(또는 자동인) 생성 조건. 미선택은 null. */
export interface Draft {
  industry: Industry | null;
  target: Target | null;
  subIndustry: string | null;
  mood: string;
  space: string;
  composition: string;
  time: string;
  material: string;
  note: string;
}

export const emptyDraft = (): Draft => ({
  industry: null,
  target: null,
  subIndustry: null,
  mood: AUTO,
  space: AUTO,
  composition: AUTO,
  time: AUTO,
  material: AUTO,
  note: "",
});

export interface Example {
  id: string;
  title: string;
  draft: Draft;
}

const ex = (id: string, title: string, p: Partial<Draft>): Example => ({
  id,
  title,
  draft: { ...emptyDraft(), ...p },
});

export const EXAMPLES: Example[] = [
  ex("brick-korean", "벽돌집 한식당 간판 만들기", {
    industry: "음식점", subIndustry: "한식·백반", target: "정면 간판", mood: "따뜻한", space: "붉은 벽돌", material: "원목",
  }),
  ex("alley-coffee", "골목 커피숍 돌출간판 만들기", {
    industry: "카페", subIndustry: "커피 전문점", target: "돌출간판", mood: "힙한", space: "노출 콘크리트",
  }),
  ex("jeju-dessert", "제주 디저트 카페 입간판 만들기", {
    industry: "카페", subIndustry: "디저트 카페", target: "입간판", mood: "내추럴", space: "제주 돌담",
  }),
  ex("hanok-tea", "한옥 찻집 유리창에 로고 넣기", {
    industry: "카페", subIndustry: "차 전문점", target: "유리창", mood: "심플", space: "한옥", material: "원목",
  }),
  ex("retro-snack", "레트로 분식집 메뉴판 만들기", {
    industry: "음식점", subIndustry: "분식", target: "메뉴판", mood: "레트로", space: "타일 벽",
  }),
  ex("modern-bakery", "모던한 빵집 명함 만들기", {
    industry: "베이커리", subIndustry: "빵 전문점", target: "명함", mood: "모던", space: "원목 테이블",
  }),
];

/** F54: 상위 업종 변경 시 호환되지 않는 세부 업종만 해제한다. */
export function withIndustry(d: Draft, industry: Industry | null): Draft {
  const subs: readonly string[] = industry ? SUB_INDUSTRIES[industry] : [];
  const keep = d.subIndustry !== null && subs.includes(d.subIndustry);
  return { ...d, industry, subIndustry: keep ? d.subIndustry : null };
}

/** F01/F53: 업종과 목업 종류만 필수. */
export function missingRequired(d: Draft): ("industry" | "target")[] {
  const out: ("industry" | "target")[] = [];
  if (!d.industry) out.push("industry");
  if (!d.target) out.push("target");
  return out;
}

export interface Unsupported {
  reason: string;
  alternative: string;
}

const CURVED = /머그|컵|텀블러|주름|곡면|비닐|보자기|병|캔/;

/** F32/F44: 곡면·주름처럼 평면 합성이 어려운 요청은 생성 전에 안내한다. */
export function checkSupported(d: Draft): Unsupported | null {
  if (CURVED.test(d.note)) {
    return {
      reason: "곡면이나 주름이 있는 대상에는 로고를 정확하게 합성하기 어려워요.",
      alternative: "유리창이나 평평한 종이 쇼핑백은 어떠세요?",
    };
  }
  return null;
}

/** 작업 자동 이름 (F46): ‘업종 · 목업 대상’. */
export function autoJobName(d: Draft): string {
  return `${d.industry ?? "매장"} · ${d.target ?? "목업"}`;
}

const oneOf = (v: unknown, list: readonly string[], allowAuto = true): v is string =>
  typeof v === "string" && ((allowAuto && v === AUTO) || list.includes(v));

/** 서버 경계 검증: 알 수 없는 값·형식은 거절한다. 통과하면 정규화된 Draft. */
export function parseDraft(raw: unknown): { ok: true; draft: Draft } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "조건 형식이 올바르지 않아요." };
  const r = raw as Record<string, unknown>;
  if (typeof r.industry !== "string" || !(INDUSTRIES as readonly string[]).includes(r.industry))
    return { ok: false, error: "업종을 선택해 주세요." };
  if (typeof r.target !== "string" || !(TARGETS as readonly string[]).includes(r.target))
    return { ok: false, error: "목업 종류를 선택해 주세요." };
  const industry = r.industry as Industry;
  const sub = r.subIndustry ?? null;
  if (sub !== null && (typeof sub !== "string" || !(SUB_INDUSTRIES[industry] as readonly string[]).includes(sub)))
    return { ok: false, error: "세부 업종이 업종과 맞지 않아요." };
  const checks: [unknown, readonly string[]][] = [
    [r.mood, MOODS], [r.space, [...SPACES, "타일 벽", "원목 테이블"]],
    [r.composition, COMPOSITIONS], [r.time, TIMES], [r.material, ["원목", "금속", "아크릴", "종이"]],
  ];
  if (!checks.every(([v, l]) => oneOf(v, l))) return { ok: false, error: "선택값이 올바르지 않아요." };
  const note = typeof r.note === "string" ? r.note.trim() : "";
  if (note.length > 500) return { ok: false, error: "추가 설명은 500자 이내로 입력해 주세요." };
  return {
    ok: true,
    draft: {
      industry, target: r.target as Target, subIndustry: sub as string | null,
      mood: r.mood as string, space: r.space as string, composition: r.composition as string,
      time: r.time as string, material: r.material as string, note,
    },
  };
}
