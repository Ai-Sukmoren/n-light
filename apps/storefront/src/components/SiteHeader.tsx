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
    <header className="sticky top-0 z-40 border-b border-forest/10 bg-ivory/85 backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto grid max-w-7xl grid-cols-[auto_1fr] items-center gap-x-8 gap-y-2 px-5 py-3 sm:px-8 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <Link href="/" className="font-display text-[1.65rem] font-bold leading-none tracking-wide text-forest transition-opacity hover:opacity-80" aria-label="N-light หน้าแรก">
          N<span className="text-champagne">·</span>light
        </Link>
        <nav aria-label="เมนูหลัก" className="justify-self-end md:order-3">
          <ul className="flex gap-0.5 sm:gap-1">
            {nav.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="relative block whitespace-nowrap px-2 py-2 text-sm font-medium text-ink after:absolute after:inset-x-2 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-forest after:transition-transform after:duration-300 hover:text-forest hover:after:scale-x-100 sm:px-3 sm:text-[15px] sm:after:inset-x-3">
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
      <nav aria-label="หมวดสินค้า" className="border-t border-forest/10">
        <ul className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 sm:px-8">
          {categoriesIn(entries).map((c) => (
            <li key={c.slug} className="shrink-0">
              <Link href={`/products?cat=${c.slug}`} className="block px-3 py-2 text-[13px] tracking-wide text-ink/70 transition-colors hover:text-forest">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
