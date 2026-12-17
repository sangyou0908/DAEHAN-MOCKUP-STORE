// 시험용 계정 생성: node scripts/make-test-user.mjs <출력.json> [operator]
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const a = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const t = Date.now() + Math.floor(Math.random() * 1000), email = `e2e-${t}@example.com`, pw = `Pw-${t}-x`;
const { data, error } = await a.auth.admin.createUser({ email, password: pw, email_confirm: true });
if (error) throw error;
if (process.argv[3] === "operator") await a.from("profiles").update({ is_operator: true }).eq("id", data.user.id);
fs.writeFileSync(process.argv[2], JSON.stringify({ id: data.user.id, email, pw }));
console.log(email, pw);
