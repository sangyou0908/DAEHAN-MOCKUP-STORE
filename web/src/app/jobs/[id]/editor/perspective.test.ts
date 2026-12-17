import { describe, expect, it } from "vitest";
import type { Pt, Quad } from "../../../../lib/domain/editor-types";
import { quadTransform } from "./perspective";

// 브라우저가 matrix3d를 적용하는 방식(열 우선, 동차 좌표 나눗셈)을 그대로 따른다.
function applyCss(transform: string, x: number, y: number): Pt {
  const m = transform.slice("matrix3d(".length, -1).split(",").map(Number);
  const w = m[3] * x + m[7] * y + m[15];
  return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
}

const cases: [string, Quad][] = [
  ["원근이 있는 면", [[120, 80], [610, 130], [580, 420], [90, 470]]],
  ["직사각형", [[10, 20], [310, 20], [310, 220], [10, 220]]],
  ["사다리꼴", [[300, 50], [500, 50], [560, 400], [240, 400]]],
];

describe("quadTransform", () => {
  it.each(cases)("%s: 상자의 네 모서리가 네 점에 정확히 놓인다", (_, quad) => {
    const [w, h] = [240, 90];
    const t = quadTransform(quad, w, h);
    const box: Pt[] = [[0, 0], [w, 0], [w, h], [0, h]];
    box.forEach(([x, y], i) => {
      const [px, py] = applyCss(t, x, y);
      expect(px).toBeCloseTo(quad[i][0], 6);
      expect(py).toBeCloseTo(quad[i][1], 6);
    });
  });
});
