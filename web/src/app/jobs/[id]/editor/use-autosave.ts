"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { EditorState } from "@/lib/editor/store";
import { loadEditorState, savePlacement, savePlane, setCutLogo } from "../editor-actions";
import { Autosave, type Intent } from "./autosave";

function send(cutId: string, baseVersion: number, intent: Intent) {
  switch (intent.kind) {
    case "plane":
      return savePlane(cutId, baseVersion, intent.quad);
    case "logo":
      return setCutLogo(cutId, baseVersion, intent.logoId);
    case "placement":
      return savePlacement(cutId, baseVersion, intent.placement);
  }
}

/** 편집기의 서버 상태와 자동 저장. 화면은 snapshot.state를 그리고 store로 편집을 보낸다. */
export function useAutosave(initial: EditorState) {
  const [store] = useState(
    () => new Autosave(initial, { save: send, reload: () => loadEditorState(initial.job.id), now: Date.now }),
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    if (!snapshot.dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [snapshot.dirty]);

  return { ...snapshot, store };
}
