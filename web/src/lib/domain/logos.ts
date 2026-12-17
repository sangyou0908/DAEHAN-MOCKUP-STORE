// 로고 파일 검사와 사진별 로고 선택 규칙(F02, F22, F34–F36). 브라우저와 서버가 함께 쓴다.
import type { LogoMeta, LogoSlot, Quad } from "./editor-types";

export const MAX_LOGO_BYTES = 10 * 1024 * 1024;

export type LogoKind = "png" | "svg";
const MIME: Record<LogoKind, string> = { png: "image/png", svg: "image/svg+xml" };

export function extKind(name: string): LogoKind | null {
  const m = /\.(png|svg)$/i.exec(name);
  return m ? (m[1].toLowerCase() as LogoKind) : null;
}

function sizeError(size: number): string | null {
  if (size <= 0) return "빈 파일이에요. 내용이 있는 파일을 골라 주세요.";
  if (size > MAX_LOGO_BYTES) return "파일당 10MB 이하로 줄여서 올려 주세요.";
  return null;
}

/** F02: 브라우저에서 고른 파일. 확장자와 MIME이 같은 형식(PNG·SVG)을 가리켜야 한다. */
export function validateLogoFile(f: { name: string; type: string; size: number }): string | null {
  const kind = extKind(f.name);
  if (!kind || MIME[kind] !== f.type) return `${f.name}: 투명 PNG 또는 SVG 파일만 올릴 수 있어요.`;
  const e = sizeError(f.size);
  return e && `${f.name}: ${e}`;
}

/** 서버는 클라이언트가 보낸 스토리지 경로가 본인·해당 작업 폴더 안의 PNG·SVG인지 확인한다. */
export function isLogoPath(ownerId: string, jobId: string, path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.startsWith(`${ownerId}/${jobId}/`) &&
    !path.includes("..") &&
    /^[\w-]+\/[\w-]+\/[\w.-]+$/.test(path) &&
    extKind(path) !== null
  );
}

// ── 업로드된 내용 검사 (서버) ──────────────────────────

const PNG_BROKEN = "PNG 파일이 손상됐어요. 이미지 프로그램에서 PNG로 다시 저장해 올려 주세요.";
const SVG_UNREADABLE = "SVG 파일을 읽을 수 없어요. 그래픽 프로그램에서 SVG로 다시 내보내 주세요.";
const SVG_EMPTY = "그림이 없는 빈 SVG예요. 로고가 보이는지 확인하고 다시 내보내 주세요.";
const SVG_SCRIPT = "스크립트나 동작 코드가 들어 있는 SVG는 올릴 수 없어요. 스크립트를 지우고 다시 내보내거나 PNG로 올려 주세요.";
const SVG_EXTERNAL = "외부 파일을 불러오는 SVG는 올릴 수 없어요. 이미지를 파일 안에 포함하고 글자는 윤곽선으로 바꿔 다시 내보내 주세요.";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** 시그니처와 첫 IHDR 청크(가로·세로 > 0)를 확인한다. */
export function checkPng(b: Uint8Array): string | null {
  if (b.length < 24 || !PNG_SIG.every((v, i) => b[i] === v)) return PNG_BROKEN;
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== "IHDR") return PNG_BROKEN;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return view.getUint32(16) > 0 && view.getUint32(20) > 0 ? null : PNG_BROKEN;
}

// XML 문자 참조를 한 번만 풀어 `&#106;avascript:` 같은 우회를 드러낸다.
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeRefs(s: string): string {
  return s.replace(/&(?:#(x[0-9a-f]+|\d+);?|(amp|lt|gt|quot|apos);)/gi, (_, num: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name.toLowerCase()];
    const n = num!.startsWith("x") || num!.startsWith("X") ? parseInt(num!.slice(1), 16) : parseInt(num!, 10);
    return n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

const isLocalRef = (v: string) => /^\s*(?:#|data:image\/(?:png|jpe?g|gif|webp)[;,])/i.test(v);
const ELEMENT = (names: string) => new RegExp(`<\\s*(?:[\\w.-]+:)?(?:${names})\\b`, "i");
const SCRIPT_ELEMENT = ELEMENT("script|foreignObject|handler|iframe|embed|object|audio|video");
const SHAPE_ELEMENT = ELEMENT("path|rect|circle|ellipse|line|polyline|polygon|text|image|use");

/**
 * F02: 스크립트·외부 참조가 있는 SVG를 거절한다. 허용 목록 방식이라 애매하면 거절한다.
 * 주석 안의 위험 요소도 거절한다(주석 처리 우회 방지).
 */
export function checkSvg(text: string): string | null {
  const root = /<([A-Za-z_][\w.-]*(?::[\w.-]+)?)/.exec(text.replace(/<!--[\s\S]*?-->/g, ""))?.[1];
  if (!root || !/^(?:[\w.-]+:)?svg$/i.test(root)) return SVG_UNREADABLE;

  const t = decodeRefs(text);
  // 공백·제어 문자(U+0000–U+0020)를 지워 `java\tscript:` 같은 분할을 붙인다.
  const compact = t.replace(/[^!-￿]+/g, "").toLowerCase();
  if (SCRIPT_ELEMENT.test(t) || /[\s"'/:]on[a-z]+\s*=/i.test(t)) return SVG_SCRIPT;
  if (/(?:java|vb)script:/.test(compact)) return SVG_SCRIPT;
  if (/attributename=["'](?:[\w.-]+:)?(?:href|on)/.test(compact)) return SVG_SCRIPT;
  if (/<!entity|<!doctype[^>]*\[|<\?xml-stylesheet|@import|image-set\(/.test(compact)) return SVG_EXTERNAL;
  for (const m of t.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/gi))
    if (!isLocalRef(m[1] ?? m[2] ?? m[3])) return SVG_EXTERNAL;
  for (const m of t.matchAll(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))/gi))
    if (!isLocalRef(m[1] ?? m[2] ?? m[3])) return SVG_EXTERNAL;
  if (!SHAPE_ELEMENT.test(t)) return SVG_EMPTY;
  return null;
}

/** 스토리지에서 받은 실제 바이트 검사. 브라우저 검사는 우회될 수 있어 서버에서 다시 한다. */
export function checkLogoBytes(kind: LogoKind, bytes: Uint8Array): string | null {
  const e = sizeError(bytes.length);
  if (e) return e;
  if (kind === "png") return checkPng(bytes);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return SVG_UNREADABLE;
  }
  return checkSvg(text);
}

// ── 로고 선택 규칙 (F34–F36) ──────────────────────────

/** F34: 등록 순서상 첫 번째(가장 작은 position) 로고가 기본. */
export function defaultLogo(logos: readonly LogoMeta[]): LogoMeta | null {
  return logos.reduce<LogoMeta | null>((min, l) => (!min || l.position < min.position ? l : min), null);
}

/**
 * F34·F35의 단일 규칙: 면이 확정된 '대기' 컷은 기본 로고를 받는다.
 * 해제(cleared)·적용(applied) 컷과 면이 없는 컷은 그대로 둔다.
 */
export function settleSlot(slot: LogoSlot, planeConfirmed: boolean, logos: readonly LogoMeta[]): LogoSlot {
  if (slot.kind !== "pending" || !planeConfirmed) return slot;
  const first = defaultLogo(logos);
  return first ? { kind: "applied", logoId: first.id } : slot;
}

/** 면을 막 확정한 새 컷의 로고 상태. */
export const resolveNewCutSlot = (logos: readonly LogoMeta[]): LogoSlot => settleSlot({ kind: "pending" }, true, logos);

export interface CutSlotView {
  id: string;
  slot: LogoSlot;
  plane: Quad | null;
}

/** F35: 로고 등록 후 기본 로고를 받아야 하는 컷(면이 확정된 대기 컷)과 새 상태. */
export function applyFirstLogoToPending(
  cuts: readonly CutSlotView[],
  logos: readonly LogoMeta[],
): { id: string; slot: LogoSlot }[] {
  return cuts.flatMap((c) => {
    const slot = settleSlot(c.slot, c.plane !== null, logos);
    return slot === c.slot ? [] : [{ id: c.id, slot }];
  });
}

// ── 사용 중인 로고 삭제 (F22) ─────────────────────────

/**
 * replace: 연결된 컷을 대체 로고로 바꾼다.
 * unlink: 연결된 컷을 'cleared'로 둔다. 빈 배경으로 표시하고, 이후 로고 등록 때 자동으로 채우지 않는다.
 */
export type DeleteChoice = { kind: "unlink" } | { kind: "replace"; logoId: string };

export function parseDeleteChoice(raw: unknown): DeleteChoice | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.kind === "unlink") return { kind: "unlink" };
  if (r.kind === "replace" && typeof r.logoId === "string") return { kind: "replace", logoId: r.logoId };
  return null;
}

/** 삭제 전 확인 화면과 서버 삭제가 같은 계획을 쓴다. linked는 연결된 컷(개수·이름 표시용). */
export function planLogoDelete<C extends { slot: LogoSlot }>(
  cuts: readonly C[],
  logos: readonly LogoMeta[],
  logoId: string,
  choice: DeleteChoice,
): { ok: true; linked: C[]; slot: LogoSlot; nextDefault: LogoMeta | null } | { ok: false; error: string } {
  if (!logos.some((l) => l.id === logoId)) return { ok: false, error: "로고를 찾을 수 없어요." };
  if (choice.kind === "replace" && (choice.logoId === logoId || !logos.some((l) => l.id === choice.logoId)))
    return { ok: false, error: "대체할 로고를 이 작업의 다른 로고에서 골라 주세요." };
  const linked = cuts.filter((c) => c.slot.kind === "applied" && c.slot.logoId === logoId);
  const slot: LogoSlot = choice.kind === "replace" ? { kind: "applied", logoId: choice.logoId } : { kind: "cleared" };
  return { ok: true, linked, slot, nextDefault: defaultLogo(logos.filter((l) => l.id !== logoId)) };
}
