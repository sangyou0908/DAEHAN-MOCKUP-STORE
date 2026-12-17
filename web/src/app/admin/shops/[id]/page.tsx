import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOperator } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PhotoCard, type Photo } from "./photo-card";
import { UploadForm } from "./upload-form";

export default async function ShopPage({ params }: PageProps<"/admin/shops/[id]">) {
  const { id } = await params;
  await requireOperator(`/admin/shops/${id}`);
  const s = await supabaseServer();
  const { data: shop } = await s.from("shops").select("id,label").eq("id", id).maybeSingle();
  if (!shop) notFound();
  const { data: photos, error } = await s.from("reference_photos").select("*").eq("shop_id", id).order("created_at", { ascending: false });
  if (error) throw new Error(`사진을 불러오지 못했어요: ${error.message}`);

  // 미리보기는 비식별 사본만 보여준다. 원본은 화면에 노출하지 않는다.
  const paths = (photos ?? []).map((p) => p.redacted_path).filter((p): p is string => !!p);
  const signed = paths.length ? (await s.storage.from("operator-assets").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlOf = new Map(signed.map((x) => [x.path, x.signedUrl]));

  return (
    <section className="pt-6">
      <Link href="/admin" className="rounded-lg px-3 py-2 text-muted hover:bg-soft">촬영 자료</Link>
      <h1 className="mt-2 text-[22px] font-semibold">{shop.label}</h1>
      <UploadForm shopId={shop.id} />
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {(photos ?? []).map((p) => (
          <li key={p.id}><PhotoCard photo={p as Photo} previewUrl={p.redacted_path ? urlOf.get(p.redacted_path) ?? null : null} /></li>
        ))}
      </ul>
      {!photos?.length && <p className="mt-6 text-muted">아직 등록된 사진이 없어요.</p>}
    </section>
  );
}
