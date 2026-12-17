import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const a = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const email = `e2e-${Date.now()}@example.com`, pw = `Pw-${Date.now()}-x`;
const { data, error } = await a.auth.admin.createUser({ email, password: pw, email_confirm: true });
if (error) throw error;
fs.writeFileSync(process.argv[2], JSON.stringify({ id: data.user.id, email, pw }));
