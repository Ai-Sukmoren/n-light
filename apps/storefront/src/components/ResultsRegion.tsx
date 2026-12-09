"use client";

import { usePendingNavigation } from "./NavProgress";
import { useT } from "./Prefs";
import { GRID, ProductCardSkeleton } from "./ProductCard";

const listing = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/products`;

/**
 * Product results that swap to same-size skeleton cards while a new search or filter loads.
 * (Next.js keeps the old page on screen during same-route navigations, so loading.tsx alone
 * would not show anything for a filter change.)
 */
export function ResultsRegion({ children, count }: { children: React.ReactNode; count: number }) {
  const pending = usePendingNavigation();
  const t = useT();
  if (pending?.pathname === listing) {
    return (
      <ul className={`${GRID} mt-4`} aria-busy="true" aria-label={t.loading}>
        {Array.from({ length: Math.min(Math.max(count, 4), 8) }, (_, i) => (
          <li key={i} className="flex">
            <ProductCardSkeleton />
          </li>
        ))}
      </ul>
    );
  }
  return children;
}
