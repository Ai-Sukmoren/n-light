import Link from "next/link";
import { Suspense } from "react";
import { categoriesIn } from "@nlight/catalog/categories";
import { getT } from "@/lib/i18n/server";
import { localCategories } from "@/lib/i18n/shared";
import { Logo } from "./Logo";
import { Prefs } from "./Prefs";
import { SearchBox, type SearchEntry } from "./SearchBox";

function SearchFallback() {
  // Same footprint as the live box, so nothing shifts while it hydrates.
  return <div className="h-11 w-full rounded-full border border-ivory-300 bg-white" />;
}

export async function SiteHeader({ entries }: { entries: SearchEntry[] }) {
  const { lang, t } = await getT();
  const cats = localCategories(categoriesIn(entries), lang).map(({ slug, name }) => ({ slug, name }));
  return (
    <header className="sticky top-0 z-40 border-b border-forest/10 bg-ivory/85 backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto grid max-w-7xl grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-8 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <Link href="/" className="-my-1 block transition-opacity hover:opacity-80" aria-label={t.nav.home}>
          <Logo decorative className="h-10 sm:h-11" />
        </Link>
        <div className="flex items-center justify-self-end gap-1 sm:gap-3 md:order-3">
          <nav aria-label={t.nav.main}>
            <ul className="flex gap-0.5 sm:gap-1">
              {t.nav.items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="relative block whitespace-nowrap px-1.5 py-2 text-sm font-medium text-ink after:absolute after:inset-x-1.5 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-forest after:transition-transform after:duration-300 hover:text-forest hover:after:scale-x-100 sm:px-3 sm:text-[15px] sm:after:inset-x-3">
                    <span className="lg:hidden">{item.short}</span>
                    <span className="hidden lg:inline">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Prefs className="hidden md:flex" />
        </div>
        {/* On phones the switches sit beside the search box, so the top row stays on one line. */}
        <div className="col-span-2 flex items-center gap-2 md:order-2 md:col-span-1">
          <div className="min-w-0 flex-1">
            <Suspense fallback={<SearchFallback />}>
              <SearchBox entries={entries} cats={cats} />
            </Suspense>
          </div>
          <Prefs className="flex md:hidden" />
        </div>
      </div>
      <nav aria-label={t.nav.cats} className="border-t border-forest/10">
        <ul className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 sm:px-8">
          {cats.map((c) => (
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
