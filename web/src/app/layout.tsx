import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "./globals.css";
import { HeaderNav } from "@/components/header";

export const metadata: Metadata = {
  title: "대한목업상회",
  description: "국내 음식점·카페·베이커리 목업을 AI로 만들고 로고를 합성하세요.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <header className="mx-auto flex h-[78px] w-[min(1192px,91%)] items-center gap-2">
          <Link href="/" className="mr-5 text-[23px] font-black tracking-[-0.085em] text-accent">대한목업상회</Link>
          <Link href="/" className="rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-soft">새 목업 만들기</Link>
          <Suspense fallback={<span className="ml-auto" />}><HeaderNav /></Suspense>
        </header>
        <p className="mx-auto w-[min(1192px,91%)] rounded-xl bg-soft px-4 py-2 text-sm text-muted">
          <b className="text-ink">시험 버전</b> · 지금 만들어지는 사진은 실제 AI 결과가 아니라 예시 장면이에요.
        </p>
        <main className="mx-auto w-[min(1192px,91%)] pb-20">
          <Suspense fallback={<p className="pt-12 text-muted">불러오는 중…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
