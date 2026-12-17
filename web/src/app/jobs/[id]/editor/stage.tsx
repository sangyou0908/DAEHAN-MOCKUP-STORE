"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { MockScene, PHOTO_ASPECT } from "@/components/mock-scene";
import type { Placement, Pt, Quad } from "@/lib/domain/editor-types";
import {
  faceAspect, homography, logoRectFront, nudge, placementFromPointer, positionDisabled, projectLogo, wheelResize,
} from "@/lib/domain/geometry";
import { quadTransform } from "./perspective";

const WHEEL_TICK = 100; // 마우스 휠 한 칸의 deltaY(px). 트랙패드의 잔 이동은 이만큼 쌓여야 한 칸이다.
const SETTLE_MS = 300;

export interface StageLogo {
  url: string;
  name: string;
  aspect: number;
}

interface Props {
  target: string;
  /** 확정된 면(보기) 또는 지정 중인 면의 후보. */
  quad: Quad | null;
  /** 면 지정 중이면 찍은 점들, 보기면 null. */
  points: Pt[] | null;
  /** 면 다시 지정 중에 참고로 보여 줄 기존 면. */
  previous: Quad | null;
  placement: Placement;
  logo: StageLogo | null;
  /** 배치 조작(드래그·방향키·휠) 가능 여부. */
  canPlace: boolean;
  onPoint(p: Pt): void;
  onKeyPoint(): void;
  onMovePoint(dx: number, dy: number): void;
  onUndoPoint(): void;
  onDraft(p: Placement, settleMs?: number): void;
  onCommit(): void;
}

const pct = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
const toPoints = (q: readonly Pt[]) => q.map(([x, y]) => `${x},${y}`).join(" ");

export function Stage(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ offset: Pt } | null>(null);
  const wheel = useRef(0);
  const editing = p.points !== null;
  const fa = p.quad ? faceAspect(p.quad, PHOTO_ASPECT) : 1;

  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (!p.canPlace) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 800 : e.deltaY;
    if (Math.sign(dy) !== Math.sign(wheel.current)) wheel.current = 0;
    wheel.current += dy;
    if (Math.abs(wheel.current) < WHEEL_TICK) return;
    wheel.current = 0;
    p.onDraft(wheelResize(p.placement, dy), SETTLE_MS);
  });
  useEffect(() => {
    const el = ref.current!;
    const h = (e: WheelEvent) => onWheel(e);
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  const pointerPct = (e: PointerEvent): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return [pct(((e.clientX - r.left) / r.width) * 100), pct(((e.clientY - r.top) / r.height) * 100)];
  };

  function grab(e: PointerEvent) {
    if (!p.canPlace || !p.quad || !p.logo || positionDisabled(p.placement) || e.button !== 0) return;
    e.stopPropagation();
    ref.current!.setPointerCapture(e.pointerId);
    const h = homography(p.quad, fa);
    const r = logoRectFront(p.placement, fa, p.logo.aspect);
    const [u, v] = h.toFront(...pointerPct(e));
    drag.current = { offset: [r.left + r.w / 2 - u, r.top + r.h / 2 - v] };
  }

  function move(e: PointerEvent) {
    if (!drag.current || !p.quad || !p.logo) return;
    const h = homography(p.quad, fa);
    const [u, v] = h.toFront(...pointerPct(e));
    const center = h.toPhoto(u + drag.current.offset[0], v + drag.current.offset[1]);
    p.onDraft(placementFromPointer(center, p.quad, p.placement, fa, p.logo.aspect));
  }

  function release() {
    if (!drag.current) return;
    drag.current = null;
    p.onCommit();
  }

  function down(e: PointerEvent) {
    if (editing && e.button === 0 && p.points!.length < 4) p.onPoint(pointerPct(e));
  }

  function key(e: KeyboardEvent) {
    const arrows: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = arrows[e.key];
    if (editing) {
      if (dir && p.points!.length) {
        const step = e.shiftKey ? 2.5 : 0.25;
        p.onMovePoint(dir[0] * step, dir[1] * step);
      } else if (e.key === "Enter" || e.key === " ") p.onKeyPoint();
      else if (e.key === "Backspace" || e.key === "Delete") p.onUndoPoint();
      else return;
    } else if (dir && p.canPlace) {
      p.onDraft(nudge(p.placement, dir[0], dir[1]), SETTLE_MS);
    } else return;
    e.preventDefault();
  }

  const grid = editing && p.quad ? gridLines(p.quad, fa) : [];

  return (
    <div
      ref={ref}
      role="application"
      aria-label={editing
        ? "합성 면 지정 영역. 클릭하거나 Enter로 점을 찍고, 방향키로 마지막 점을 옮기고, Backspace로 한 점을 취소해요."
        : "로고 배치 영역. 로고를 끌거나 방향키로 옮기고, 휠로 크기를 바꿔요."}
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={key}
      style={{ aspectRatio: PHOTO_ASPECT }}
      className={`relative w-full touch-none select-none overflow-hidden rounded-[14px] bg-soft ${editing ? "cursor-crosshair" : ""}`}
    >
      <MockScene target={p.target} className="absolute inset-0 h-full w-full" />
      {p.quad && p.logo && size && (
        <LogoLayer quad={p.quad} placement={p.placement} fa={fa} logo={p.logo} size={size}
          draggable={p.canPlace && !positionDisabled(p.placement)} onGrab={grab} />
      )}
      {editing && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
          {p.previous && (
            <polygon points={toPoints(p.previous)} fill="none" stroke="#fff" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          )}
          {p.points!.length > 1 && (
            <polygon points={toPoints(p.points!)} fill="var(--accent)" fillOpacity={p.quad ? 0.12 : 0.2}
              stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          )}
          {grid.map(([a, b], i) => (
            <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#fff" strokeOpacity={0.9} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      )}
      {editing && p.points!.map(([x, y], i) => (
        <span key={i} aria-hidden style={{ left: `${x}%`, top: `${y}%` }}
          className={`pointer-events-none absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-[11px] font-bold text-white ${i === p.points!.length - 1 ? "ring-4 ring-white/80" : ""}`}>
          {i + 1}
        </span>
      ))}
    </div>
  );
}

/** F19 격자: 정면 기준 4등분 선을 면의 원근에 맞춰 그린다. */
function gridLines(quad: Quad, fa: number): [Pt, Pt][] {
  const { toPhoto } = homography(quad, fa);
  return [1, 2, 3].flatMap((k): [Pt, Pt][] => [
    [toPhoto((fa * k) / 4, 0), toPhoto((fa * k) / 4, 1)],
    [toPhoto(0, k / 4), toPhoto(fa, k / 4)],
  ]);
}

function LogoLayer({ quad, placement, fa, logo, size, draggable, onGrab }: {
  quad: Quad; placement: Placement; fa: number; logo: StageLogo; size: { w: number; h: number };
  draggable: boolean; onGrab(e: PointerEvent): void;
}) {
  const px = ([x, y]: Pt): Pt => [(x / 100) * size.w, (y / 100) * size.h];
  const [a, b, c, d] = projectLogo(quad, placement, fa, logo.aspect);
  const corners: Quad = [px(a), px(b), px(c), px(d)];
  const edge = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  // 화면 크기와 비슷한 원본 상자에서 변환해야 3D 변환 뒤에도 흐려지지 않는다.
  const w = Math.max(edge(corners[0], corners[1]), edge(corners[3], corners[2]), 1);
  const h = w / logo.aspect;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 서명 URL과 matrix3d 원근 변환이라 next/image를 쓰지 않는다
    <img
      src={logo.url}
      alt={`적용한 로고: ${logo.name}`}
      draggable={false}
      onPointerDown={onGrab}
      style={{ width: w, height: h, transform: quadTransform(corners, w, h) }}
      className={`absolute left-0 top-0 max-w-none origin-top-left ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
    />
  );
}
