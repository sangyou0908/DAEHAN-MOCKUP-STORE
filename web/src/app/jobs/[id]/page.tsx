import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { mockFinished, settleMockJob, STATUS_LABEL, type JobStatus } from "@/lib/generation/mock";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { JobActions } from "../job-actions";
import { Editor } from "./editor/editor";
import { loadEditorState } from "./editor-actions";
import { Poll } from "./poll";

export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/jobs/${id}`);
  const s = await supabaseServer();
  // RLS: 다른 계정의 작업이면 행이 보이지 않아 404와 같다(F31).
  // jobs↔cuts는 FK가 둘(cuts.job_id, jobs.base_cut_id)이라 임베드에 관계 이름을 지정해야 한다.
  const { data: job, error } = await s.from("jobs").select("*, cuts!cuts_job_id_fkey(id)").eq("id", id).maybeSingle();
  if (error) throw new Error(`작업을 불러오지 못했어요: ${error.message}`); // 오류를 404로 숨기지 않는다.
  if (!job) notFound();

  let status = job.status as JobStatus;
  let photos = job.cuts?.length ?? 0;
  // mock 공급자: 일정 시간이 지나면 사진 한 장을 만들고 검수 단계로 넘긴다. 2단계에서 실제 생성 콜백으로 대체.
  if (status === "generating" && mockFinished(job.created_at)) {
    const outcome = await settleMockJob(supabaseAdmin(), id, job.conditions);
    if (outcome !== "failed") status = "reviewing";
    if (outcome === "created") photos += 1;
  }
  const c = job.conditions as Record<string, string | null>;
  const chips = [c.industry, c.subIndustry, c.mood, c.space, c.composition, c.time, c.material].filter((x) => x && x !== "자동");
  const details = (
    <>
      <p className="text-muted">{chips.join(" · ")}</p>
      {c.note && <p className="mt-2 text-muted">“{c.note}”</p>}
      <JobActions id={job.id} name={job.name} photos={photos} redirectAfterDelete />
    </>
  );

  let loadError: string | null = null;
  if (photos > 0 && (status === "reviewing" || status === "ready")) {
    const editor = await loadEditorState(id);
    if (editor.ok && editor.cuts.length) {
      return (
        <Editor initial={{ job: editor.job, cuts: editor.cuts, logos: editor.logos }} jobName={job.name}
          statusLabel={STATUS_LABEL[status]} userId={user.id} details={details} />
      );
    }
    loadError = editor.ok ? "편집할 사진을 찾을 수 없어요." : editor.error;
  }

  return (
    <section className="pt-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/jobs" className="rounded-lg px-3 py-2 text-muted hover:bg-soft">내 작업</Link>
        <h1 className="text-[22px] font-semibold">{job.name}</h1>
        <small className="text-muted">{STATUS_LABEL[status]}</small>
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-[1fr_320px]">
        <div className="rounded-[18px] border border-line bg-surface p-6">
          {status === "generating" ? (
            <>
              <h2 className="text-[22px] font-semibold">매장 장면을 생성하고 있어요</h2>
              <progress className="my-4 w-full accent-[var(--accent)]" />
              <p className="text-muted">이 화면을 나가도 ‘내 작업’에서 현재 상태를 찾을 수 있어요.</p>
              <Poll />
            </>
          ) : loadError ? (
            <>
              <h2 className="text-[22px] font-semibold">편집 화면을 열지 못했어요</h2>
              <p role="alert" className="mt-2 text-accent">{loadError}</p>
            </>
          ) : (
            <>
              <h2 className="text-[22px] font-semibold">검토 대기</h2>
              <p className="mt-2 text-muted">생성이 끝나면 이곳에서 합성 면을 지정하고 로고를 편집해요.</p>
            </>
          )}
        </div>
        <aside className="rounded-[18px] border border-line bg-surface p-6">
          <h2 className="text-[17px] font-semibold">{c.target}</h2>
          <div className="my-2">{details}</div>
        </aside>
      </div>
    </section>
  );
}
