import { describe, expect, it } from "vitest";
import { DEFAULT_PLACEMENT, fromSlot, parsePlacement, parseQuad, toSlot } from "./editor-types";

const good = [[10, 10], [60, 12], [58, 40], [8, 38]];

describe("parseQuad (F19)", () => {
  it("좌상단부터 시계 방향의 볼록 사각형을 통과", () => {
    expect(parseQuad(good).ok).toBe(true);
  });
  it("반시계 방향은 거부", () => {
    const r = parseQuad([...good].reverse());
    expect(r.ok).toBe(false);
  });
  it("자기 교차(나비 모양)는 거부", () => {
    expect(parseQuad([[10, 10], [60, 40], [60, 10], [10, 40]]).ok).toBe(false);
  });
  it("면적이 없는 사각형은 거부", () => {
    expect(parseQuad([[10, 10], [10.5, 10], [10.5, 10.5], [10, 10.5]]).ok).toBe(false);
    expect(parseQuad([[10, 10], [20, 10], [30, 10], [40, 10]]).ok).toBe(false);
  });
  it("오목 사각형은 거부", () => {
    expect(parseQuad([[10, 10], [60, 10], [30, 20], [10, 40]]).ok).toBe(false);
  });
  it("점 개수·범위·타입 오류는 거부", () => {
    expect(parseQuad(null).ok).toBe(false);
    expect(parseQuad(good.slice(0, 3)).ok).toBe(false);
    expect(parseQuad([[10, 10], [60, 10], [60, 101], [10, 40]]).ok).toBe(false);
    expect(parseQuad([[10, 10], [60, 10], ["a", 40], [10, 40]]).ok).toBe(false);
    expect(parseQuad([[10, 10], [60, 10], [NaN, 40], [10, 40]]).ok).toBe(false);
  });
});

describe("parsePlacement (F04)", () => {
  it("기본값과 경계값 통과", () => {
    expect(parsePlacement(DEFAULT_PLACEMENT).ok).toBe(true);
    expect(parsePlacement({ size: 10, x: 0, y: 100 }).ok).toBe(true);
  });
  it("범위 밖·비정수는 거부", () => {
    expect(parsePlacement({ size: 9, x: 50, y: 50 }).ok).toBe(false);
    expect(parsePlacement({ size: 64, x: 101, y: 50 }).ok).toBe(false);
    expect(parsePlacement({ size: 64.5, x: 50, y: 50 }).ok).toBe(false);
    expect(parsePlacement(null).ok).toBe(false);
  });
});

describe("LogoSlot (F35)", () => {
  it("DB 행과 상호 변환하며 불가능한 조합은 없다", () => {
    expect(toSlot(null, false)).toEqual({ kind: "pending" });
    expect(toSlot(null, true)).toEqual({ kind: "cleared" });
    expect(toSlot("a", false)).toEqual({ kind: "applied", logoId: "a" });
    for (const s of [toSlot(null, false), toSlot(null, true), toSlot("a", false)]) {
      const row = fromSlot(s);
      expect(toSlot(row.logo_id, row.logo_cleared)).toEqual(s);
    }
  });
});
