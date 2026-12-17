// 운영자 촬영 자료(A01–A03, F24·F38·F43) 규칙.

export const PHOTO_TAGS = {
  industry: ["음식점", "카페", "베이커리"],
  building: ["단독주택 개조", "상가 1층", "한옥", "창고·공장", "복합상가"],
  material: ["붉은 벽돌", "노출 콘크리트", "한옥 목재", "제주 돌담", "미장·회벽", "통유리"],
  sign: ["정면 간판", "돌출간판", "입간판", "유리창", "외벽 표지판", "메뉴판"],
  composition: ["정면", "사선", "근접", "출입구", "주변 거리"],
  time: ["오전", "낮", "해 질 무렵", "야간"],
} as const;
export type TagKey = keyof typeof PHOTO_TAGS;
export const TAG_LABEL: Record<TagKey, string> = {
  industry: "업종", building: "건물 유형", material: "외장재", sign: "사인물", composition: "구도", time: "시간대",
};
export type Tags = Partial<Record<TagKey, string>>;

/** 알 수 없는 키·값은 버린다(서버 경계). */
export function parseTags(raw: unknown): Tags {
  const out: Tags = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const k of Object.keys(PHOTO_TAGS) as TagKey[]) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && (PHOTO_TAGS[k] as readonly string[]).includes(v)) out[k] = v;
  }
  return out;
}

export const FLAGS = ["active", "approved_for_reference", "approved_for_training", "commercial_use_confirmed"] as const;
export type Flag = (typeof FLAGS)[number];
export const FLAG_LABEL: Record<Flag, string> = {
  active: "활성",
  approved_for_reference: "생성 참고용 승인",
  approved_for_training: "학습용 승인",
  commercial_use_confirmed: "상업적 사용 범위 확인",
};

/** 사용 범위 확인을 철회하면 두 승인도 함께 철회한다(F43: 신규 작업에서 즉시 제외). */
export function flagPatch(flag: Flag, value: boolean): Partial<Record<Flag, boolean>> {
  if (flag === "commercial_use_confirmed" && !value)
    return { commercial_use_confirmed: false, approved_for_reference: false, approved_for_training: false };
  return { [flag]: value };
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

export function checkImage(f: { type: string; size: number; name: string }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(f.type)) return `${f.name}: JPG·PNG·WebP만 올릴 수 있어요.`;
  if (f.size === 0) return `${f.name}: 빈 파일이에요.`;
  if (f.size > MAX_PHOTO_BYTES) return `${f.name}: 파일당 15MB 이하로 올려 주세요.`;
  return null;
}

/** 서버는 클라이언트가 보낸 스토리지 경로가 해당 매장 폴더 안인지 확인한다. */
export function isShopPath(shopId: string, path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.startsWith(`shops/${shopId}/`) &&
    !path.includes("..") &&
    /^shops\/[\w-]+\/[\w.-]+$/.test(path)
  );
}

/** DB 제약 위반을 운영자가 이해할 문구로 바꾼다. */
export function approvalError(code: string | undefined): string {
  return code === "23514"
    ? "승인하려면 상업적 사용 범위를 확인하고, 생성 참고용은 비식별 사본도 있어야 해요."
    : "변경하지 못했어요. 다시 시도해 주세요.";
}
