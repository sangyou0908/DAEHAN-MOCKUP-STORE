import { describe, expect, it } from "vitest";
import { DEFAULT_PLACEMENT, parseQuad, type Placement, type Pt, type Quad } from "./editor-types";
import {
  centerAlign, faceAspect, fitInBox, homography, logoRectFront, logoShrunk, nudge, placementBox, placementFromPointer,
  positionDisabled, projectLogo, resetPlacement, wheelResize,
} from "./geometry";

const EPS = 1e-9;
const SIZES = [10, 64, 100];
const POSITIONS = [0, 37, 100];
const LOGO_ASPECTS = [6, 0.2, 1];
const FACE_ASPECTS = [0.4, 1, 2.5];

const PERSPECTIVE: Quad = [[22, 18], [78, 26], [74, 71], [18, 80]];
const STEEP: Quad = [[40, 10], [60, 30], [60, 70], [40, 90]];

const grid = <T,>(...axes: T[][]): T[][] => axes.reduce<T[][]>((acc, axis) => acc.flatMap((row) => axis.map((v) => [...row, v])), [[]]);

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const insideConvex = (q: Quad, p: Pt) => q.every((a, i) => cross(a, q[(i + 1) % 4], p) >= -1e-9);

/** 사영변환은 직선을 보존하므로 투영된 로고의 대각선 교점이 로고 중심의 투영이다. */
function diagonalCenter([a, b, c, d]: Quad): Pt {
  const t = cross(b, d, a) / (cross(b, d, a) - cross(b, d, c));
  return [a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1])];
}

interface Pose { yaw: number; pitch: number; roll: number; f: number; t: readonly [number, number, number] }

/** 주점이 사진 중심인 핀홀 카메라로 종횡비 aspect의 3D 직사각형을 찍은 면(사진 퍼센트). */
function cameraQuad(aspect: number, photoAspect: number, { yaw, pitch, roll, f, t }: Pose): Quad {
  const rad = Math.PI / 180;
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw * rad), Math.sin(yaw * rad), Math.cos(pitch * rad), Math.sin(pitch * rad), Math.cos(roll * rad), Math.sin(roll * rad)];
  const ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]];
  const rz = [[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]];
  const mul = (A: number[][], B: number[][]) => A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
  const R = mul(rz, mul(rx, ry));
  const m = Math.max(aspect, 1);
  const corners = [[-aspect / 2, -0.5], [aspect / 2, -0.5], [aspect / 2, 0.5], [-aspect / 2, 0.5]].map(([a, b]) => [a / m, b / m]);
  const pts = corners.map(([a, b]): Pt => {
    const [X, Y, Z] = [0, 1, 2].map((i) => R[i][0] * a + R[i][1] * b + t[i]);
    return [((f * X) / Z / photoAspect + 0.5) * 100, ((f * Y) / Z + 0.5) * 100];
  });
  return [pts[0], pts[1], pts[2], pts[3]];
}

describe("정렬과 초기화 (F04-3)", () => {
  it("70/30/60에서 중앙 정렬은 70/50/50, 배치 초기화는 64/50/50", () => {
    const p = Object.freeze({ size: 70, x: 30, y: 60 });
    expect(centerAlign(p)).toEqual({ size: 70, x: 50, y: 50 });
    expect(resetPlacement()).toEqual({ size: 64, x: 50, y: 50 });
  });
  it("초기화 결과를 바꿔도 기본값은 그대로다", () => {
    const r = resetPlacement();
    r.size = 10;
    expect(resetPlacement()).toEqual({ size: 64, x: 50, y: 50 });
    expect(DEFAULT_PLACEMENT).toEqual({ size: 64, x: 50, y: 50 });
  });
});

describe("배치 상자와 로고 (F04-2)", () => {
  it("크기는 면의 너비와 높이에 같은 비율을 적용한다", () => {
    const b = placementBox({ size: 40, x: 50, y: 50 }, 2.5);
    expect(b.w).toBeCloseTo(1, 12);
    expect(b.h).toBeCloseTo(0.4, 12);
    expect(b.left + b.w / 2).toBeCloseTo(1.25, 12);
    expect(b.top + b.h / 2).toBeCloseTo(0.5, 12);
  });
  it("위치 0은 상자가 면의 왼쪽·위쪽에, 100은 오른쪽·아래쪽에 닿는다", () => {
    for (const [size, W] of grid(SIZES, FACE_ASPECTS)) {
      const lo = placementBox({ size, x: 0, y: 0 }, W);
      const hi = placementBox({ size, x: 100, y: 100 }, W);
      expect(lo.left).toBe(0);
      expect(lo.top).toBe(0);
      expect(hi.left + hi.w).toBeCloseTo(W, 12);
      expect(hi.top + hi.h).toBeCloseTo(1, 12);
    }
  });
  it("모든 크기·위치·로고 비율에서 로고는 비율을 유지한 채 면 안에 있고 상자 중앙에 놓인다", () => {
    for (const [size, x, y, logo, W] of grid(SIZES, POSITIONS, POSITIONS, LOGO_ASPECTS, FACE_ASPECTS)) {
      const p = { size, x, y };
      const r = logoRectFront(p, W, logo);
      const box = placementBox(p, W);
      expect(r.left).toBeGreaterThanOrEqual(-EPS);
      expect(r.top).toBeGreaterThanOrEqual(-EPS);
      expect(r.left + r.w).toBeLessThanOrEqual(W + EPS);
      expect(r.top + r.h).toBeLessThanOrEqual(1 + EPS);
      expect(r.w / r.h).toBeCloseTo(logo, 9);
      expect(Math.max(r.w / box.w, r.h / box.h)).toBeCloseTo(1, 12);
      expect(r.left + r.w / 2).toBeCloseTo(box.left + box.w / 2, 12);
      expect(r.top + r.h / 2).toBeCloseTo(box.top + box.h / 2, 12);
    }
  });
  it("fitInBox는 가로로 긴 로고는 너비에, 세로로 긴 로고는 높이에 맞춘다", () => {
    expect(fitInBox(2, 1, 6)).toEqual({ w: 2, h: 2 / 6 });
    expect(fitInBox(2, 1, 0.2)).toEqual({ w: 0.2, h: 1 });
  });
});

describe("원근 투영 (F04-2, F08)", () => {
  it("축에 정렬된 면이면 해석적 위치와 일치한다", () => {
    const quad: Quad = [[10, 20], [70, 20], [70, 50], [10, 50]];
    const W = faceAspect(quad, 4 / 3);
    // 면 60%×30%(4:3 사진), 상자 30%×15%, 좌상단 (17.5, 31.25). 정사각 로고는 높이 15%, 너비 15/(4/3)=11.25%.
    const expected = [[26.875, 31.25], [38.125, 31.25], [38.125, 46.25], [26.875, 46.25]];
    const got = projectLogo(quad, { size: 50, x: 25, y: 75 }, W, 1);
    got.forEach((pt, i) => {
      expect(Math.abs(pt[0] - expected[i][0])).toBeLessThan(1e-6);
      expect(Math.abs(pt[1] - expected[i][1])).toBeLessThan(1e-6);
    });
  });
  it("정면 모서리는 면의 네 점으로 간다", () => {
    const W = 1.7;
    const { toPhoto } = homography(PERSPECTIVE, W);
    const corners = [toPhoto(0, 0), toPhoto(W, 0), toPhoto(W, 1), toPhoto(0, 1)];
    corners.forEach((pt, i) => {
      expect(pt[0]).toBeCloseTo(PERSPECTIVE[i][0], 9);
      expect(pt[1]).toBeCloseTo(PERSPECTIVE[i][1], 9);
    });
  });
  it("원근 면에서 toPhoto와 toFront의 왕복 오차가 1e-6 미만이다", () => {
    for (const quad of [PERSPECTIVE, STEEP]) {
      const W = faceAspect(quad, 16 / 9);
      const { toPhoto, toFront } = homography(quad, W);
      for (const [a, b] of grid([0, 0.1, 0.5, 0.93, 1], [0, 0.27, 0.5, 1])) {
        const [x, y] = toPhoto(a * W, b);
        const [u, v] = toFront(x, y);
        expect(Math.abs(u - a * W)).toBeLessThan(1e-6);
        expect(Math.abs(v - b)).toBeLessThan(1e-6);
      }
      for (const [x, y] of grid([30, 45, 60], [35, 50, 65])) {
        const [u, v] = toFront(x, y);
        const [x2, y2] = toPhoto(u, v);
        expect(Math.abs(x2 - x)).toBeLessThan(1e-6);
        expect(Math.abs(y2 - y)).toBeLessThan(1e-6);
      }
    }
  });
  it("투영한 로고의 네 점은 면 안에 있다", () => {
    for (const quad of [PERSPECTIVE, STEEP]) {
      const W = faceAspect(quad, 4 / 3);
      for (const [size, x, y, logo] of grid(SIZES, POSITIONS, POSITIONS, LOGO_ASPECTS)) {
        for (const pt of projectLogo(quad, { size, x, y }, W, logo)) expect(insideConvex(quad, pt)).toBe(true);
      }
    }
  });
  it("크기 100%이고 로고 비율이 면과 같으면 로고가 면을 정확히 덮는다", () => {
    const W = faceAspect(PERSPECTIVE, 4 / 3);
    projectLogo(PERSPECTIVE, { size: 100, x: 50, y: 50 }, W, W).forEach((pt, i) => {
      expect(pt[0]).toBeCloseTo(PERSPECTIVE[i][0], 9);
      expect(pt[1]).toBeCloseTo(PERSPECTIVE[i][1], 9);
    });
  });
});

describe("faceAspect", () => {
  const poses: Pose[] = [
    { yaw: 25, pitch: 10, roll: 3, f: 1.2, t: [0.1, -0.05, 2.4] },
    { yaw: -18, pitch: -14, roll: -5, f: 1.0, t: [-0.15, 0.1, 2.6] },
    { yaw: 12, pitch: 20, roll: 0, f: 1.5, t: [0, 0.05, 3] },
  ];
  it("알려진 카메라로 찍은 직사각형의 종횡비를 5% 이내로 복원한다", () => {
    for (const photoAspect of [4 / 3, 16 / 9]) {
      for (const aspect of [3, 1.5, 0.5]) {
        for (const pose of poses) {
          const quad = cameraQuad(aspect, photoAspect, pose);
          expect(parseQuad(quad).ok).toBe(true);
          expect(Math.abs(faceAspect(quad, photoAspect) / aspect - 1)).toBeLessThan(0.05);
        }
      }
    }
  });
  it("정면에서 찍은 면은 픽셀 기준 가로/세로 비다", () => {
    expect(faceAspect([[10, 20], [70, 20], [70, 50], [10, 50]], 4 / 3)).toBeCloseTo(80 / 30, 9);
    expect(faceAspect([[10, 20], [70, 20], [70, 50], [10, 50]], 9 / 16)).toBeCloseTo((60 * 9) / 16 / 30, 9);
  });
  it("한 방향만 기울어 초점거리를 정할 수 없으면 마주보는 변 길이 평균의 비로 폴백한다", () => {
    const quad: Quad = [[10, 10], [60, 20], [60, 40], [10, 50]];
    const a = 4 / 3;
    const horizontal = Math.hypot(50 * a, 10);
    const expected = (2 * horizontal) / (40 + 20);
    expect(faceAspect(quad, a)).toBeCloseTo(expected, 9);
  });
  it("정면 사각형을 손으로 찍어 생긴 ±0.2% 오차에 흔들리지 않는다", () => {
    let seed = 12345;
    const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4;
    for (let i = 0; i < 500; i++) {
      const quad: Quad = [[10 + jitter(), 20 + jitter()], [70 + jitter(), 20 + jitter()], [70 + jitter(), 50 + jitter()], [10 + jitter(), 50 + jitter()]];
      expect(Math.abs(faceAspect(quad, 4 / 3) / (80 / 30) - 1)).toBeLessThan(0.03);
    }
  });
  it("퇴화·비정상 입력에도 유한한 양수를 돌려준다", () => {
    const degenerate: Quad[] = [
      [[30, 30], [30, 30], [30, 30], [30, 30]],
      [[10, 10], [20, 10], [30, 10], [40, 10]],
      [[10, 10], [60, 10], [60, 10], [10, 10]],
    ];
    for (const q of degenerate) {
      const r = faceAspect(q, 4 / 3);
      expect(Number.isFinite(r) && r > 0).toBe(true);
    }
    const r = faceAspect(PERSPECTIVE, Number.NaN);
    expect(Number.isFinite(r) && r > 0).toBe(true);
  });
});

describe("드래그 (F04-1)", () => {
  it("로고 중심을 포인터로 주면 원래 위치를 복원하고 크기는 유지한다", () => {
    for (const quad of [[[10, 20], [70, 20], [70, 50], [10, 50]] as Quad, PERSPECTIVE, STEEP]) {
      const W = faceAspect(quad, 4 / 3);
      for (const [size, x, y, logo] of grid([10, 37, 64, 99], [0, 13, 50, 87, 100], [0, 13, 50, 87, 100], [6, 0.2])) {
        const p = { size, x, y };
        const pointer = diagonalCenter(projectLogo(quad, p, W, logo));
        expect(placementFromPointer(pointer, quad, p, W, logo)).toEqual(p);
      }
    }
  });
  it("면 밖 포인터는 0 또는 100으로 고정되고 정수다", () => {
    const W = faceAspect(PERSPECTIVE, 4 / 3);
    const p = { size: 40, x: 50, y: 50 };
    expect(placementFromPointer([0, 0], PERSPECTIVE, p, W, 1)).toEqual({ size: 40, x: 0, y: 0 });
    expect(placementFromPointer([100, 100], PERSPECTIVE, p, W, 1)).toEqual({ size: 40, x: 100, y: 100 });
    const q = placementFromPointer([47.3, 51.9], PERSPECTIVE, p, W, 1);
    expect(Number.isInteger(q.x) && Number.isInteger(q.y)).toBe(true);
  });
  it("면의 지평선 너머로 끌어도 반대쪽으로 튀지 않는다", () => {
    const W = faceAspect(STEEP, 1);
    const p = { size: 30, x: 50, y: 50 };
    expect(placementFromPointer([75, 50], STEEP, p, W, 1).x).toBe(100);
    expect(placementFromPointer([98, 50], STEEP, p, W, 1).x).toBe(100);
  });
  it("크기 100%에서는 위치를 바꾸지 않는다", () => {
    const p = { size: 100, x: 20, y: 80 };
    expect(placementFromPointer([10, 10], PERSPECTIVE, p, 1.5, 1)).toEqual(p);
  });
});

describe("방향키·휠·위치 비활성화 (F04-1, F04-2)", () => {
  it("방향키는 1%p씩 움직이고 0~100에서 멈춘다", () => {
    expect(nudge({ size: 64, x: 50, y: 50 }, 1, -1)).toEqual({ size: 64, x: 51, y: 49 });
    expect(nudge({ size: 64, x: 0, y: 100 }, -1, 1)).toEqual({ size: 64, x: 0, y: 100 });
    expect(nudge({ size: 64, x: 100, y: 0 }, 1, -1)).toEqual({ size: 64, x: 100, y: 0 });
  });
  it("크기 100%에서 방향키는 저장된 위치를 바꾸지 않는다", () => {
    expect(nudge({ size: 100, x: 30, y: 60 }, 1, 1)).toEqual({ size: 100, x: 30, y: 60 });
  });
  it("휠은 한 틱에 5%p, 10~100에서 멈추고 위치를 보존한다", () => {
    expect(wheelResize({ size: 64, x: 30, y: 60 }, -100)).toEqual({ size: 69, x: 30, y: 60 });
    expect(wheelResize({ size: 64, x: 30, y: 60 }, 3)).toEqual({ size: 59, x: 30, y: 60 });
    expect(wheelResize({ size: 98, x: 30, y: 60 }, -1)).toEqual({ size: 100, x: 30, y: 60 });
    expect(wheelResize({ size: 12, x: 30, y: 60 }, 1)).toEqual({ size: 10, x: 30, y: 60 });
    expect(wheelResize({ size: 64, x: 30, y: 60 }, 0)).toEqual({ size: 64, x: 30, y: 60 });
  });
  it("크기 100%에서만 위치 조절이 비활성화되고, 줄이면 기존 위치 비율을 다시 쓴다", () => {
    expect(positionDisabled({ size: 100, x: 30, y: 60 })).toBe(true);
    expect(positionDisabled({ size: 99, x: 30, y: 60 })).toBe(false);
    const shrunk = wheelResize({ size: 100, x: 30, y: 60 }, 1);
    expect(shrunk).toEqual({ size: 95, x: 30, y: 60 });
    expect(placementBox(shrunk, 2).left).toBeCloseTo((2 - 1.9) * 0.3, 12);
  });
});

describe("다른 비율의 로고로 교체 (F06)", () => {
  const prev = { faceAspect: 2, p: DEFAULT_PLACEMENT, logoAspect: 6 };
  it("가로로 긴 로고를 세로로 긴 로고로 바꾸면 축소를 알린다", () => {
    expect(logoShrunk(prev, 0.2)).toBe(true);
  });
  it("같은 비율이거나 더 커지면 알리지 않는다", () => {
    expect(logoShrunk(prev, 6)).toBe(false);
    expect(logoShrunk({ ...prev, logoAspect: 0.2 }, 6)).toBe(false);
  });
  it("1% 이하로 줄면 알리지 않고 넘으면 알린다", () => {
    const square = { faceAspect: 2, p: DEFAULT_PLACEMENT, logoAspect: 1 };
    expect(logoShrunk(square, 0.995)).toBe(false);
    expect(logoShrunk(square, 0.98)).toBe(true);
  });
  it("교체해도 로고 중심은 같은 배치 상자의 중심이다", () => {
    const a = logoRectFront(DEFAULT_PLACEMENT, 2, 6);
    const b = logoRectFront(DEFAULT_PLACEMENT, 2, 0.2);
    expect(a.left + a.w / 2).toBeCloseTo(b.left + b.w / 2, 12);
    expect(a.top + a.h / 2).toBeCloseTo(b.top + b.h / 2, 12);
  });
});

describe("순수성", () => {
  it("모든 함수는 입력을 바꾸지 않는다", () => {
    const deepFreeze = <T,>(v: T): T => {
      if (typeof v === "object" && v !== null) Object.values(v).forEach(deepFreeze);
      return Object.freeze(v);
    };
    const quad = deepFreeze<Quad>([[22, 18], [78, 26], [74, 71], [18, 80]]);
    const p = deepFreeze<Placement>({ size: 70, x: 30, y: 60 });
    const snapshot = JSON.stringify([quad, p]);
    const W = faceAspect(quad, 4 / 3);
    homography(quad, W).toFront(40, 40);
    projectLogo(quad, p, W, 2);
    placementFromPointer([40, 40], quad, p, W, 2);
    nudge(p, 1, 1);
    wheelResize(p, -1);
    centerAlign(p);
    logoShrunk({ faceAspect: W, p, logoAspect: 2 }, 0.5);
    expect(JSON.stringify([quad, p])).toBe(snapshot);
  });
});
