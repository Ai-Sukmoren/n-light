import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { categoriesIn } from "@nlight/catalog/categories";
import {
  applyFilters,
  filtersToQuery,
  hasFilters,
  parseFilters,
  PRICE_BANDS,
  type Filters,
  type Sort,
} from "@nlight/catalog/search";
import { GRID, ProductCard } from "@/components/ProductCard";
import { FilterDrawer } from "@/components/FilterDrawer";
import { ResultsRegion } from "@/components/ResultsRegion";
import { ScrollMemory } from "@/components/ScrollMemory";
import { getPublicCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { localCategories } from "@/lib/i18n/shared";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { lang, t } = await getT();
  const f = parseFilters(await searchParams);
  if (f.q) return { title: t.list.searchMeta(f.q) };
  const cat = localCategories(categoriesIn(await getPublicCatalog()), lang).find((c) => c.slug === f.cat);
  return { title: cat ? cat.name : t.list.all };
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      scroll={false}
      className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors ${
        active ? "border-forest bg-forest text-ivory" : "border-forest/15 bg-white/70 text-ink hover:border-forest/60"
      }`}
    >
      {children}
    </Link>
  );
}

const url = (f: Partial<Filters>) => `/products${filtersToQuery(f)}`;

export default async function ProductsPage({ searchParams }: Props) {
  const { lang, t } = await getT();
  const L = t.list;
  const f = parseFilters(await searchParams);
  const all = await getPublicCatalog();
  const results = applyFilters(all, f);
  const query = filtersToQuery(f).slice(1); // carried to product pages for "back to results"
  const visible = localCategories(categoriesIn(all), lang);
  const cat = visible.find((c) => c.slug === f.cat);
  const title = f.q ? L.searchTitle(f.q) : (cat?.name ?? L.all);

  const activeExtras = (f.min != null || f.max != null ? 1 : 0) + (f.sort !== "recommended" ? 1 : 0);

  const priceAndSort = (
    <div className="space-y-7">
      <fieldset>
        <legend className="eyebrow mb-3 text-forest-500">{L.priceRange}</legend>
        <div className="flex flex-wrap gap-2">
          {PRICE_BANDS.map((b, i) => {
            const active = f.min === b.min && f.max === b.max;
            return (
              <Chip key={b.label} href={url(active ? { ...f, min: null, max: null } : { ...f, min: b.min, max: b.max })} active={active}>
                {L.bands[i] ?? b.label}
              </Chip>
            );
          })}
        </div>
        <Form action="/products" className="mt-4 flex flex-wrap items-end gap-2" aria-label={L.customPrice}>
          {f.q && <input type="hidden" name="q" value={f.q} />}
          {f.cat && <input type="hidden" name="cat" value={f.cat} />}
          {f.sort !== "recommended" && <input type="hidden" name="sort" value={f.sort} />}
          <label className="text-sm">
            <span className="block text-ink/65">{L.min}</span>
            <input name="min" inputMode="numeric" pattern="\d*" defaultValue={f.min ?? ""} key={`min-${f.min}`} className="h-11 w-24 rounded-sm border border-forest/20 bg-white px-3" />
          </label>
          <label className="text-sm">
            <span className="block text-ink/65">{L.max}</span>
            <input name="max" inputMode="numeric" pattern="\d*" defaultValue={f.max ?? ""} key={`max-${f.max}`} className="h-11 w-24 rounded-sm border border-forest/20 bg-white px-3" />
          </label>
          <button type="submit" className="h-11 rounded-full bg-forest px-5 text-sm font-bold text-ivory transition hover:bg-forest-700 active:scale-95">
            {L.apply}
          </button>
        </Form>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3 text-forest-500">{L.sortBy}</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label={L.sortBy}>
          {(Object.keys(L.sorts) as Sort[]).map((s) => (
            <Chip key={s} href={url({ ...f, sort: s })} active={f.sort === s}>
              {L.sorts[s]}
            </Chip>
          ))}
        </div>
      </fieldset>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-10">
      <nav aria-label={L.breadcrumb} className="text-sm text-ink/55">
        <Link href="/" className="hover:underline">{L.home}</Link> <span aria-hidden>›</span> {L.crumb}
      </nav>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b border-forest/10 pb-6">
        <div>
          <h1 className="font-display text-4xl font-bold text-forest sm:text-5xl">{title}</h1>
          {all.length > 0 && (
            <p className="mt-2 text-ink/65" aria-live="polite">
              {results.length > 0 ? L.found(results.length) : L.none} · {L.priceNote}
            </p>
          )}
        </div>
        {hasFilters(f) && results.length > 0 && (
          <Link href="/products" className="text-sm font-bold text-forest underline decoration-champagne underline-offset-4">{L.clear}</Link>
        )}
      </div>

      {all.length === 0 ? (
        <div className="mt-10 border border-forest/10 bg-white/70 p-10 text-center">
          <p className="font-display text-2xl font-bold text-forest">{L.emptyTitle}</p>
          <p className="mt-2 text-ink/75">{L.emptyBody}</p>
          <Link href="/contact" className="mt-4 inline-block font-medium text-forest-700 underline underline-offset-4">
            {L.emptyLink}
          </Link>
        </div>
      ) : (
        <div className="mt-6 lg:grid lg:grid-cols-[15rem_1fr] lg:gap-12">
          {/* Desktop: sticky sidebar. */}
          <aside aria-label={L.filters} className="hidden lg:block">
            <div className="sticky top-32 space-y-7">
              <nav aria-label={t.nav.cats}>
                <p className="eyebrow mb-3 text-forest-500">{L.cat}</p>
                <ul className="space-y-1">
                  {[{ slug: "", name: L.allCats }, ...visible].map((c) => {
                    const active = f.cat === c.slug;
                    return (
                      <li key={c.slug || "all"}>
                        <Link href={url({ ...f, cat: c.slug as Filters["cat"] })} scroll={false} aria-current={active ? "true" : undefined} className={`flex items-center justify-between border-l-2 py-1.5 pl-3 transition-colors ${active ? "border-forest font-bold text-forest" : "border-transparent text-ink/75 hover:border-forest/30 hover:text-forest"}`}>
                          {c.name}
                          <span className="text-xs text-ink/45">{c.slug ? all.filter((p) => p.category === c.slug).length : all.length}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
              {priceAndSort}
            </div>
          </aside>

          <div>
            {/* Mobile: category chips plus a sheet for price and sort. */}
            <section aria-label={L.filters} className="mb-6 space-y-3 lg:hidden">
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                <Chip href={url({ ...f, cat: "" })} active={!f.cat}>{L.allCats}</Chip>
                {visible.map((c) => (
                  <Chip key={c.slug} href={url({ ...f, cat: c.slug })} active={f.cat === c.slug}>
                    {c.name}
                  </Chip>
                ))}
              </div>
              <FilterDrawer active={activeExtras}>{priceAndSort}</FilterDrawer>
            </section>

            <ScrollMemory />
            <ResultsRegion count={results.length}>
              {results.length === 0 ? (
                <div className="border border-forest/10 bg-white/70 p-10 text-center">
                  <p className="font-display text-2xl font-bold text-forest">
                    {f.q ? L.noneFor(f.q) : L.noneFilters}
                  </p>
                  <p className="mt-2 text-ink/70">{L.noneHint}</p>
                  <Link href="/products" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-forest px-6 font-bold text-ivory hover:bg-forest-700">
                    {L.clear}
                  </Link>
                </div>
              ) : (
                <ul className={GRID.replace("lg:grid-cols-4", "lg:grid-cols-3 xl:grid-cols-4")}>
                  {results.map((p, i) => (
                    <li key={p.sku} className="flex">
                      <ProductCard product={p} lang={lang} back={query} priority={i < 2} />
                    </li>
                  ))}
                </ul>
              )}
            </ResultsRegion>
          </div>
        </div>
      )}
    </div>
  );
}
