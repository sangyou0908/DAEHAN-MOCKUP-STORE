"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// 생성 중에는 상태를 주기적으로 다시 읽는다. 재접속해도 서버 상태가 기준이다(F49).
export function Poll() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
