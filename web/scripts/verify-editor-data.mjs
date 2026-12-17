// 2단계 편집 데이터 계층(store.ts·mock.ts)을 실제 Supabase에 대해 검증한다.
// 임시 사용자 둘을 만들고, 끝나면 그 사용자·작업·파일을 모두 지운다. 실행: node scripts/verify-editor-data.mjs
import { registerHooks } from "node:module";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

// src는 확장자 없는 상대 import를 쓴다. Node 타입 제거 실행이 .ts를 찾도록 확장자를 붙여 본다.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (/^\.\.?\//.test(spec) && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
process.removeAllListeners("warning");
process.on("warning", (w) => { if (w.code !== "MODULE_TYPELESS_PACKAGE_JSON") console.warn(w); });

const store = await import("../src/lib/editor/store.ts");
const { settleMockJob } = await import("../src/lib/generation/mock.ts");

for (const l of fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2];
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BUCKET = "user-assets";
const tag = Date.now(), pw = `Test-${tag}-pw!`;
let fails = 0;
const ok = (name, cond) => { console.log(cond ? "PASS" : "FAIL", name); if (!cond) fails++; };
const users = [], uploaded = [];

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const SAFE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#e60012"/></svg>`;
const EVIL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" onload="fetch('https://evil.example')"><rect width="1" height="1"/></svg>`;
const QUAD = [[10, 10], [60, 12], [58, 40], [8, 38]];
const QUAD2 = [[20, 20], [70, 22], [68, 50], [18, 48]];

async function mk(n) {
  const email = `editor-${n}-${tag}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const r = await c.auth.signInWithPassword({ email, password: pw });
  if (r.error) throw r.error;
  return { id: data.user.id, c };
}
async function upload(u, jobId, file, body = PNG, contentType = "image/png") {
  const path = `${u.id}/${jobId}/${file}`;
  uploaded.push(path);
  const r = await u.c.storage.from(BUCKET).upload(path, body, { contentType, upsert: true });
  if (r.error) throw new Error(`upload ${file}: ${r.error.message}`);
  return path;
}
async function addLogo(u, jobId, file, name, body, type) {
  const path = await upload(u, jobId, file, body, type);
  return store.registerLogo(u.c, u.id, { jobId, path, name });
}
async function newJob(u) {
  const r = await u.c.from("jobs").insert({ name: "카페 · 정면 간판", conditions: { industry: "카페", target: "정면 간판" }, status: "reviewing" }).select("id").single();
  if (r.error) throw r.error;
  return r.data.id;
}
async function newCut(u, jobId, target = "입간판") {
  const r = await u.c.from("cuts").insert({ job_id: jobId, target }).select("id").single();
  if (r.error) throw r.error;
  return r.data.id;
}
const row = async (id) => (await admin.from("cuts").select("*").eq("id", id).single()).data;
const slotOf = (r) => (r.logo_id ? r.logo_id : r.logo_cleared ? "cleared" : "pending");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const exists = async (path) => !(await admin.storage.from(BUCKET).download(path)).error;
const logoCount = async (jobId) => (await admin.from("logos").select("id").eq("job_id", jobId)).data.length;

try {
  const a = await mk("a"), b = await mk("b");

  // ── 1. mock 완료 처리: 동시 10회에도 사진 한 장 ─────────────
  const mj = (await admin.from("jobs").insert({
    owner_id: a.id, name: "카페 · 돌출간판", conditions: { industry: "카페", target: "돌출간판" },
    status: "generating", created_at: new Date(Date.now() - 60_000).toISOString(),
  }).select("id, conditions").single()).data;
  const outcomes = await Promise.all(Array.from({ length: 10 }, () => settleMockJob(admin, mj.id, mj.conditions)));
  let mcuts = (await admin.from("cuts").select("*").eq("job_id", mj.id)).data;
  ok("동시 settle 10회 → 사진 정확히 1장", mcuts.length === 1);
  ok("settle 결과 created 1회·already 9회", outcomes.filter((o) => o === "created").length === 1 && outcomes.filter((o) => o === "already").length === 9);
  ok("작업 상태 reviewing", (await admin.from("jobs").select("status").eq("id", mj.id).single()).data.status === "reviewing");
  ok("mock 사진: 대상=조건 target, 면 없음, 로고 대기, version 1",
    mcuts[0].target === "돌출간판" && mcuts[0].plane === null && slotOf(mcuts[0]) === "pending" && mcuts[0].version === 1);
  ok("이미 끝난 작업을 다시 settle해도 사진이 늘지 않음",
    (await settleMockJob(admin, mj.id, mj.conditions)) === "already" && (await admin.from("cuts").select("id").eq("job_id", mj.id)).data.length === 1);

  // ── 2. F35: 첫 로고는 면이 확정된 대기 컷에만 ──────────────
  const J1 = mj.id, c1 = mcuts[0].id;
  const c2 = await newCut(a, J1, "입간판"), c3 = await newCut(a, J1, "유리창");
  const p2 = await store.savePlane(a.c, c2, 1, QUAD);
  ok("로고가 없을 때 면 저장 → 대기 유지, version 2", p2.ok && p2.cut.slot.kind === "pending" && p2.cut.version === 2 && same(p2.cut.plane, QUAD));
  await store.savePlane(a.c, c3, 1, QUAD);
  const cl3 = await store.setCutLogo(a.c, c3, 2, null);
  ok("해제 → cleared", cl3.ok && cl3.cut.slot.kind === "cleared" && cl3.cut.version === 3);

  const A = await addLogo(a, J1, "a.png", "로고 A");
  ok("첫 로고 등록 → position 1", A.ok && A.logo.position === 1 && A.logo.name === "로고 A");
  ok("F35: 면이 확정된 대기 컷(c2)에만 즉시 적용", A.ok && same(A.autoApplied, [c2]));
  ok("F35: 면 없는 대기 컷은 대기, 해제 컷은 해제 유지",
    slotOf(await row(c1)) === "pending" && slotOf(await row(c2)) === A.logo.id && slotOf(await row(c3)) === "cleared");

  const B = await addLogo(a, J1, "b.png", "로고 B");
  ok("두 번째 로고 → position 2, 기존 선택은 그대로(F03)", B.ok && B.logo.position === 2 && B.autoApplied.length === 0 && slotOf(await row(c2)) === A.logo.id);

  // ── 3. F34: 면 확정 시 기본 로고 ──────────────────────────
  const p1 = await store.savePlane(a.c, c1, 1, QUAD);
  ok("F34: 대기 컷의 면 확정 → 기본 로고(A) 적용", p1.ok && p1.cut.slot.kind === "applied" && p1.cut.slot.logoId === A.logo.id && p1.cut.version === 2);

  // ── 4. 동시 등록 순서와 중복 제출 ─────────────────────────
  const many = await Promise.all(["c", "d", "e", "g"].map((n) => addLogo(a, J1, `${n}.png`, `로고 ${n}`)));
  ok("동시 등록 4건 → 모두 성공, position 3–6 중복 없음",
    many.every((r) => r.ok) && same(many.map((r) => r.logo.position).sort(), [3, 4, 5, 6]));
  const C = many.find((r) => r.logo.position === 3);
  const dup = await store.registerLogo(a.c, a.id, { jobId: J1, path: `${a.id}/${J1}/a.png`, name: "다시" });
  ok("같은 업로드를 다시 등록 → 기존 로고, 행 추가 없음", dup.ok && dup.logo.id === A.logo.id && (await logoCount(J1)) === 6);

  // ── 5. 배치 저장과 낡은 version 거부(F23·F50) ──────────────
  const pl = await store.savePlacement(a.c, c1, 2, { size: 70, x: 30, y: 60 });
  ok("배치 저장 → version 3", pl.ok && same(pl.cut.placement, { size: 70, x: 30, y: 60 }) && pl.cut.version === 3);
  const before = await row(c1);
  const stalePlane = await store.savePlane(a.c, c1, 2, QUAD2);
  const stalePlace = await store.savePlacement(a.c, c1, 2, { size: 20, x: 0, y: 0 });
  const staleLogo = await store.setCutLogo(a.c, c1, 2, B.logo.id);
  ok("낡은 version: savePlane → conflict", !stalePlane.ok && stalePlane.error === store.CONFLICT);
  ok("낡은 version: savePlacement → conflict", !stalePlace.ok && stalePlace.error === "conflict");
  ok("낡은 version: setCutLogo → conflict", !staleLogo.ok && staleLogo.error === "conflict");
  ok("낡은 저장 뒤에도 행이 그대로", same(await row(c1), before));

  const badPlacements = [{ size: 101, x: 50, y: 50 }, { size: 9, x: 50, y: 50 }, { size: 64, x: -1, y: 50 },
    { size: 64, x: 50, y: 50.5 }, { size: 64, x: 50 }, "64,50,50", null];
  const badRes = await Promise.all(badPlacements.map((p) => store.savePlacement(a.c, c1, 3, p)));
  ok("범위 밖·비정수·형식 오류 배치는 거부(conflict 아님)", badRes.every((r) => !r.ok && r.error !== "conflict"));
  const badQuad = await store.savePlane(a.c, c1, 3, [...QUAD].reverse());
  ok("반시계 방향 면은 거부", !badQuad.ok && badQuad.error !== "conflict");
  ok("거부된 저장 뒤에도 행이 그대로", same(await row(c1), before));

  // ── 6. 선택·해제와 면 변경 시 유지 ────────────────────────
  const toB = await store.setCutLogo(a.c, c1, 3, B.logo.id);
  const toNone = await store.setCutLogo(a.c, c1, 4, null);
  const toA = await store.setCutLogo(a.c, c1, 5, A.logo.id);
  ok("선택 B → 해제 → 선택 A", toB.ok && toB.cut.slot.logoId === B.logo.id && toNone.ok && toNone.cut.slot.kind === "cleared"
    && toA.ok && toA.cut.slot.logoId === A.logo.id && toA.cut.version === 6);
  const moved = await store.savePlane(a.c, c1, 6, QUAD2);
  ok("면을 바꿔도 로고 선택·배치 유지", moved.ok && same(moved.cut.plane, QUAD2) && moved.cut.slot.logoId === A.logo.id
    && same(moved.cut.placement, { size: 70, x: 30, y: 60 }));

  // ── 7. 다른 작업의 로고 ───────────────────────────────────
  const J2 = await newJob(a);
  const L2 = await addLogo(a, J2, "other.png", "다른 작업 로고");
  const snap = await row(c1);
  const cross = await store.setCutLogo(a.c, c1, snap.version, L2.logo.id);
  ok("다른 작업의 로고는 선택 불가", L2.ok && !cross.ok && same(await row(c1), snap));
  const crossDel = await store.deleteLogo(a.c, B.logo.id, { kind: "replace", logoId: L2.logo.id });
  ok("다른 작업의 로고로 대체 삭제 불가", !crossDel.ok && (await logoCount(J1)) === 6);

  // ── 8. 다른 사용자(B)는 A의 사진·로고를 읽거나 바꾸지 못함 ──
  const v = snap.version;
  ok("B: A의 편집 상태 조회 불가", !(await store.listEditorState(b.c, J1)).ok);
  const bPlane = await store.savePlane(b.c, c1, v, QUAD);
  ok("B: A의 면 저장 불가(존재 여부도 숨김)", !bPlane.ok && bPlane.error !== "conflict");
  ok("B: A의 배치 저장 불가", !(await store.savePlacement(b.c, c1, v, { size: 10, x: 0, y: 0 })).ok);
  ok("B: A의 로고 해제·선택 불가", !(await store.setCutLogo(b.c, c1, v, null)).ok && !(await store.setCutLogo(b.c, c1, v, A.logo.id)).ok);
  ok("B의 시도 뒤에도 A의 사진 그대로", same(await row(c1), snap));
  ok("B: A의 로고 삭제 불가", !(await store.deleteLogo(b.c, A.logo.id, { kind: "unlink" })).ok && (await logoCount(J1)) === 6);
  const bPath = await upload(b, J1, "b-own.png");
  ok("B: 자기 폴더 파일을 A의 작업에 등록 불가", !(await store.registerLogo(b.c, b.id, { jobId: J1, path: bPath, name: "x" })).ok && (await logoCount(J1)) === 6);
  ok("B: A 폴더 경로로 등록 불가", !(await store.registerLogo(b.c, b.id, { jobId: J1, path: `${a.id}/${J1}/a.png`, name: "x" })).ok);
  const aSpare = await upload(a, J1, "spare.png");
  const forged = await store.registerLogo(b.c, a.id, { jobId: J1, path: aSpare, name: "x" });
  ok("B가 소유자 id를 위조해도 등록 불가, A의 파일은 남음", !forged.ok && (await logoCount(J1)) === 6 && (await exists(aSpare)));
  const bJob = await newJob(b), bCut = await newCut(b, bJob);
  ok("B: 자기 사진에 A의 로고 선택 불가", !(await store.setCutLogo(b.c, bCut, 1, A.logo.id)).ok && slotOf(await row(bCut)) === "pending");

  // ── 9. 경로 검사 ──────────────────────────────────────────
  const badPaths = [`${a.id}/${J1}/../x.png`, `${a.id}/${J2}/other.png`, `${a.id}/${J1}/sub/x.png`, `${a.id}/${J1}/x.gif`,
    `${b.id}/${J1}/b-own.png`, `${a.id}/${J1}`, "/etc/passwd"];
  const pathRes = await Promise.all(badPaths.map((path) => store.registerLogo(a.c, a.id, { jobId: J1, path, name: "x" })));
  ok("경로 조작·다른 작업 폴더·하위 폴더·다른 형식·남의 폴더 거부", pathRes.every((r) => !r.ok && r.error === "파일 경로가 올바르지 않아요."));
  ok("작업 id 형식 오류 거부", !(await store.registerLogo(a.c, a.id, { jobId: "x", path: `${a.id}/x/a.png`, name: "x" })).ok);
  ok("거부된 등록은 행을 만들지 않음", (await logoCount(J1)) === 6);

  // ── 10. 서버 내용 검사(위조 업로드) ───────────────────────
  const evil = await addLogo(a, J1, "evil.svg", "evil", EVIL_SVG, "image/svg+xml");
  ok("스크립트 SVG 거절, 파일 삭제", !evil.ok && /스크립트/.test(evil.error) && !(await exists(`${a.id}/${J1}/evil.svg`)));
  const fake = await addLogo(a, J1, "fake.png", "fake", Buffer.from("<svg onload=alert(1)>"), "image/png");
  ok("PNG가 아닌 .png 거절, 파일 삭제", !fake.ok && /손상/.test(fake.error) && !(await exists(`${a.id}/${J1}/fake.png`)));
  const big = Buffer.alloc(10 * 1024 * 1024 + 1); PNG.copy(big);
  const huge = await addLogo(a, J1, "big.png", "big", big);
  ok("10MB 초과 거절, 파일 삭제", !huge.ok && /10MB/.test(huge.error) && !(await exists(`${a.id}/${J1}/big.png`)));
  const svg = await addLogo(a, J1, "safe.svg", "안전한 SVG", SAFE_SVG, "image/svg+xml");
  ok("일반 SVG 등록 → position 7", svg.ok && svg.logo.position === 7 && (await logoCount(J1)) === 7);

  // ── 11. F22·F36 로고 삭제 ────────────────────────────────
  const c2now = await row(c2);
  await store.setCutLogo(a.c, c2, c2now.version, B.logo.id);
  const c2before = await row(c2);
  const delB = await store.deleteLogo(a.c, B.logo.id, { kind: "replace", logoId: C.logo.id });
  const c2after = await row(c2);
  ok("대체 삭제: 연결된 컷이 대체 로고로, version 증가", delB.ok && same(delB.changed, [c2]) && c2after.logo_id === C.logo.id && c2after.version === c2before.version + 1);
  ok("대체 삭제: 로고 행과 파일 삭제", !(await admin.from("logos").select("id").eq("id", B.logo.id)).data.length && !(await exists(B.logo.storagePath)));
  const delA = await store.deleteLogo(a.c, A.logo.id, { kind: "unlink" });
  const c1after = await row(c1);
  ok("연결 해제 삭제: 연결된 컷은 빈 상태(cleared), 면·배치 유지", delA.ok && same(delA.changed, [c1]) && slotOf(c1after) === "cleared"
    && same(c1after.plane, QUAD2) && c1after.size_pct === 70);
  const c4 = await newCut(a, J1, "메뉴판");
  const p4 = await store.savePlane(a.c, c4, 1, QUAD);
  ok("기본 로고 삭제 후 새 컷은 다음 등록 로고(C)", p4.ok && p4.cut.slot.logoId === C.logo.id);
  const F = await addLogo(a, J1, "f.png", "로고 F");
  ok("이후 로고를 등록해도 비운 컷은 채우지 않음", F.ok && F.autoApplied.length === 0 && slotOf(await row(c1)) === "cleared");
  const selfReplace = await store.deleteLogo(a.c, C.logo.id, { kind: "replace", logoId: C.logo.id });
  const badChoice = await store.deleteLogo(a.c, C.logo.id, { kind: "drop" });
  ok("자기 자신으로 대체·알 수 없는 선택은 거부, 아무것도 안 바뀜", !selfReplace.ok && !badChoice.ok
    && (await admin.from("logos").select("id").eq("id", C.logo.id)).data.length === 1 && (await row(c2)).logo_id === C.logo.id);

  // ── 12. 다시 열기(listEditorState) ───────────────────────
  const st = await store.listEditorState(a.c, J1);
  const byId = st.ok ? Object.fromEntries(st.cuts.map((c) => [c.id, c])) : {};
  ok("로고는 position 순", st.ok && same(st.logos.map((l) => l.position), [3, 4, 5, 6, 7, 8]));
  ok("컷 상태 복원: c1 빈 상태·면2·배치, c2 C, c3 빈 상태, c4 C", st.ok
    && byId[c1].slot.kind === "cleared" && same(byId[c1].plane, QUAD2) && same(byId[c1].placement, { size: 70, x: 30, y: 60 })
    && byId[c2].slot.logoId === C.logo.id && byId[c3].slot.kind === "cleared" && byId[c4].slot.logoId === C.logo.id);
  ok("버전이 DB와 같음", st.ok && byId[c1].version === c1after.version && byId[c4].version === 2);
  const thumb = st.ok && st.logos[0].url ? await fetch(st.logos[0].url) : null;
  ok("로고 서명 URL로 파일을 받을 수 있음", !!thumb && thumb.ok);

  // ── 13. F36 검증 예시 그대로 ─────────────────────────────
  const J3 = await newJob(a);
  const A3 = await addLogo(a, J3, "a.png", "A"), B3 = await addLogo(a, J3, "b.png", "B");
  const ex = [await newCut(a, J3), await newCut(a, J3), await newCut(a, J3)];
  const confirmed = await Promise.all(ex.map((id) => store.savePlane(a.c, id, 1, QUAD)));
  ok("F36: A, B 등록 후 세 컷 모두 A", confirmed.every((r) => r.ok && r.cut.slot.logoId === A3.logo.id));
  await store.setCutLogo(a.c, ex[1], 2, B3.logo.id);
  await store.setCutLogo(a.c, ex[2], 2, null);
  const C3 = await addLogo(a, J3, "c.png", "C");
  const re = await store.listEditorState(a.c, J3);
  const slots = re.ok ? ex.map((id) => re.cuts.find((c) => c.id === id).slot) : [];
  ok("F36: C 추가 후 다시 열면 A, B, 빈 상태", C3.ok && same(slots, [
    { kind: "applied", logoId: A3.logo.id }, { kind: "applied", logoId: B3.logo.id }, { kind: "cleared" }]));
  const fourth = await newCut(a, J3);
  const p4th = await store.savePlane(a.c, fourth, 1, QUAD);
  ok("F36: 네 번째 컷에는 A", p4th.ok && p4th.cut.slot.logoId === A3.logo.id);

  ok("편집 저장은 생성 횟수를 차감하지 않음", (await admin.from("profiles").select("generations_left").eq("id", a.id).single()).data.generations_left === 12);
} catch (e) {
  fails++;
  console.log("FAIL 예외:", e?.message ?? e);
} finally {
  for (const uid of users) {
    const paths = new Set(uploaded.filter((p) => p.startsWith(`${uid}/`)));
    const { data: dirs } = await admin.storage.from(BUCKET).list(uid);
    for (const d of dirs ?? []) {
      const { data: files } = await admin.storage.from(BUCKET).list(`${uid}/${d.name}`);
      for (const f of files ?? []) paths.add(`${uid}/${d.name}/${f.name}`);
    }
    if (paths.size) await admin.storage.from(BUCKET).remove([...paths]);
    await admin.auth.admin.deleteUser(uid);
  }
  const leftJobs = users.length ? (await admin.from("jobs").select("id").in("owner_id", users)).data : [];
  const leftFiles = (await Promise.all(users.map(async (uid) => (await admin.storage.from(BUCKET).list(uid)).data ?? []))).flat();
  ok("정리: 임시 사용자 작업·사진·로고 없음", leftJobs.length === 0);
  ok("정리: 임시 사용자 파일 없음", leftFiles.length === 0);
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
