"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import {
  FLAGS, approvalError, flagPatch, isShopPath, parseTags, type Flag,
} from "@/lib/domain/admin";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** 서버 액션도 직접 호출될 수 있으므로 매번 운영자 권한을 확인한다. */
async function operator() {
  const user = await currentUser();
  if (!user) return null;
  const s = await supabaseServer();
  const { data } = await s.from("profiles").select("is_operator").eq("id", user.id).single();
  return data?.is_operator ? { user, s } : null;
}
const DENIED = { ok: false as const, error: "운영자 권한이 필요해요." };

async function audit(actor: string, action: string, target: string, detail: object = {}) {
  await supabaseAdmin().from("audit_log").insert({ actor_id: actor, action, target, detail });
}

export async function createShop(label: string): Promise<Result<{ id: string }>> {
  const op = await operator();
  if (!op) return DENIED;
  const name = label.trim().slice(0, 60);
  if (!name) return { ok: false, error: "매장 이름을 입력해 주세요." };
  const { data, error } = await op.s.from("shops").insert({ label: name }).select("id").single();
  if (error || !data) return { ok: false, error: "매장을 등록하지 못했어요." };
  await audit(op.user.id, "shop.create", data.id, { label: name });
  revalidatePath("/admin");
  return { ok: true, id: data.id };
}

export interface PhotoInput {
  shopId: string; originalPath: string; redactedPath: string; tags: unknown; description: string;
}

/** 브라우저가 스토리지에 올린 두 파일을 사진 한 건으로 등록한다. 승인 상태는 항상 미승인으로 시작한다. */
export async function registerPhoto(input: PhotoInput): Promise<Result<{ id: string }>> {
  const op = await operator();
  if (!op) return DENIED;
  if (!isShopPath(input.shopId, input.originalPath) || !isShopPath(input.shopId, input.redactedPath))
    return { ok: false, error: "파일 경로가 올바르지 않아요." };
  const { data, error } = await op.s.from("reference_photos").insert({
    shop_id: input.shopId, original_path: input.originalPath, redacted_path: input.redactedPath,
    tags: parseTags(input.tags), description: String(input.description ?? "").slice(0, 500),
  }).select("id").single();
  if (error || !data) return { ok: false, error: "사진을 등록하지 못했어요." };
  await audit(op.user.id, "photo.register", data.id, { shopId: input.shopId });
  revalidatePath(`/admin/shops/${input.shopId}`);
  return { ok: true, id: data.id };
}

export async function updatePhoto(id: string, tags: unknown, description: string): Promise<Result> {
  const op = await operator();
  if (!op) return DENIED;
  const { data, error } = await op.s.from("reference_photos")
    .update({ tags: parseTags(tags), description: String(description ?? "").slice(0, 500) })
    .eq("id", id).select("id, shop_id");
  if (error || !data?.length) return { ok: false, error: "저장하지 못했어요." };
  await audit(op.user.id, "photo.update", id);
  revalidatePath(`/admin/shops/${data[0].shop_id}`);
  return { ok: true };
}

/** 승인·활성·사용 범위 변경. 제약(사용 범위 확인, 사본 존재)은 DB가 최종 강제한다. */
export async function setFlag(id: string, flag: string, value: boolean): Promise<Result> {
  const op = await operator();
  if (!op) return DENIED;
  if (!(FLAGS as readonly string[]).includes(flag) || typeof value !== "boolean")
    return { ok: false, error: "요청 형식이 올바르지 않아요." };
  const patch = flagPatch(flag as Flag, value);
  const { data, error } = await op.s.from("reference_photos").update(patch).eq("id", id).select("id, shop_id");
  if (error) return { ok: false, error: approvalError(error.code) };
  if (!data?.length) return { ok: false, error: "사진을 찾을 수 없어요." };
  await audit(op.user.id, `photo.${flag}`, id, patch);
  revalidatePath(`/admin/shops/${data[0].shop_id}`);
  return { ok: true };
}
