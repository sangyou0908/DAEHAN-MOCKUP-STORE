"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { autoJobName, type Draft } from "@/lib/domain/options";
import { clearDraft, loadDraft } from "@/lib/draft-store";
import { Cta, Line } from "@/components/ui";
import { submitGeneration } from "../actions";

export function Confirm({ left }: { left: number }) {
  const router = useRouter();
  const [s, setS] = useState<{ draft: Draft; requestKey: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  useEffect(() => {
    const v = loadDraft();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage는 하이드레이션 이후에만 읽을 수 있다.
    if (!v) router.replace("/"); else setS(v);
  }, [router]);

  async function go() {
    if (!s || inflight.current) return; // 중복 클릭은 한 요청으로
    inflight.current = true; setBusy(true); setErr(null);
    const r = await submitGeneration(s.draft, s.requestKey);
    if (r.ok) { clearDraft(); router.push(`/jobs/${r.jobId}`); return; }
    inflight.current = false; setBusy(false); setErr(r.error);
  }

  if (!s) return null;
  const d = s.draft;
  const chips = [d.industry, d.subIndustry, d.mood, d.space, d.composition, d.time, d.material].filter((x) => x && x !== "자동");
  return (
    <div className="mx-auto mt-12 max-w-[560px] rounded-[18px] border border-line bg-surface p-6">
      <h1 className="text-[22px] font-semibold">생성 조건 확인</h1>
      <p className="mb-4 mt-2 text-muted">새 작업 · {d.target}</p>
      <div className="rounded-[14px] border border-line p-4">
        <b>{autoJobName(d)}</b>
        <p className="my-1 text-muted">{chips.join(" · ")}</p>
        {d.note && <p className="text-muted">“{d.note}”</p>}
      </div>
      <p className="mt-4">남은 {left}회 중 1회 사용 · 실패 시 차감 없음</p>
      <small className="text-muted">설정과 설명을 이미지 생성에 사용해요. 현재는 시험 생성(mock)이라 외부로 전송하지 않아요.</small>
      {err && <p role="alert" className="mt-3 text-accent">{err}</p>}
      <div className="mt-5 flex gap-2">
        <Line onClick={() => router.push("/")}>조건 수정</Line>
        <Cta className="ml-auto" disabled={busy || left < 1} onClick={go}>{left < 1 ? "남은 횟수가 없어요" : busy ? "접수 중…" : "1장 생성하기"}</Cta>
      </div>
    </div>
  );
}
