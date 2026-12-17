import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { STATUS_LABEL, type JobStatus } from "@/lib/generation/mock";
import { supabaseServer } from "@/lib/supabase/server";
import { JobActions } from "./job-actions";

export default async function Jobs() {
  await requireUser("/jobs");
  const s = await supabaseServer();
  const { data: jobs, error } = await s
    .from("jobs").select("id,name,status,updated_at,cuts!cuts_job_id_fkey(count)")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`작업 목록을 불러오지 못했어요: ${error.message}`);

  return (
    <section className="pt-6">
      <div className="flex items-center">
        <h1 className="text-[22px] font-semibold">내 작업</h1>
        <Link href="/" className="ml-auto rounded-xl bg-accent px-5 py-3 font-bold text-white">새 목업 만들기</Link>
      </div>
      {!jobs?.length ? (
        <p className="mt-6 text-muted">아직 작업이 없어요. 첫 목업을 만들어 보세요.</p>
      ) : (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {jobs.map((j) => (
            <li key={j.id} className="rounded-[14px] border border-line bg-surface p-4">
              <Link href={`/jobs/${j.id}`} className="block">
                <div className="mb-3 grid aspect-[1.29] place-items-center rounded-xl bg-soft text-muted">사진 {j.cuts?.[0]?.count ?? 0}장</div>
                <b className="block">{j.name}</b>
                <small className="text-muted">{STATUS_LABEL[j.status as JobStatus]} · {new Date(j.updated_at).toLocaleString("ko-KR")}</small>
              </Link>
              <JobActions id={j.id} name={j.name} photos={j.cuts?.[0]?.count ?? 0} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
