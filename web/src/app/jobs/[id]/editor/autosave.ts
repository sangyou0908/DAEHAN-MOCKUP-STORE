// F50 자동 저장. 마지막으로 본 서버 상태 위에 아직 저장되지 않은 편집을 겹쳐 보여 주고,
// 저장은 한 번에 하나씩 보내며 같은 사진·같은 항목은 마지막 값만 보낸다. React와 무관하다.
import type { Placement, Quad } from "../../../../lib/domain/editor-types";
import { settleSlot } from "../../../../lib/domain/logos";
import { CONFLICT, type CutState, type EditorState, type Result } from "../../../../lib/editor/store";

export type Intent =
  | { kind: "plane"; quad: Quad }
  | { kind: "logo"; logoId: string | null }
  | { kind: "placement"; placement: Placement };

export type SaveStatus =
  | { kind: "saved"; at: number | null }
  | { kind: "saving"; at: number | null }
  | { kind: "failed"; error: string; at: number | null };

export interface Snapshot {
  /** 서버 상태에 저장 전 편집(미리보기·대기·전송 중)을 겹친 화면용 상태. */
  state: EditorState;
  status: SaveStatus;
  /** 이탈하면 잃는 변경이 있는지(미리보기, 대기, 전송 중, 실패). */
  dirty: boolean;
}

export interface AutosaveDeps {
  save(cutId: string, baseVersion: number, intent: Intent): Promise<Result<{ cut: CutState }>>;
  reload(): Promise<Result<EditorState>>;
  now(): number;
}

export const MAX_CONFLICT_RETRIES = 3;
export const CONFLICT_GIVE_UP = "다른 곳에서 바뀐 내용과 겹쳐 저장하지 못했어요. 다시 시도해 주세요.";
export const OFFLINE = "연결이 끊겨 저장하지 못했어요. 다시 시도해 주세요.";

interface Entry {
  cutId: string;
  intent: Intent;
  conflicts: number;
}

const keyOf = (cutId: string, kind: Intent["kind"]) => `${cutId}:${kind}`;

function overlay(cut: CutState, intent: Intent, logos: EditorState["logos"]): CutState {
  switch (intent.kind) {
    case "plane":
      // 서버의 savePlane과 같은 규칙으로 대기 사진에 기본 로고를 미리 보여 준다(F34).
      return { ...cut, plane: intent.quad, slot: settleSlot(cut.slot, true, logos) };
    case "logo":
      return { ...cut, slot: intent.logoId ? { kind: "applied", logoId: intent.logoId } : { kind: "cleared" } };
    case "placement":
      return { ...cut, placement: intent.placement };
  }
}

function sameValue(cut: CutState, intent: Intent): boolean {
  switch (intent.kind) {
    case "plane":
      return cut.plane !== null && cut.plane.every((p, i) => p[0] === intent.quad[i][0] && p[1] === intent.quad[i][1]);
    case "logo":
      return intent.logoId === null
        ? cut.slot.kind === "cleared"
        : cut.slot.kind === "applied" && cut.slot.logoId === intent.logoId;
    case "placement": {
      const a = cut.placement, b = intent.placement;
      return a.size === b.size && a.x === b.x && a.y === b.y;
    }
  }
}

export class Autosave {
  private server: EditorState;
  /** 보낼 차례를 기다리는 편집. 키(사진·항목)마다 마지막 값 하나, 삽입 순서대로 보낸다. */
  private queue = new Map<string, Entry>();
  private inflight: Entry | null = null;
  /** 전송과 충돌 뒤 다시 읽기를 한 단계로 묶는다. 그동안 다음 전송을 시작하지 않는다. */
  private busy = false;
  private error: string | null = null;
  private savedAt: number | null = null;
  /** 드래그·슬라이더 조작 중인 배치. 확정 전에는 보내지 않는다. */
  private drafts = new Map<string, Placement>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;

  constructor(initial: EditorState, private deps: AutosaveDeps) {
    this.server = initial;
    this.snapshot = this.build();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  /** 편집을 저장 대기열에 넣는다. 화면에 보이는 확정값과 같으면 보내지 않는다. */
  save = (cutId: string, intent: Intent) => {
    if (intent.kind === "placement") this.dropDraft(cutId);
    const cut = this.committedCut(cutId);
    if (!cut) return;
    if (sameValue(cut, intent)) return this.emit();
    const key = keyOf(cutId, intent.kind);
    this.queue.set(key, { cutId, intent, conflicts: 0 });
    this.error = null;
    this.emit();
    void this.flush();
  };

  /** 배치 미리보기. settleMs를 주면 입력이 그만큼 멈춘 뒤 저장한다(방향키·휠). */
  draft = (cutId: string, placement: Placement, settleMs?: number) => {
    const cut = this.committedCut(cutId);
    if (!cut) return;
    this.clearTimer(cutId);
    if (sameValue(cut, { kind: "placement", placement })) this.drafts.delete(cutId);
    else this.drafts.set(cutId, placement);
    if (settleMs !== undefined && this.drafts.has(cutId))
      this.timers.set(cutId, setTimeout(() => this.commit(cutId), settleMs));
    this.emit();
  };

  /** 미리보기 중인 배치를 저장한다(슬라이더·드래그를 놓을 때). */
  commit = (cutId: string) => {
    const p = this.drafts.get(cutId);
    if (p) this.save(cutId, { kind: "placement", placement: p });
    else this.clearTimer(cutId);
  };

  retry = () => {
    this.error = null;
    this.emit();
    void this.flush();
  };

  /** 서버 상태를 다시 읽어 반영한다(로고 등록·삭제 뒤). */
  reload = async (): Promise<Result<EditorState>> => {
    let r: Result<EditorState>;
    try {
      r = await this.deps.reload();
    } catch {
      return { ok: false, error: OFFLINE };
    }
    if (r.ok) {
      this.absorb(r);
      this.emit();
    }
    return r;
  };

  private async flush(): Promise<void> {
    if (this.busy || this.error) return;
    const first = this.queue.entries().next();
    if (first.done) return this.emit();
    const [key, entry] = first.value;
    const base = this.server.cuts.find((c) => c.id === entry.cutId);
    this.queue.delete(key);
    if (!base) return this.flush();

    this.busy = true;
    this.inflight = entry;
    this.emit();
    let r: Result<{ cut: CutState }>;
    try {
      r = await this.deps.save(entry.cutId, base.version, entry.intent);
    } catch {
      r = { ok: false, error: OFFLINE };
    }
    this.inflight = null;

    if (r.ok) {
      this.absorbCut(r.cut);
      this.savedAt = this.deps.now();
    } else if (r.error === CONFLICT && entry.conflicts < MAX_CONFLICT_RETRIES) {
      this.requeue(key, { ...entry, conflicts: entry.conflicts + 1 });
      this.emit();
      const fresh = await this.deps.reload().catch((): Result<EditorState> => ({ ok: false, error: OFFLINE }));
      if (fresh.ok) this.absorb(fresh);
      else this.error = fresh.error;
    } else {
      // 다시 시도는 새 시도다. 충돌 횟수를 처음부터 센다.
      this.requeue(key, { ...entry, conflicts: 0 });
      this.error = r.error === CONFLICT ? CONFLICT_GIVE_UP : r.error;
    }
    this.busy = false;
    this.emit();
    return this.flush();
  }

  /** 실패한 편집을 맨 앞에 되돌린다. 그사이 같은 항목을 다시 편집했으면 새 값이 이긴다. */
  private requeue(key: string, entry: Entry) {
    if (this.queue.has(key)) return;
    this.queue = new Map([[key, entry], ...this.queue]);
  }

  /** version은 늘기만 한다. 더 낮은 version의 응답은 최신 상태를 덮지 못한다. */
  private absorbCut(cut: CutState) {
    this.server = {
      ...this.server,
      cuts: this.server.cuts.map((c) => (c.id === cut.id && cut.version >= c.version ? cut : c)),
    };
  }

  private absorb(next: EditorState) {
    const known = new Map(this.server.cuts.map((c) => [c.id, c]));
    const cuts = next.cuts.map((c) => {
      const k = known.get(c.id);
      return k && k.version > c.version ? k : c;
    });
    const ids = new Set(cuts.map((c) => c.id));
    for (const [key, e] of this.queue) if (!ids.has(e.cutId)) this.queue.delete(key);
    for (const id of this.drafts.keys()) if (!ids.has(id)) this.dropDraft(id);
    this.server = { ...next, cuts };
  }

  private committedCut(cutId: string): CutState | undefined {
    const cut = this.server.cuts.find((c) => c.id === cutId);
    if (!cut) return undefined;
    const pending = [this.inflight, ...this.queue.values()].filter((e): e is Entry => e?.cutId === cutId);
    return pending.reduce((c, e) => overlay(c, e.intent, this.server.logos), cut);
  }

  private dropDraft(cutId: string) {
    this.clearTimer(cutId);
    this.drafts.delete(cutId);
  }

  private clearTimer(cutId: string) {
    clearTimeout(this.timers.get(cutId));
    this.timers.delete(cutId);
  }

  private build(): Snapshot {
    const cuts = this.server.cuts.map((c) => {
      const committed = this.committedCut(c.id)!;
      const d = this.drafts.get(c.id);
      return d ? { ...committed, placement: d } : committed;
    });
    const unsaved = this.busy || this.queue.size > 0 || this.drafts.size > 0;
    const status: SaveStatus = this.error
      ? { kind: "failed", error: this.error, at: this.savedAt }
      : { kind: unsaved ? "saving" : "saved", at: this.savedAt };
    return { state: { ...this.server, cuts }, status, dirty: unsaved || this.error !== null };
  }

  private emit() {
    this.snapshot = this.build();
    for (const fn of this.listeners) fn();
  }
}
