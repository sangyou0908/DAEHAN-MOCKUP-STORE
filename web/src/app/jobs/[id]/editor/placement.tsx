"use client";

import { useEffect, useEffectEvent, useId, useRef } from "react";
import { Line } from "@/components/ui";
import { SIZE_MAX, SIZE_MIN, type Placement } from "@/lib/domain/editor-types";
import { centerAlign, positionDisabled, resetPlacement } from "@/lib/domain/geometry";

const SLIDERS = [
  { key: "size", label: "크기", min: SIZE_MIN, max: SIZE_MAX },
  { key: "x", label: "가로 위치", min: 0, max: 100 },
  { key: "y", label: "세로 위치", min: 0, max: 100 },
] as const;

/** F04: 크기·가로·세로 슬라이더와 정렬 버튼. 조작 중에는 미리보기만, 놓을 때 저장한다. */
export function PlacementControls({ placement, disabled, onDraft, onCommit, onSave }: {
  placement: Placement;
  disabled: boolean;
  onDraft(p: Placement): void;
  onCommit(): void;
  onSave(p: Placement): void;
}) {
  const locked = positionDisabled(placement);
  return (
    <div className="grid gap-3">
      {SLIDERS.map((s) => (
        <Slider key={s.key} label={s.label} min={s.min} max={s.max} value={placement[s.key]}
          disabled={disabled || (s.key !== "size" && locked)}
          onInput={(v) => onDraft({ ...placement, [s.key]: v })} onCommit={onCommit} />
      ))}
      <small className="text-muted">
        {locked && !disabled ? "크기 100%에서는 움직일 여유가 없어 위치를 바꿀 수 없어요." : "로고를 끌거나 방향키로 옮기고, 휠로 크기를 바꿔요."}
      </small>
      <div className="flex flex-wrap gap-2">
        <Line disabled={disabled} onClick={() => onSave(centerAlign(placement))}>중앙 정렬</Line>
        <Line disabled={disabled} onClick={() => onSave(resetPlacement())}>배치 초기화</Line>
      </div>
    </div>
  );
}

function Slider({ label, min, max, value, disabled, onInput, onCommit }: {
  label: string; min: number; max: number; value: number; disabled: boolean;
  onInput(v: number): void; onCommit(): void;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const commit = useEffectEvent(() => onCommit());
  // React의 onChange는 input 이벤트라 드래그 중에도 불린다. 놓을 때 한 번 오는 네이티브 change에서 저장한다.
  useEffect(() => {
    const el = ref.current!;
    const h = () => commit();
    el.addEventListener("change", h);
    return () => el.removeEventListener("change", h);
  }, []);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className={`font-semibold tabular-nums ${disabled ? "text-muted" : "text-accent"}`}>{value}%</output>
      </div>
      <input ref={ref} id={id} type="range" min={min} max={max} step={1} value={value} disabled={disabled}
        aria-valuetext={`${value}%`} onChange={(e) => onInput(Number(e.target.value))} onBlur={onCommit}
        className="mt-1 w-full accent-[var(--accent)] disabled:cursor-default disabled:opacity-40" />
    </div>
  );
}
