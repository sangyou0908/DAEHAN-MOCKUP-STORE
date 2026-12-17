import Link from "next/link";
import { signOut } from "@/app/actions";
import { currentUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";

const nav = "rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-soft";

export async function HeaderNav() {
  const user = await currentUser();
  let operator = false;
  if (user) {
    const s = await supabaseServer();
    operator = (await s.from("profiles").select("is_operator").eq("id", user.id).single()).data?.is_operator ?? false;
  }
  return (
    <>
      {user && <Link href="/jobs" className={nav}>내 작업</Link>}
      {operator && <Link href="/admin" className={nav}>운영자</Link>}
      <span className="ml-auto" />
      {user ? <form action={signOut}><button className={nav}>로그아웃</button></form> : <Link href="/login" className={nav}>로그인</Link>}
    </>
  );
}
