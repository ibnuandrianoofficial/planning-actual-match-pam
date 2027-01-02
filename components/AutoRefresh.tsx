"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { nextMidnightWIB } from "@/lib/utils";

export default function AutoRefresh({ every }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = every ? setInterval(refresh, every) : undefined;
    let midnight: ReturnType<typeof setTimeout>;
    function scheduleMidnight() {
      midnight = setTimeout(() => {
        refresh();
        scheduleMidnight();
      }, nextMidnightWIB().getTime() - Date.now() + 100);
    }
    scheduleMidnight();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      clearTimeout(midnight);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, every]);
  return null;
}
