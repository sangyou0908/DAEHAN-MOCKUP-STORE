import { afterEach, describe, expect, it, vi } from "vitest";
import type { Quad } from "../../../../lib/domain/editor-types";
import { CONFLICT, type CutState, type EditorState, type Result } from "../../../../lib/editor/store";
import { Autosave, CONFLICT_GIVE_UP, OFFLINE, type Intent } from "./autosave";

const CUT = "11111111-1111-4111-8111-111111111111";
const LOGO = "22222222-2222-4222-8222-222222222222";
const QUAD: Quad = [[20, 20], [80, 22], [78, 70], [22, 72]];

type SaveResult = Result<{ cut: CutState }>;

function cut(over: Partial<CutState> = {}): CutState {
  return {
    id: CUT, jobId: "job", target: "정면 간판", backgroundPath: null, plane: QUAD,
    slot: { kind: "applied", logoId: LOGO }, placement: { size: 64, x: 50, y: 50 }, version: 1, ...over,
  };
}

function state(c: CutState = cut()): EditorState {
  return {
    job: { id: "job", name: "작업", status: "reviewing", conditions: {} },
    cuts: [c],
    logos: [{ id: LOGO, position: 1, name: "로고.png", storagePath: "u/job/a.png", tags: [], url: "https://x/a.png" }],
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** 서버 흉내: 호출마다 응답을 직접 정한다. calls에 실제로 받은 요청이 남는다. */
function fakeServer(initial = state()) {
  const calls: { version: number; intent: Intent; reply: ReturnType<typeof deferred<SaveResult>> }[] = [];
  const reloads: ReturnType<typeof deferred<Result<EditorState>>>[] = [];
  const store = new Autosave(initial, {
    save: (_cutId, version, intent) => {
      const reply = deferred<SaveResult>();
      calls.push({ version, intent, reply });
      return reply.promise;
    },
    reload: () => {
      const d = deferred<Result<EditorState>>();
      reloads.push(d);
      return d.promise;
    },
    now: () => 1_700_000_000_000,
  });
  return { store, calls, reloads };
}

const place = (size: number, x = 50, y = 50): Intent => ({ kind: "placement", placement: { size, x, y } });
const shown = (s: Autosave) => s.getSnapshot().state.cuts[0];
const ok = (c: CutState): SaveResult => ({ ok: true, cut: c });
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => vi.useRealTimers());

describe("Autosave: 직렬 전송", () => {
  it("한 번에 하나만 보내고, 다음 요청은 앞 응답의 version으로 보낸다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(70));
    store.save(CUT, { kind: "logo", logoId: null });
    expect(calls).toHaveLength(1);
    expect(calls[0].version).toBe(1);

    calls[0].reply.resolve(ok(cut({ placement: { size: 70, x: 50, y: 50 }, version: 2 })));
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ version: 2, intent: { kind: "logo", logoId: null } });
  });

  it("전송 중에 같은 항목을 여러 번 바꾸면 마지막 값 하나만 보낸다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(70));
    store.save(CUT, place(71));
    store.save(CUT, place(72));
    store.save(CUT, place(73));
    calls[0].reply.resolve(ok(cut({ placement: { size: 70, x: 50, y: 50 }, version: 2 })));
    await tick();
    expect(calls.map((c) => c.intent)).toEqual([place(70), place(73)]);
  });

  it("화면의 확정값과 같은 편집은 보내지 않는다", () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(64));
    store.save(CUT, { kind: "logo", logoId: LOGO });
    store.save(CUT, { kind: "plane", quad: QUAD });
    expect(calls).toHaveLength(0);
    expect(store.getSnapshot().dirty).toBe(false);
  });
});

describe("Autosave: 늦은 응답", () => {
  it("앞선 저장의 응답이 그 뒤의 편집을 덮어쓰지 않는다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(70));
    store.save(CUT, place(90));
    calls[0].reply.resolve(ok(cut({ placement: { size: 70, x: 50, y: 50 }, version: 2 })));
    await tick();
    expect(shown(store).placement.size).toBe(90);
  });

  it("다시 읽은 상태가 이미 받은 것보다 낮은 version이면 그 사진은 무시한다", async () => {
    const { store, calls, reloads } = fakeServer();
    store.save(CUT, place(70));
    calls[0].reply.resolve(ok(cut({ placement: { size: 70, x: 50, y: 50 }, version: 2 })));
    await tick();

    const done = store.reload();
    reloads[0].resolve({ ok: true, ...state(cut({ version: 1 })) });
    await done;
    expect(shown(store)).toMatchObject({ version: 2, placement: { size: 70 } });
  });
});

describe("Autosave: 충돌 재적용", () => {
  it("conflict면 다시 읽고 사용자의 마지막 값을 새 version으로 다시 보낸다", async () => {
    const { store, calls, reloads } = fakeServer();
    store.save(CUT, place(70));
    calls[0].reply.resolve({ ok: false, error: CONFLICT });
    await tick();
    expect(reloads).toHaveLength(1);
    // 다시 읽는 동안 사용자가 값을 또 바꿨다.
    store.save(CUT, place(80));
    expect(calls).toHaveLength(1);

    reloads[0].resolve({ ok: true, ...state(cut({ slot: { kind: "cleared" }, version: 5 })) });
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ version: 5, intent: place(80) });
    // 다른 곳에서 바뀐 항목(로고 해제)은 서버 값을 따른다.
    expect(shown(store).slot).toEqual({ kind: "cleared" });
    expect(shown(store).placement.size).toBe(80);
  });

  it("충돌이 계속되면 3번 다시 적용한 뒤 실패로 멈추고, 화면 값은 지킨다", async () => {
    const { store, calls, reloads } = fakeServer();
    store.save(CUT, place(70));
    for (let i = 0; i < 4; i++) {
      calls[i].reply.resolve({ ok: false, error: CONFLICT });
      await tick();
      if (i < 3) {
        reloads[i].resolve({ ok: true, ...state(cut({ version: 10 + i })) });
        await tick();
      }
    }
    expect(calls).toHaveLength(4);
    expect(reloads).toHaveLength(3);
    expect(store.getSnapshot().status).toMatchObject({ kind: "failed", error: CONFLICT_GIVE_UP });
    expect(store.getSnapshot().dirty).toBe(true);
    expect(shown(store).placement.size).toBe(70);
    await tick();
    expect(calls).toHaveLength(4);
  });
});

describe("Autosave: 실패와 다시 시도", () => {
  it("서버가 거절하면 서버 문구로 실패를 보이고 값을 유지하며, 다시 시도하면 같은 값을 보낸다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(70, 30, 60));
    calls[0].reply.resolve({ ok: false, error: "저장하지 못했어요. 다시 시도해 주세요." });
    await tick();
    expect(store.getSnapshot().status).toEqual({ kind: "failed", error: "저장하지 못했어요. 다시 시도해 주세요.", at: null });
    expect(shown(store).placement).toEqual({ size: 70, x: 30, y: 60 });
    expect(calls).toHaveLength(1);

    store.retry();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ version: 1, intent: place(70, 30, 60) });
    calls[1].reply.resolve(ok(cut({ placement: { size: 70, x: 30, y: 60 }, version: 2 })));
    await tick();
    expect(store.getSnapshot()).toMatchObject({ status: { kind: "saved", at: 1_700_000_000_000 }, dirty: false });
  });

  it("요청이 네트워크 오류로 끊기면 연결 문구로 실패한다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, { kind: "logo", logoId: null });
    calls[0].reply.reject(new TypeError("Failed to fetch"));
    await tick();
    expect(store.getSnapshot().status).toMatchObject({ kind: "failed", error: OFFLINE });
    expect(shown(store).slot).toEqual({ kind: "cleared" });
  });

  it("실패 뒤의 새 편집은 저장을 다시 시작한다", async () => {
    const { store, calls } = fakeServer();
    store.save(CUT, place(70));
    calls[0].reply.resolve({ ok: false, error: "저장하지 못했어요. 다시 시도해 주세요." });
    await tick();
    store.save(CUT, { kind: "logo", logoId: null });
    expect(calls).toHaveLength(2);
    expect(calls[1].intent).toEqual(place(70));
  });
});

describe("Autosave: 미리보기와 확정", () => {
  it("미리보기는 바로 보이지만 확정 전에는 보내지 않는다", () => {
    const { store, calls } = fakeServer();
    store.draft(CUT, { size: 64, x: 10, y: 50 });
    expect(shown(store).placement.x).toBe(10);
    expect(calls).toHaveLength(0);
    expect(store.getSnapshot()).toMatchObject({ dirty: true, status: { kind: "saving" } });

    store.commit(CUT);
    expect(calls.map((c) => c.intent)).toEqual([place(64, 10, 50)]);
  });

  it("settleMs를 주면 입력이 멈춘 뒤 마지막 값 하나만 보낸다", () => {
    vi.useFakeTimers();
    const { store, calls } = fakeServer();
    store.draft(CUT, { size: 64, x: 51, y: 50 }, 300);
    vi.advanceTimersByTime(200);
    store.draft(CUT, { size: 64, x: 52, y: 50 }, 300);
    vi.advanceTimersByTime(299);
    expect(calls).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(calls.map((c) => c.intent)).toEqual([place(64, 52, 50)]);
  });

  it("확정값과 같아진 미리보기는 남지 않는다", () => {
    const { store, calls } = fakeServer();
    store.draft(CUT, { size: 64, x: 10, y: 50 });
    store.draft(CUT, { size: 64, x: 50, y: 50 });
    expect(store.getSnapshot().dirty).toBe(false);
    store.commit(CUT);
    expect(calls).toHaveLength(0);
  });
});

describe("Autosave: 면 저장", () => {
  it("대기 사진에 면을 정하면 기본 로고를 바로 보여 준다", () => {
    const { store } = fakeServer(state(cut({ plane: null, slot: { kind: "pending" } })));
    store.save(CUT, { kind: "plane", quad: QUAD });
    expect(shown(store)).toMatchObject({ plane: QUAD, slot: { kind: "applied", logoId: LOGO } });
  });

  it("해제한 사진은 면을 다시 정해도 비어 있다", () => {
    const q: Quad = [[10, 10], [90, 10], [90, 90], [10, 90]];
    const { store } = fakeServer(state(cut({ slot: { kind: "cleared" } })));
    store.save(CUT, { kind: "plane", quad: q });
    expect(shown(store).slot).toEqual({ kind: "cleared" });
  });
});
