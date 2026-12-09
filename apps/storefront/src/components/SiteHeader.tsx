import Link from "next/link";
import { Suspense } from "react";
import { categoriesIn } from "@nlight/catalog/categories";
import { nav } from "@/lib/nav";
import { SearchBox, type SearchEntry } from "./SearchBox";

function SearchFallback() {
  // Same footprint as the live box, so nothing shifts while it hydrates.
  return <div className="h-11 w-full rounded-full border border-ivory-300 bg-white" />;
}

export function SiteHeader({ entries }: { entries: SearchEntry[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-ivory-300 bg-ivory/95 backdrop-blur">
      <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <Link href="/" className="font-display text-2xl font-bold tracking-wide text-forest" aria-label="N-light หน้าแรก">
          N<span className="text-glow">·</span>light
        </Link>
        <nav aria-label="เมนูหลัก" className="justify-self-end md:order-3">
          <ul className="flex gap-0.5 sm:gap-1">
            {nav.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="block whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium text-ink hover:bg-ivory-200 sm:px-3 sm:text-[15px]">
                  <span className="sm:hidden">{item.short}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="col-span-2 md:order-2 md:col-span-1">
          <Suspense fallback={<SearchFallback />}>
            <SearchBox entries={entries} />
          </Suspense>
        </div>
      </div>
      <nav aria-label="หมวดสินค้า" className="border-t border-ivory-300/70">
        <ul className="no-scrollbar mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
          {categoriesIn(entries).map((c) => (
            <li key={c.slug} className="shrink-0">
              <Link href={`/products?cat=${c.slug}`} className="block px-3 py-2 text-sm text-ink/80 hover:text-forest">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
