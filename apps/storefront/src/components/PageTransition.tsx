"use client";

import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

/**
 * Soft fade-and-rise between pages. Keyed by pathname, so changing filters or search on the same
 * page does not animate the whole page; shared product images morph on their own (ProductCard).
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <ViewTransition key={path} enter="page" exit="page" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
