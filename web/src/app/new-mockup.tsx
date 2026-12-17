"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AUTO, COMPOSITIONS, EXAMPLES, INDUSTRIES, MOODS, SPACES, SUB_INDUSTRIES, TARGETS, TIMES,
  checkSupported, emptyDraft, missingRequired, withIndustry, type Draft,
} from "@/lib/domain/options";
import { loadDraft, newKey, saveDraft } from "@/lib/draft-store";
import { Cta, Line, field } from "@/components/ui";

const SPACE_OPTS = [...SPACES, "타일 벽", "원목 테이블"];

export function NewMockup({ loggedIn }: { loggedIn: boolean }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(emptyDraft);
  const [msg, setMsg] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  // 인증 취소·실패 후 돌아와도 입력을 복원한다.
  useEffect(() => {
    const s = loadDraft();
    // localStorage는 하이드레이션 이후에만 읽을 수 있어 effect에서 복원한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (s) { setD(s.draft); setShowSettings(true); }
  }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD((p) => ({ ...p, [k]: v })); setMsg(null); };

  function pick(i: number) {
    setD(EXAMPLES[i].draft); setMsg(null); setShowSettings(true);
    saveDraft(EXAMPLES[i].draft, newKey());
    settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function next() {
    const unsupported = checkSupported(d);
    if (unsupported) return setMsg(`${unsupported.reason} ${unsupported.alternative}`);
    if (missingRequired(d).length) { setShowSettings(true); return setMsg("업종과 목업 종류를 선택해 주세요."); }
    saveDraft(d);
    router.push(loggedIn ? "/confirm" : "/login?next=%2Fconfirm");
  }

  return (
    <div className="pt-12">
      <section className="text-center">
        <h1 className="text-[clamp(32px,3.45vw,52px)] font-bold leading-[1.22] tracking-[-0.065em]">어떤 목업을 만들어 볼까요?</h1>
        <p className="mb-8 mt-3 text-[17px] text-muted">예시를 고르거나 직접 설정하세요. 프롬프트 없이 시작할 수 있어요.</p>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {EXAMPLES.map((e, i) => (
          <button key={e.id} onClick={() => pick(i)}
            className="rounded-[14px] border border-line bg-surface p-5 text-left hover:border-accent">
            <b className="block text-[17px]">{e.title}</b>
            <small className="text-muted">{[e.draft.industry, e.draft.subIndustry, e.draft.mood, e.draft.space].filter(Boolean).join(" · ")}</small>
          </button>
        ))}
      </div>

      <div ref={settingsRef} className="mx-auto mt-10 max-w-[792px] rounded-[22px] border border-line bg-surface p-6 shadow-[0_16px_50px_#15161a16]">
        <div className="flex items-center gap-2">
          <h2 className="text-[22px] font-semibold">목업 설정</h2>
          <Line className="ml-auto" onClick={() => setShowSettings((v) => !v)}>{showSettings ? "접기" : "직접 설정하기"}</Line>
        </div>
        {showSettings && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label>업종 *
              <select className={field} value={d.industry ?? ""} onChange={(e) => setD((p) => withIndustry(p, (e.target.value || null) as Draft["industry"]))}>
                <option value="">선택</option>{INDUSTRIES.map((x) => <option key={x}>{x}</option>)}
              </select></label>
            <label>목업 종류 *
              <select className={field} value={d.target ?? ""} onChange={(e) => set("target", (e.target.value || null) as Draft["target"])}>
                <option value="">선택</option>{TARGETS.map((x) => <option key={x}>{x}</option>)}
              </select></label>
            <label>세부 업종
              <select className={field} value={d.subIndustry ?? ""} disabled={!d.industry} onChange={(e) => set("subIndustry", e.target.value || null)}>
                <option value="">자동</option>{d.industry && SUB_INDUSTRIES[d.industry].map((x) => <option key={x}>{x}</option>)}
              </select></label>
            {([["무드", "mood", MOODS], ["공간·소재", "space", SPACE_OPTS], ["구도", "composition", COMPOSITIONS], ["시간대", "time", TIMES]] as const).map(([label, k, list]) => (
              <label key={k}>{label}
                <select className={field} value={d[k]} onChange={(e) => set(k, e.target.value)}>
                  <option>{AUTO}</option>{list.map((x) => <option key={x}>{x}</option>)}
                </select></label>
            ))}
          </div>
        )}
        <label className="mt-4 block">추가 설명 (선택)
          <textarea className={`${field} h-20 py-2`} maxLength={500} placeholder="예: 간판은 밝은 원목으로" value={d.note} onChange={(e) => set("note", e.target.value)} />
        </label>
        {msg && <p role="alert" className="mt-3 text-accent">{msg}</p>}
        <div className="mt-4 flex items-center gap-3">
          <small className="text-muted">{loggedIn ? "다음 화면에서 횟수를 확인한 뒤 생성을 확정해요." : "생성을 확정하기 전에 로그인해요. 입력한 조건은 유지돼요."}</small>
          <Cta className="ml-auto" onClick={next}>{loggedIn ? "계속하기" : "로그인 후 계속"}</Cta>
        </div>
      </div>
    </div>
  );
}
