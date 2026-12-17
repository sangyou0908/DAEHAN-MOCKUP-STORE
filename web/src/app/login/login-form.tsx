"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Cta, Line, field } from "@/components/ui";

const safe = (v: string | null) => (v && /^\/(?!\/|\\)/.test(v) ? v : "/jobs");

export function LoginForm() {
  const router = useRouter();
  const next = safe(useSearchParams().get("next"));
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg(null);
    const sb = supabaseBrowser();
    const r = mode === "in" ? await sb.auth.signInWithPassword({ email, password: pw }) : await sb.auth.signUp({ email, password: pw });
    setBusy(false);
    if (r.error) return setMsg(mode === "in" ? "이메일 또는 비밀번호를 확인해 주세요." : `가입하지 못했어요. ${r.error.message}`);
    if (!r.data.session) return setMsg("확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요. 입력한 조건은 유지돼요.");
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-16 max-w-[440px] rounded-[18px] border border-line bg-surface p-6">
      <h1 className="text-[22px] font-semibold">{mode === "in" ? "로그인" : "회원가입"}</h1>
      <p className="mb-4 mt-2 text-muted">로그인하면 개인 작업을 이용할 수 있어요. 입력한 조건은 그대로 유지돼요.</p>
      <label className="block">이메일<input className={field} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="mt-3 block">비밀번호<input className={field} type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      {msg && <p role="alert" className="mt-3 text-accent">{msg}</p>}
      <div className="mt-5 flex gap-2">
        <Line type="button" onClick={() => router.push("/")}>취소</Line>
        <Line type="button" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }}>{mode === "in" ? "회원가입" : "로그인으로"}</Line>
        <Cta className="ml-auto" disabled={busy}>{mode === "in" ? "로그인" : "가입하기"}</Cta>
      </div>
    </form>
  );
}
