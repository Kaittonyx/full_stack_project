"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Ссылка на вход, которая после входа вернёт на текущую страницу
export default function LoginBackLink({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn btn-primary">
      {children}
    </Link>
  );
}
