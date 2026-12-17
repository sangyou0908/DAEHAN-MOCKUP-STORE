import "server-only";
import { createClient } from "@supabase/supabase-js";

/** service role: RLS를 우회한다. 한도 차감·생성 요청 기록 등 서버 전용 작업에만 쓴다. */
export const supabaseAdmin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
