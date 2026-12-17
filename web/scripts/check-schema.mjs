import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
for (const l of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2];
}
const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
for (const t of ["profiles","jobs","logos","cuts","generation_requests","shops","reference_photos","audit_log"]) {
  const { error, count } = await s.from(t).select("*", { count: "exact", head: true });
  console.log(t.padEnd(20), error ? "ERROR " + error.message : "ok rows=" + count);
}
const { data, error } = await s.storage.listBuckets();
console.log("buckets", error ? error.message : data.map(b => `${b.id}(public=${b.public})`).join(", "));
