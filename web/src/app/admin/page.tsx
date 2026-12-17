import Link from "next/link";
import { requireOperator } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { NewShop } from "./new-shop";

export default async function Admin() {
  await requireOperator("/admin");
  const s = await supabaseServer();
  const { data: shops, error } = await s
    .from("shops").select("id,label,created_at,reference_photos(count)").order("created_at", { ascending: false });
  if (error) throw new Error(`매장 목록을 불러오지 못했어요: ${error.message}`);

  return (
    <section className="pt-6">
      <h1 className="text-[22px] font-semibold">촬영 자료</h1>
      <p className="mb-5 mt-1 text-muted">매장별로 원본과 비식별 사본을 등록하고, 용도별로 승인해요.</p>
      <NewShop />
      {!shops?.length ? (
        <p className="mt-6 text-muted">아직 등록된 매장이 없어요.</p>
      ) : (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shops.map((sh) => (
            <li key={sh.id}>
              <Link href={`/admin/shops/${sh.id}`} className="block rounded-[14px] border border-line bg-surface p-4 hover:border-accent">
                <b className="block">{sh.label}</b>
                <small className="text-muted">사진 {sh.reference_photos?.[0]?.count ?? 0}장 · {new Date(sh.created_at).toLocaleDateString("ko-KR")}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
