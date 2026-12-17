"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Line } from "@/components/ui";
import { deleteJob, renameJob } from "../actions";

export function JobActions({ id, name, photos, redirectAfterDelete }: { id: string; name: string; photos: number; redirectAfterDelete?: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);

  async function rename() {
    const v = window.prompt("작업 이름", name);
    if (v === null) return;
    const r = await renameJob(id, v);
    if (!r.ok) setErr(r.error); else router.refresh();
  }
  async function remove() {
    // F47: 삭제 전 포함된 범위를 확인한다.
    if (!window.confirm(`“${name}” 작업과 사진 ${photos}장, 로고가 삭제돼요. 삭제할까요?`)) return;
    const r = await deleteJob(id);
    if (!r.ok) return setErr(r.error);
    if (redirectAfterDelete) router.push("/jobs"); else router.refresh();
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Line className="min-h-9 text-sm" onClick={rename}>이름 변경</Line>
      <Line className="min-h-9 text-sm" onClick={remove}>삭제</Line>
      {err && <small role="alert" className="w-full text-accent">{err}</small>}
    </div>
  );
}
