"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackVisit } from "@/lib/audit-actions";

// Невидимый компонент: сообщает серверу, какой раздел открыл вошедший пользователь.
export default function PageTracker({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || last.current === pathname) return;
    last.current = pathname;
    trackVisit(pathname).catch(() => {});
  }, [enabled, pathname]);

  return null;
}
