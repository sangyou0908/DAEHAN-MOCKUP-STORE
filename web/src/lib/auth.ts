import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";

export async function currentUser() {
  const s = await supabaseServer();
  const { data } = await s.auth.getUser();
  return data.user;
}

/** F31/F45: 로그인하지 않았으면 인증 후 같은 경로로 돌아오게 한다. */
export async function requireUser(next: string) {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/** 열린 리다이렉트 방지: 같은 사이트 내부 경로만 허용. */
export const safeNext = (v: string | null | undefined) => (v && /^\/(?!\/|\\)/.test(v) ? v : "/jobs");

/** F37: 운영자 권한이 없으면 화면 자체를 노출하지 않는다(404). */
export async function requireOperator(next: string) {
  const { notFound } = await import("next/navigation");
  const user = await requireUser(next);
  const s = await supabaseServer();
  const { data } = await s.from("profiles").select("is_operator").eq("id", user.id).single();
  if (!data?.is_operator) notFound();
  return user;
}
