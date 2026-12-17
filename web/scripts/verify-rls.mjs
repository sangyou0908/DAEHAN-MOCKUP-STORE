import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2];
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY);
const tag = Date.now(), pw = "Test-" + tag + "-pw!";
let fails = 0;
const ok = (name, cond) => { console.log(cond ? "PASS" : "FAIL", name); if (!cond) fails++; };
const users = [];
async function mk(n) {
  const email = `rls-${n}-${tag}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const r = await c.auth.signInWithPassword({ email, password: pw });
  if (r.error) throw r.error;
  return { id: data.user.id, c };
}
try {
  const a = await mk("a"), b = await mk("b");
  const cond = { industry: "음식점", target: "정면 간판" };
  const j = await a.c.from("jobs").insert({ name: "음식점 · 정면 간판", conditions: cond }).select().single();
  ok("A가 작업 생성(owner 자동 지정)", !j.error && j.data.owner_id === a.id);
  const cut = await a.c.from("cuts").insert({ job_id: j.data.id, target: "정면 간판" }).select().single();
  ok("A가 자기 작업에 사진 추가", !cut.error);
  ok("B는 A의 작업을 못 봄", (await b.c.from("jobs").select()).data.length === 0);
  ok("B는 A의 사진을 못 봄", (await b.c.from("cuts").select()).data.length === 0);
  const hijack = await b.c.from("cuts").insert({ job_id: j.data.id, target: "입간판" });
  ok("B는 A의 작업에 사진을 못 넣음", !!hijack.error);
  const upd = await b.c.from("jobs").update({ name: "탈취" }).eq("id", j.data.id).select();
  ok("B는 A의 작업을 수정 못 함", upd.data.length === 0);
  const del = await b.c.from("jobs").delete().eq("id", j.data.id).select();
  ok("B는 A의 작업을 삭제 못 함", del.data.length === 0);
  const spoof = await b.c.from("jobs").insert({ owner_id: a.id, name: "x", conditions: {} });
  ok("남의 owner_id로 작업 생성 불가", !!spoof.error);
  const self = await a.c.from("profiles").update({ is_operator: true }).eq("id", a.id).select();
  ok("스스로 운영자 승격 불가", self.data.length === 0);
  const prof = await a.c.from("profiles").select().single();
  ok("가입 시 프로필 자동 생성, 횟수 12", prof.data?.generations_left === 12 && prof.data.is_operator === false);
  ok("일반 사용자는 촬영 자료를 못 봄", !(await a.c.from("shops").insert({ label: "x" })).data && (await a.c.from("shops").select()).data.length === 0);
  const gr = await a.c.from("generation_requests").insert({ kind: "new", idempotency_key: "k" });
  ok("사용자가 직접 생성 요청 기록 불가(서버 전용)", !!gr.error);
  await admin.from("profiles").update({ is_operator: true }).eq("id", b.id);
  ok("운영자는 촬영 자료 등록 가능", !(await b.c.from("shops").insert({ label: "매장 001" })).error);
  const up1 = await a.c.storage.from("user-assets").upload(`${a.id}/logo.png`, new Blob(["x"]), { contentType: "image/png" });
  ok("A는 자기 폴더에 업로드", !up1.error);
  const up2 = await b.c.storage.from("user-assets").upload(`${a.id}/evil.png`, new Blob(["x"]), { contentType: "image/png" });
  ok("B는 A의 폴더에 업로드 불가", !!up2.error);
  ok("B는 A의 파일 다운로드 불가", !!(await b.c.storage.from("user-assets").download(`${a.id}/logo.png`)).error);
  ok("일반 사용자는 operator-assets 접근 불가", !!(await a.c.storage.from("operator-assets").upload(`${a.id}/p.png`, new Blob(["x"]))).error);
} finally {
  for (const id of users) { await admin.storage.from("user-assets").remove([`${id}/logo.png`]); await admin.auth.admin.deleteUser(id); }
  await admin.from("shops").delete().eq("label", "매장 001");
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
