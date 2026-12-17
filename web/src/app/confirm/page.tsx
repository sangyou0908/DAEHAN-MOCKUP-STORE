import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { Confirm } from "./confirm";

export default async function Page() {
  const user = await requireUser("/confirm");
  const s = await supabaseServer();
  const { data } = await s.from("profiles").select("generations_left").eq("id", user.id).single();
  return <Confirm left={data?.generations_left ?? 0} />;
}
