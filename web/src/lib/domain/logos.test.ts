import { describe, expect, it } from "vitest";
import { fromSlot, toSlot, type LogoMeta, type LogoSlot, type Quad } from "./editor-types";
import {
  MAX_LOGO_BYTES, applyFirstLogoToPending, checkLogoBytes, checkPng, checkSvg, defaultLogo, isLogoPath,
  parseDeleteChoice, planLogoDelete, resolveNewCutSlot, settleSlot, validateLogoFile, type CutSlotView,
} from "./logos";

const PNG_1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const PLANE: Quad = [[10, 10], [60, 12], [58, 40], [8, 38]];
const A: LogoMeta = { id: "A", position: 1, name: "A" };
const B: LogoMeta = { id: "B", position: 2, name: "B" };
const C: LogoMeta = { id: "C", position: 3, name: "C" };
const pending: LogoSlot = { kind: "pending" };
const cleared: LogoSlot = { kind: "cleared" };
const applied = (logoId: string): LogoSlot => ({ kind: "applied", logoId });

describe("validateLogoFile (F02)", () => {
  it("PNG·SVG는 10MB까지 통과", () => {
    expect(validateLogoFile({ name: "logo.png", type: "image/png", size: 1 })).toBeNull();
    expect(validateLogoFile({ name: "LOGO.SVG", type: "image/svg+xml", size: MAX_LOGO_BYTES })).toBeNull();
  });
  it("확장자와 MIME이 모두 맞아야 한다", () => {
    expect(validateLogoFile({ name: "logo.jpg", type: "image/jpeg", size: 10 })).toMatch(/PNG 또는 SVG/);
    expect(validateLogoFile({ name: "logo.png", type: "image/svg+xml", size: 10 })).toMatch(/PNG 또는 SVG/);
    expect(validateLogoFile({ name: "logo.svg.exe", type: "image/svg+xml", size: 10 })).toMatch(/PNG 또는 SVG/);
    expect(validateLogoFile({ name: "logo.png", type: "", size: 10 })).toMatch(/PNG 또는 SVG/);
  });
  it("빈 파일과 10MB 초과는 파일 이름과 함께 거절", () => {
    expect(validateLogoFile({ name: "a.png", type: "image/png", size: 0 })).toMatch(/^a\.png: 빈 파일/);
    expect(validateLogoFile({ name: "a.png", type: "image/png", size: MAX_LOGO_BYTES + 1 })).toMatch(/10MB/);
  });
});

describe("isLogoPath", () => {
  const u = "3f1c2a9e-1111-4222-8333-444455556666", j = "9a9a9a9a-1111-4222-8333-444455556666";
  it("본인·해당 작업 폴더의 PNG·SVG만 허용", () => {
    expect(isLogoPath(u, j, `${u}/${j}/abc-1.png`)).toBe(true);
    expect(isLogoPath(u, j, `${u}/${j}/abc.svg`)).toBe(true);
  });
  it("경로 조작·다른 소유자·다른 작업·하위 폴더·다른 형식은 거부", () => {
    expect(isLogoPath(u, j, `${u}/${j}/../x.png`)).toBe(false);
    expect(isLogoPath(u, j, `${u}/${j}/..png`)).toBe(false);
    expect(isLogoPath(u, j, `other/${j}/x.png`)).toBe(false);
    expect(isLogoPath(u, j, `${u}/other/x.png`)).toBe(false);
    expect(isLogoPath(u, j, `${u}/${j}/a/b.png`)).toBe(false);
    expect(isLogoPath(u, j, `${u}/${j}/x.html`)).toBe(false);
    expect(isLogoPath(u, j, `${u}/${j}/로고.png`)).toBe(false);
    expect(isLogoPath(u, j, null)).toBe(false);
  });
});

describe("checkPng / checkLogoBytes", () => {
  it("정상 PNG 통과", () => {
    expect(checkPng(PNG_1x1)).toBeNull();
    expect(checkLogoBytes("png", PNG_1x1)).toBeNull();
  });
  it("시그니처가 틀리거나 크기가 0이면 손상으로 거절", () => {
    expect(checkPng(new TextEncoder().encode("<svg></svg> not a png at all"))).toMatch(/손상/);
    const zeroWidth = Uint8Array.from(PNG_1x1);
    zeroWidth.set([0, 0, 0, 0], 16);
    expect(checkPng(zeroWidth)).toMatch(/손상/);
    expect(checkPng(PNG_1x1.subarray(0, 20))).toMatch(/손상/);
  });
  it("서버도 크기를 다시 확인", () => {
    expect(checkLogoBytes("png", new Uint8Array(0))).toMatch(/빈 파일/);
    expect(checkLogoBytes("svg", new Uint8Array(MAX_LOGO_BYTES + 1))).toMatch(/10MB/);
  });
  it("UTF-8이 아닌 SVG는 읽을 수 없음", () => {
    expect(checkLogoBytes("svg", Uint8Array.from([0x3c, 0x73, 0x76, 0x67, 0xff, 0xfe]))).toMatch(/읽을 수 없/);
  });
});

describe("checkSvg (F02) — 일반 벡터 SVG는 통과", () => {
  const ok = {
    figma: `<svg width="120" height="40" viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg">
<g clip-path="url(#clip0_1_2)"><path d="M0 0H120V40H0Z" fill="#111"/></g>
<defs><clipPath id="clip0_1_2"><rect width="120" height="40" fill="white"/></clipPath></defs></svg>`,
    illustrator: `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 27.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg version="1.1" id="Layer_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px"
  viewBox="0 0 100 100" style="enable-background:new 0 0 100 100;" xml:space="preserve">
<style type="text/css">.st0{fill:url(#SVGID_1_);} .st1{font-family:'NotoSansKR';}</style>
<linearGradient id="SVGID_1_" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="100">
  <stop offset="0" style="stop-color:#E60012"/><stop offset="1" style="stop-color:#000"/></linearGradient>
<linearGradient id="g2" xlink:href="#SVGID_1_"/>
<path class="st0" d="M10,10h80v80H10z"/><text class="st1" x="10" y="50">대한</text></svg>`,
    inkscape: `<svg xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
  xmlns="http://www.w3.org/2000/svg" sodipodi:docname="logo.svg" inkscape:version="1.3"><circle cx="5" cy="5" r="4" inkscape:label="dot"/></svg>`,
    embeddedImage: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
<defs><image id="i0" width="1" height="1" xlink:href="data:image/png;base64,iVBORw0KGgo="/></defs><use xlink:href="#i0"/></svg>`,
    bom: `﻿<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`,
  };
  for (const [name, svg] of Object.entries(ok)) it(name, () => expect(checkSvg(svg)).toBeNull());
});

describe("checkSvg (F02) — 스크립트·외부 참조·손상은 거절", () => {
  const wrap = (inner: string, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg"${attrs}><rect width="1" height="1"/>${inner}</svg>`;
  const script: Record<string, string> = {
    scriptTag: wrap(`<script>alert(1)</script>`),
    prefixedScript: wrap(`<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>`),
    commentedScript: wrap(`<!-- <script>alert(1)</script> -->`),
    onload: wrap("", ` onload="alert(1)"`),
    slashOnload: `<svg/onload=alert(1)><rect/></svg>`,
    onclickOnShape: wrap(`<rect onclick = "alert(1)"/>`),
    javascriptHref: wrap(`<a href="javascript:alert(1)"><rect/></a>`),
    encodedJavascript: wrap(`<a xlink:href="&#106;avascript:alert(1)"><rect/></a>`),
    splitJavascript: wrap(`<a href="java&#x09;script:alert(1)"><rect/></a>`),
    foreignObject: wrap(`<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>`),
    handler: wrap(`<handler type="application/ecmascript">alert(1)</handler>`),
    animateHref: wrap(`<a><animate attributeName="href" values="https://evil.example"/><rect/></a>`),
    setJavascript: wrap(`<set attributeName="xlink:href" to="javascript:alert(1)"/>`),
    iframe: wrap(`<iframe src="https://evil.example"/>`),
  };
  const external: Record<string, string> = {
    entity: `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${wrap("<text>&x;</text>")}`,
    entityBomb: `<!DOCTYPE svg [<!ENTITY a "aaaa">]>${wrap("")}`,
    httpImage: wrap(`<image href="https://evil.example/a.png"/>`),
    relativeUse: wrap(`<use xlink:href="other.svg#icon"/>`),
    protocolRelative: wrap(`<image xlink:href="//evil.example/a.png"/>`),
    fileImage: wrap(`<image xlink:href="file:///home/me/logo.png"/>`),
    dataHtml: wrap(`<a href="data:text/html,<b>x</b>"><rect/></a>`),
    nestedSvgData: wrap(`<image href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/>`),
    linkCss: wrap(`<link xmlns="http://www.w3.org/1999/xhtml" rel="stylesheet" href="https://evil.example/a.css"/>`),
    urlHttp: wrap(`<rect fill="url(https://evil.example/p.svg#g)"/>`),
    urlQuoted: wrap(`<style>rect{fill:url( '//evil.example/x' )}</style>`),
    cssImport: wrap(`<style>@import "https://evil.example/a.css";</style>`),
    xmlStylesheet: `<?xml-stylesheet href="https://evil.example/a.css"?>${wrap("")}`,
    emptyHref: wrap(`<use href=""/>`),
  };
  const broken: Record<string, string> = {
    empty: "",
    whitespace: "   \n ",
    htmlRoot: `<html><body><svg><rect/></svg></body></html>`,
    notXml: "PNG\x00\x01binary",
    noShapes: `<svg xmlns="http://www.w3.org/2000/svg"><g></g></svg>`,
  };
  for (const [name, svg] of Object.entries(script)) it(`스크립트: ${name}`, () => expect(checkSvg(svg)).toMatch(/스크립트/));
  for (const [name, svg] of Object.entries(external)) it(`외부 참조: ${name}`, () => expect(checkSvg(svg)).toMatch(/외부 파일/));
  for (const [name, svg] of Object.entries(broken)) it(`손상·빈 파일: ${name}`, () => expect(checkSvg(svg)).toMatch(/읽을 수 없|빈 SVG/));
});

describe("defaultLogo (F34)", () => {
  it("등록 순서상 가장 앞선 로고가 기본(배열 순서와 무관)", () => {
    expect(defaultLogo([C, A, B])).toBe(A);
    expect(defaultLogo([C, B])).toBe(B);
    expect(defaultLogo([])).toBeNull();
  });
});

describe("settleSlot / resolveNewCutSlot (F34·F35)", () => {
  it("면을 확정한 대기 컷은 기본 로고, 로고가 없으면 대기 유지", () => {
    expect(settleSlot(pending, true, [B, A])).toEqual(applied("A"));
    expect(settleSlot(pending, true, [])).toEqual(pending);
    expect(resolveNewCutSlot([C, B])).toEqual(applied("B"));
  });
  it("면이 없으면 대기, 해제·적용 컷은 그대로", () => {
    expect(settleSlot(pending, false, [A])).toEqual(pending);
    expect(settleSlot(cleared, true, [A])).toEqual(cleared);
    expect(settleSlot(applied("B"), true, [A, B])).toEqual(applied("B"));
  });
});

describe("applyFirstLogoToPending (F35)", () => {
  it("첫 로고는 면이 확정된 대기 컷에만 즉시 적용", () => {
    const cuts: CutSlotView[] = [
      { id: "withPlane", slot: pending, plane: PLANE },
      { id: "noPlane", slot: pending, plane: null },
      { id: "cleared", slot: cleared, plane: PLANE },
      { id: "applied", slot: applied("X"), plane: PLANE },
    ];
    expect(applyFirstLogoToPending(cuts, [A])).toEqual([{ id: "withPlane", slot: applied("A") }]);
    expect(applyFirstLogoToPending(cuts, [])).toEqual([]);
  });
});

describe("F36 검증 예시", () => {
  it("A, B 등록 → 세 컷 모두 A → 2번 B·3번 해제 → C 추가 후 다시 열면 A, B, 빈 상태 → 네 번째 컷은 A", () => {
    let logos = [A, B];
    let cuts: CutSlotView[] = ["c1", "c2", "c3"].map((id) => ({ id, slot: pending, plane: null }));
    cuts = cuts.map((c) => ({ ...c, plane: PLANE, slot: settleSlot(c.slot, true, logos) }));
    expect(cuts.map((c) => c.slot)).toEqual([applied("A"), applied("A"), applied("A")]);

    cuts[1] = { ...cuts[1], slot: applied("B") };
    cuts[2] = { ...cuts[2], slot: cleared };
    logos = [...logos, C];
    expect(applyFirstLogoToPending(cuts, logos)).toEqual([]);

    const reopened = cuts.map((c) => {
      const row = fromSlot(c.slot);
      return toSlot(row.logo_id, row.logo_cleared);
    });
    expect(reopened).toEqual([applied("A"), applied("B"), cleared]);
    expect(resolveNewCutSlot(logos)).toEqual(applied("A"));
  });
});

describe("planLogoDelete (F22·F36)", () => {
  const cuts = [
    { id: "c1", target: "정면 간판", slot: applied("A"), plane: PLANE },
    { id: "c2", target: "입간판", slot: applied("B"), plane: PLANE },
    { id: "c3", target: "유리창", slot: applied("A"), plane: PLANE },
    { id: "c4", target: "메뉴판", slot: cleared, plane: PLANE },
  ];
  it("연결된 컷 목록을 그대로 돌려준다(개수·이름 표시)", () => {
    const p = planLogoDelete(cuts, [A, B, C], "A", { kind: "unlink" });
    expect(p.ok && p.linked.map((c) => c.target)).toEqual(["정면 간판", "유리창"]);
  });
  it("대체 파일을 지정하면 연결된 컷이 그 로고로 바뀐다", () => {
    const p = planLogoDelete(cuts, [A, B, C], "A", { kind: "replace", logoId: "C" });
    expect(p.ok && p.slot).toEqual(applied("C"));
  });
  it("연결 해제는 빈 상태로 두고, 이후 로고 등록 때 다시 채우지 않는다", () => {
    const p = planLogoDelete(cuts, [A, B, C], "A", { kind: "unlink" });
    if (!p.ok) throw new Error(p.error);
    expect(p.slot).toEqual(cleared);
    const after = cuts.map((c) => (p.linked.includes(c) ? { ...c, slot: p.slot } : c));
    expect(applyFirstLogoToPending(after, [B, C])).toEqual([]);
  });
  it("기본 로고를 지우면 다음 등록 로고가 이후 새 컷의 기본", () => {
    const p = planLogoDelete(cuts, [A, B, C], "A", { kind: "unlink" });
    expect(p.ok && p.nextDefault).toBe(B);
    expect(resolveNewCutSlot([B, C])).toEqual(applied("B"));
  });
  it("없는 로고, 자기 자신이나 목록 밖 로고로 대체는 거부", () => {
    expect(planLogoDelete(cuts, [A, B], "Z", { kind: "unlink" }).ok).toBe(false);
    expect(planLogoDelete(cuts, [A, B], "A", { kind: "replace", logoId: "A" }).ok).toBe(false);
    expect(planLogoDelete(cuts, [A, B], "A", { kind: "replace", logoId: "C" }).ok).toBe(false);
  });
});

describe("parseDeleteChoice", () => {
  it("두 가지 선택만 받는다", () => {
    expect(parseDeleteChoice({ kind: "unlink" })).toEqual({ kind: "unlink" });
    expect(parseDeleteChoice({ kind: "replace", logoId: "x" })).toEqual({ kind: "replace", logoId: "x" });
    expect(parseDeleteChoice({ kind: "replace" })).toBeNull();
    expect(parseDeleteChoice({ kind: "drop" })).toBeNull();
    expect(parseDeleteChoice("unlink")).toBeNull();
  });
});
