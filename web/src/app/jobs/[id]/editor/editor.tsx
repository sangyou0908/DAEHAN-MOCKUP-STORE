"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { MockScene, PHOTO_ASPECT } from "@/components/mock-scene";
import { Cta, Line } from "@/components/ui";
import { parseQuad, type Placement, type Pt } from "@/lib/domain/editor-types";
import { faceAspect, logoShrunk } from "@/lib/domain/geometry";
import type { CutState, EditorState } from "@/lib/editor/store";
import type { Autosave, SaveStatus } from "./autosave";
import { LogoPanel } from "./logo-panel";
import { PlacementControls } from "./placement";
import { Stage, type StageLogo } from "./stage";
import { useAutosave } from "./use-autosave";

const CORNERS = ["좌상단", "우상단", "우하단", "좌하단"];
/** 키보드로 점을 찍을 때의 시작 위치. 그대로 확정해도 올바른 면이 된다. */
const KEY_POINTS: Pt[] = [[30, 30], [70, 30], [70, 70], [30, 70]];
const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;

interface Props {
  initial: EditorState;
  jobName: string;
  statusLabel: string;
  userId: string;
  /** 작업 조건과 이름 변경·삭제. 서버에서 그린다. */
  details: ReactNode;
}

/** U08 사진 편집. 서버 상태와 저장은 useAutosave가, 화면 전용 상태는 각 컴포넌트가 가진다. */
export function Editor({ initial, jobName, statusLabel, userId, details }: Props) {
  const { state, status, dirty, store } = useAutosave(initial);
  const [activeId, setActiveId] = useState(initial.cuts[0]?.id);
  const [aspects, setAspects] = useState<Record<string, number | null>>({});
  const cut = state.cuts.find((c) => c.id === activeId) ?? state.cuts[0];

  return (
    <section className="pt-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/jobs" className="rounded-lg px-3 py-2 text-muted hover:bg-soft"
          onClick={(e) => {
            if (dirty && !window.confirm("아직 저장되지 않은 변경이 있어요. 이 화면을 나갈까요?")) e.preventDefault();
          }}>
          내 작업
        </Link>
        <h1 className="text-[22px] font-semibold">{jobName}</h1>
        <small className="text-muted">{statusLabel}</small>
        <SaveIndicator status={status} onRetry={store.retry} />
      </div>
      {cut ? (
        <CutWorkspace key={cut.id} cut={cut} state={state} store={store} userId={userId} aspects={aspects}
          onAspect={(id, a) => setAspects((m) => (m[id] === a ? m : { ...m, [id]: a }))}
          onSwitch={(id) => {
            store.commit(cut.id);
            setActiveId(id);
          }}
          details={details} />
      ) : (
        <p role="alert" className="mt-5 text-accent">편집할 사진을 찾을 수 없어요.</p>
      )}
    </section>
  );
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry(): void }) {
  if (status.kind === "failed")
    return (
      <span role="alert" className="flex flex-wrap items-center gap-2 text-sm text-accent">
        저장 실패 · {status.error}
        <button type="button" onClick={onRetry}
          className="min-h-9 rounded-lg border border-accent px-3 font-semibold hover:bg-soft">다시 시도</button>
      </span>
    );
  const at = status.at === null ? null : new Date(status.at).toLocaleTimeString("ko-KR");
  return (
    <small role="status" className="text-muted">
      {status.kind === "saving" ? "저장 중…" : at ? `저장됨 · ${at}` : "변경하면 자동으로 저장돼요"}
    </small>
  );
}

function CutWorkspace({ cut, state, store, userId, aspects, onAspect, onSwitch, details }: {
  cut: CutState;
  state: EditorState;
  store: Autosave;
  userId: string;
  aspects: Record<string, number | null>;
  onAspect(id: string, aspect: number | null): void;
  onSwitch(id: string): void;
  details: ReactNode;
}) {
  // null이면 보기, 배열이면 면을 지정하는 중. 면이 없는 사진은 늘 지정 중이다.
  const [points, setPoints] = useState<Pt[] | null>(cut.plane ? null : []);
  const [notice, setNotice] = useState<string | null>(null);
  const editing = points !== null || !cut.plane;
  const pts = points ?? [];
  const parsed = parseQuad(pts);
  const candidate = pts.length === 4 && parsed.ok ? parsed.quad : null;
  const quad = editing ? candidate : cut.plane;

  const appliedId = cut.slot.kind === "applied" ? cut.slot.logoId : null;
  const logo = state.logos.find((l) => l.id === appliedId);
  // number: 비율을 앎, undefined: 불러오는 중, null: 불러오지 못함
  const aspect = logo ? (logo.url ? aspects[logo.id] : null) : undefined;
  const stageLogo: StageLogo | null = logo?.url && typeof aspect === "number" ? { url: logo.url, name: logo.name, aspect } : null;
  const canPlace = !editing && stageLogo !== null;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const edit = (f: (p: Pt[]) => Pt[]) => setPoints((s) => f(s ?? []));
  const addPoint = (p: Pt) => edit((s) => (s.length < 4 ? [...s, p] : s));
  const movePoint = (dx: number, dy: number) =>
    edit((s) => (s.length ? [...s.slice(0, -1), [round(s[s.length - 1][0] + dx), round(s[s.length - 1][1] + dy)]] : s));

  function confirmPlane() {
    if (!candidate) return;
    store.save(cut.id, { kind: "plane", quad: candidate });
    setPoints(null);
  }

  function selectLogo(id: string | null) {
    const prev = logo && aspects[logo.id], next = id && aspects[id];
    // F06: 같은 배치 상자에 다른 비율의 로고를 넣어 작아지면 알린다.
    if (cut.plane && typeof prev === "number" && typeof next === "number" && id !== logo?.id &&
      logoShrunk({ faceAspect: faceAspect(cut.plane, PHOTO_ASPECT), p: cut.placement, logoAspect: prev }, next))
      setNotice("새 로고가 상자 안에 맞춰져 작아졌어요.");
    store.save(cut.id, { kind: "logo", logoId: id });
  }

  const placementHint = editing
    ? "면을 확정하면 배치를 조절할 수 있어요."
    : !logo
      ? "로고를 고르면 크기와 위치를 조절할 수 있어요."
      : aspect === undefined
        ? "로고를 불러오는 중이에요…"
        : null;

  return (
    // 좁은 화면: 사진 → 편집 패널 → 작업 정보. 넓은 화면: 왼쪽에 사진과 작업 정보, 오른쪽에 패널.
    <div className="mt-5 grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_340px] md:grid-rows-[auto_auto_1fr]">
      <div className="grid min-w-0 content-start gap-4">
        <div className="rounded-[18px] border border-line bg-surface p-3 sm:p-6">
          <Stage target={cut.target} quad={quad} points={editing ? pts : null} previous={editing ? cut.plane : null}
            placement={cut.placement} logo={stageLogo} canPlace={canPlace}
            onPoint={addPoint}
            onKeyPoint={() => addPoint(KEY_POINTS[Math.min(pts.length, 3)])}
            onMovePoint={movePoint}
            onUndoPoint={() => edit((s) => s.slice(0, -1))}
            onDraft={(p: Placement, settleMs?: number) => store.draft(cut.id, p, settleMs)}
            onCommit={() => store.commit(cut.id)} />
          {notice && <p role="status" className="mt-3 text-sm font-semibold text-accent">{notice}</p>}
        </div>
        {state.cuts.length > 1 && (
          <div className="flex flex-wrap gap-2" aria-label="사진 목록">
            {state.cuts.map((c, i) => (
              <button key={c.id} type="button" aria-current={c.id === cut.id} onClick={() => onSwitch(c.id)}
                className={`flex items-center gap-2 rounded-xl border p-1.5 pr-3 text-sm ${c.id === cut.id ? "border-accent bg-soft" : "border-line bg-surface"}`}>
                <MockScene target={c.target} className="h-9 w-12 rounded-md" />
                {i + 1} · {c.target}
              </button>
            ))}
          </div>
        )}
      </div>

      <aside className="grid min-w-0 content-start gap-5 rounded-[18px] border border-line bg-surface p-6 md:col-start-2 md:row-span-3 md:row-start-1">
        <h2 className="text-[22px] font-semibold">{cut.target}</h2>

        {editing ? (
          <div className="grid gap-3">
            <p role="status">
              {pts.length < 4
                ? `${CORNERS[pts.length]}을 찍어 주세요. 좌상단부터 시계 방향이에요. (${pts.length} / 4)`
                : "네 점을 모두 찍었어요. 면과 격자를 확인하고 확정해 주세요."}
              {pts.length > 0 && (
                <small className="block text-muted">
                  {pts.length}번 점 · 가로 {pts[pts.length - 1][0]}% · 세로 {pts[pts.length - 1][1]}%
                </small>
              )}
            </p>
            <small className="text-muted">
              방향키로 마지막 점을 0.25%씩, Shift와 함께 누르면 2.5%씩 옮겨요. 키보드만 쓸 때는 사진을 선택하고 Enter로 점을 찍어요.
            </small>
            {pts.length === 4 && !parsed.ok && <p role="alert" className="text-accent">{parsed.error}</p>}
            <div className="flex flex-wrap gap-2">
              <Line disabled={!pts.length} onClick={() => edit((s) => s.slice(0, -1))}>한 점 취소</Line>
              <Cta disabled={!candidate} onClick={confirmPlane}>면 확정</Cta>
              {cut.plane && <Line onClick={() => setPoints(null)}>취소</Line>}
            </div>
          </div>
        ) : (
          <div className="grid gap-1">
            <Line className="justify-self-start" onClick={() => {
              store.commit(cut.id);
              setPoints([]);
            }}>면 다시 지정</Line>
            <small className="text-muted">다시 지정해도 고른 로고와 배치는 그대로예요.</small>
          </div>
        )}

        <hr className="border-line" />
        <LogoPanel jobId={state.job.id} userId={userId} logos={state.logos} cuts={state.cuts} slot={cut.slot}
          onSelect={selectLogo} onAspect={onAspect} reload={store.reload} />

        <hr className="border-line" />
        <section aria-labelledby="placement-h" className="grid gap-3">
          <h3 id="placement-h" className="text-[17px] font-semibold">배치</h3>
          {placementHint && <p role="status" className="text-sm text-muted">{placementHint}</p>}
          {aspect === null && (
            <p role="alert" className="text-sm text-accent">로고 이미지를 불러오지 못했어요. 새로고침해 주세요.</p>
          )}
          <PlacementControls placement={cut.placement} disabled={!canPlace}
            onDraft={(p) => store.draft(cut.id, p)} onCommit={() => store.commit(cut.id)}
            onSave={(p) => store.save(cut.id, { kind: "placement", placement: p })} />
        </section>
      </aside>

      <div className="min-w-0 rounded-[18px] border border-line bg-surface p-5 md:col-start-1 md:row-start-2">{details}</div>
    </div>
  );
}
