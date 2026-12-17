import { describe, expect, it } from "vitest";
import {
  EXAMPLES, SUB_INDUSTRIES, TARGETS, autoJobName, checkSupported, emptyDraft, missingRequired, withIndustry,
} from "./options";

describe("examples (F52)", () => {
  it("모든 예시는 필수값을 채우고 세부 업종이 업종과 호환된다", () => {
    for (const e of EXAMPLES) {
      expect(missingRequired(e.draft)).toEqual([]);
      expect(SUB_INDUSTRIES[e.draft.industry!]).toContain(e.draft.subIndustry);
      expect(TARGETS).toContain(e.draft.target);
    }
  });
  it("PRD의 첫 예시 조건", () => {
    const d = EXAMPLES[0].draft;
    expect([d.industry, d.subIndustry, d.target, d.mood, d.space]).toEqual(
      ["음식점", "한식·백반", "정면 간판", "따뜻한", "붉은 벽돌"],
    );
  });
});

describe("withIndustry (F54, 4.11)", () => {
  it("업종 변경 시 비호환 세부 업종만 해제하고 나머지는 유지", () => {
    const d = { ...emptyDraft(), industry: "카페" as const, subIndustry: "디저트 카페", target: "입간판" as const, mood: "심플", space: "제주 돌담" };
    const next = withIndustry(d, "음식점");
    expect(next.subIndustry).toBeNull();
    expect([next.target, next.mood, next.space]).toEqual(["입간판", "심플", "제주 돌담"]);
  });
  it("호환되는 세부 업종은 유지", () => {
    const d = { ...emptyDraft(), industry: "카페" as const, subIndustry: "차 전문점" };
    expect(withIndustry(d, "카페").subIndustry).toBe("차 전문점");
  });
});

describe("required & support (F53, F32)", () => {
  it("업종·목업 종류만 필수", () => {
    expect(missingRequired(emptyDraft())).toEqual(["industry", "target"]);
  });
  it("곡면 요청은 사유와 대안을 안내", () => {
    expect(checkSupported({ ...emptyDraft(), note: "머그컵에 로고" })?.alternative).toMatch(/유리창/);
    expect(checkSupported({ ...emptyDraft(), note: "간판은 밝은 원목으로" })).toBeNull();
  });
  it("작업 이름 자동 지정 (F46)", () => {
    expect(autoJobName(EXAMPLES[0].draft)).toBe("음식점 · 정면 간판");
  });
});

import { parseDraft } from "./options";
describe("parseDraft (서버 경계)", () => {
  it("예시 조건은 통과", () => {
    for (const e of EXAMPLES) expect(parseDraft(e.draft).ok).toBe(true);
  });
  it("필수값 누락·알 수 없는 값·비호환 세부 업종·긴 설명은 거절", () => {
    const base = EXAMPLES[0].draft;
    expect(parseDraft({ ...base, industry: null }).ok).toBe(false);
    expect(parseDraft({ ...base, target: "머그컵" }).ok).toBe(false);
    expect(parseDraft({ ...base, subIndustry: "디저트 카페" }).ok).toBe(false);
    expect(parseDraft({ ...base, mood: "<script>" }).ok).toBe(false);
    expect(parseDraft({ ...base, note: "a".repeat(501) }).ok).toBe(false);
    expect(parseDraft(null).ok).toBe(false);
  });
});
