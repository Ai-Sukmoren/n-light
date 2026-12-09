import { getT } from "@/lib/i18n/server";
import { GRID, ProductCardSkeleton } from "@/components/ProductCard";

/** Shown while search results load; cards keep their final size so nothing jumps. */
export default async function Loading() {
  const label = (await getT()).t.list.loading;
  return (
    <div className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10" aria-busy="true" aria-label={label}>
      <div className="skeleton h-4 w-32 rounded" />
      <div className="skeleton mt-3 h-9 w-56 rounded" />
      <div className="skeleton mt-3 h-4 w-40 rounded" />
      <div className="mt-6 flex gap-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9 w-24 shrink-0 rounded-full" />)}
      </div>
      <ul className={`${GRID} mt-10`}>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="flex">
            <ProductCardSkeleton />
          </li>
        ))}
      </ul>
    </div>
  );
}
