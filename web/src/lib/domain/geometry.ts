// 로고 합성 편집기의 순수 기하(F04·F06·F08). 정면 면은 너비 faceAspect, 높이 1인 직사각형이다.

import { DEFAULT_PLACEMENT, SIZE_MAX, SIZE_MIN, type Placement, type Pt, type Quad } from "./editor-types";

export interface Rect {
  left: number;
  top: number;
  w: number;
  h: number;
}

type Vec3 = readonly [number, number, number];
type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

const WHEEL_STEP = 5;
const SHRINK_TOLERANCE = 0.99;
const FOCAL_RANGE = [0.1, 4] as const; // 사진 긴 변 = 1(35mm 환산 약 4~144mm). 밖이면 원근 단서가 손 오차에 묻힌 것으로 본다
const ASPECT_RANGE = [0.05, 20] as const;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 면 네 점과 사진 가로세로비로 실제 면의 가로/세로 비를 추정한다. */
export function faceAspect(quad: Quad, photoAspect: number): number {
  const long = Math.max(photoAspect, 1);
  const [tl, tr, br, bl] = quad.map(([x, y]): Vec3 => [((x / 100 - 0.5) * photoAspect) / long, (y / 100 - 0.5) / long, 1]);

  // Zhang & He(2007): 주점이 사진 중심·정사각 픽셀이면 한 사각형에서 초점거리와 종횡비가 정해진다.
  const k2 = dot3(cross3(tl, br), bl) / dot3(cross3(tr, br), bl);
  const k3 = dot3(cross3(tl, br), tr) / dot3(cross3(bl, br), tr);
  const n2: Vec3 = [k2 * tr[0] - tl[0], k2 * tr[1] - tl[1], k2 - 1];
  const n3: Vec3 = [k3 * bl[0] - tl[0], k3 * bl[1] - tl[1], k3 - 1];
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  const f = Math.sqrt(f2);
  if (f >= FOCAL_RANGE[0] && f <= FOCAL_RANGE[1]) {
    const r = Math.sqrt((n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2) / (n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2));
    if (r >= ASPECT_RANGE[0] && r <= ASPECT_RANGE[1]) return r;
  }

  const r = (dist(tl, tr) + dist(bl, br)) / (dist(tl, bl) + dist(tr, br));
  return Number.isFinite(r) && r > 0 ? r : 1;
}

/** 원본 비율을 유지해 상자 안에 들어가는 가장 큰 크기(contain). */
export function fitInBox(boxW: number, boxH: number, logoAspect: number): { w: number; h: number } {
  return logoAspect >= boxW / boxH ? { w: boxW, h: boxW / logoAspect } : { w: boxH * logoAspect, h: boxH };
}

/** F04: 정면 좌표의 배치 상자. 상자 좌상단 = 남은 이동 거리 × 위치 비율. */
export function placementBox(p: Placement, faceAspect: number): Rect {
  const s = p.size / 100;
  const w = faceAspect * s;
  return { left: (faceAspect - w) * (p.x / 100), top: (1 - s) * (p.y / 100), w, h: s };
}

/** 배치 상자 중앙에 contain으로 놓인 로고의 정면 좌표. */
export function logoRectFront(p: Placement, faceAspect: number, logoAspect: number): Rect {
  const box = placementBox(p, faceAspect);
  const { w, h } = fitInBox(box.w, box.h, logoAspect);
  return { left: box.left + (box.w - w) / 2, top: box.top + (box.h - h) / 2, w, h };
}

// Heckbert의 정사각형→사각형 사영을 정면 너비로 정규화한 3×3 행렬.
function frontToPhoto(quad: Quad, faceAspect: number): Mat3 {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const W = faceAspect;
  return [(x1 - x0 + g * x1) / W, x3 - x0 + h * x3, x0, (y1 - y0 + g * y1) / W, y3 - y0 + h * y3, y0, g / W, h, 1];
}

function invert(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
}

const apply = (m: Mat3, x: number, y: number): Vec3 => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5], m[6] * x + m[7] * y + m[8]];

/** 정면 좌표(u∈[0,W], v∈[0,1]) ↔ 사진 퍼센트 좌표. */
export function homography(quad: Quad, faceAspect: number): { toPhoto(u: number, v: number): Pt; toFront(x: number, y: number): Pt } {
  const m = frontToPhoto(quad, faceAspect);
  const inv = invert(m);
  const project = (t: Mat3, a: number, b: number): Pt => {
    const [X, Y, Z] = apply(t, a, b);
    return [X / Z, Y / Z];
  };
  return { toPhoto: (u, v) => project(m, u, v), toFront: (x, y) => project(inv, x, y) };
}

/** 로고 네 모서리의 사진 퍼센트 좌표(좌상·우상·우하·좌하). 미리보기와 PNG·PSD 출력이 함께 쓴다. */
export function projectLogo(quad: Quad, p: Placement, faceAspect: number, logoAspect: number): Quad {
  const { left, top, w, h } = logoRectFront(p, faceAspect, logoAspect);
  const { toPhoto } = homography(quad, faceAspect);
  return [toPhoto(left, top), toPhoto(left + w, top), toPhoto(left + w, top + h), toPhoto(left, top + h)];
}

export function positionDisabled(p: Placement): boolean {
  return p.size >= SIZE_MAX;
}

/** 드래그: 포인터가 로고 중심이 되도록 위치를 정한다. 로고는 상자 중앙에 있으므로 비율과 무관하다. */
export function placementFromPointer(pointer: Pt, quad: Quad, p: Placement, faceAspect: number, logoAspect: number): Placement {
  void logoAspect;
  if (positionDisabled(p)) return { ...p };
  const [U, V, w] = apply(invert(frontToPhoto(quad, faceAspect)), pointer[0], pointer[1]);
  // w = 1/(사영 깊이)라 면 쪽에서는 양수다. 지평선 너머(w≤0)는 그 방향의 무한원점으로 보낸다.
  const along = (n: number) => (w > 0 ? n / w : n === 0 ? 0 : n * Infinity);
  const box = placementBox(p, faceAspect);
  const ratio = (center: number, free: number, span: number) => Math.round(clamp(((center - span / 2) / free) * 100, 0, 100));
  return { size: p.size, x: ratio(along(U), faceAspect - box.w, box.w), y: ratio(along(V), 1 - box.h, box.h) };
}

/** 방향키 이동. 크기 100%에서는 위치 값을 보존한다. */
export function nudge(p: Placement, dx: number, dy: number): Placement {
  if (positionDisabled(p)) return { ...p };
  return { size: p.size, x: Math.round(clamp(p.x + dx, 0, 100)), y: Math.round(clamp(p.y + dy, 0, 100)) };
}

/** 휠 한 틱마다 5%p. 위로 굴리면(deltaY<0) 확대. */
export function wheelResize(p: Placement, deltaY: number): Placement {
  return { ...p, size: clamp(p.size - Math.sign(deltaY) * WHEEL_STEP, SIZE_MIN, SIZE_MAX) };
}

export function centerAlign(p: Placement): Placement {
  return { size: p.size, x: 50, y: 50 };
}

export function resetPlacement(): Placement {
  return { ...DEFAULT_PLACEMENT };
}

/** F06: 같은 배치 상자에서 새 비율의 로고 면적이 1% 넘게 줄었는지. */
export function logoShrunk(prev: { faceAspect: number; p: Placement; logoAspect: number }, nextLogoAspect: number): boolean {
  const box = placementBox(prev.p, prev.faceAspect);
  const area = (aspect: number) => {
    const { w, h } = fitInBox(box.w, box.h, aspect);
    return w * h;
  };
  return area(nextLogoAspect) < area(prev.logoAspect) * SHRINK_TOLERANCE;
}
