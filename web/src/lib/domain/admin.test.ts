import { describe, expect, it } from "vitest";
import { approvalError, checkImage, flagPatch, isShopPath, parseTags } from "./admin";

describe("flagPatch (F43)", () => {
  it("사용 범위 확인 철회는 두 승인도 함께 철회", () => {
    expect(flagPatch("commercial_use_confirmed", false)).toEqual({
      commercial_use_confirmed: false, approved_for_reference: false, approved_for_training: false,
    });
  });
  it("그 외에는 해당 플래그만 변경", () => {
    expect(flagPatch("approved_for_reference", true)).toEqual({ approved_for_reference: true });
    expect(flagPatch("commercial_use_confirmed", true)).toEqual({ commercial_use_confirmed: true });
  });
});

describe("parseTags", () => {
  it("허용된 값만 남긴다", () => {
    expect(parseTags({ industry: "카페", material: "<x>", bogus: "a", time: 3 })).toEqual({ industry: "카페" });
    expect(parseTags(null)).toEqual({});
  });
});

describe("checkImage", () => {
  it("형식·크기 검사", () => {
    expect(checkImage({ type: "image/jpeg", size: 1000, name: "a.jpg" })).toBeNull();
    expect(checkImage({ type: "image/svg+xml", size: 1000, name: "a.svg" })).toMatch(/JPG/);
    expect(checkImage({ type: "image/png", size: 16 * 1024 * 1024, name: "a.png" })).toMatch(/15MB/);
    expect(checkImage({ type: "image/png", size: 0, name: "a.png" })).toMatch(/빈 파일/);
  });
});

describe("isShopPath", () => {
  const id = "3f1c2a9e-1111-4222-8333-444455556666";
  it("해당 매장 폴더의 안전한 경로만 허용", () => {
    expect(isShopPath(id, `shops/${id}/abc-orig.jpg`)).toBe(true);
    expect(isShopPath(id, `shops/other/abc.jpg`)).toBe(false);
    expect(isShopPath(id, `shops/${id}/../x.jpg`)).toBe(false);
    expect(isShopPath(id, `shops/${id}/a/b.jpg`)).toBe(false);
    expect(isShopPath(id, 5)).toBe(false);
  });
});

describe("approvalError", () => {
  it("제약 위반은 안내 문구", () => {
    expect(approvalError("23514")).toMatch(/상업적/);
    expect(approvalError(undefined)).toMatch(/다시 시도/);
  });
});
