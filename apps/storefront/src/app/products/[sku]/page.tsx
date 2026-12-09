import type { Metadata } from "next";
import Link from "next/link";
import { ViewTransition } from "react";
import { notFound } from "next/navigation";
import { categories } from "@nlight/catalog/categories";
import { filtersToQuery, parseFilters } from "@nlight/catalog/search";
import { BackToResults } from "@/components/BackToResults";
import { Gallery } from "@/components/Gallery";
import { GRID, ProductCard } from "@/components/ProductCard";
import { ProductArt } from "@/components/ProductArt";
import { getPublicCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { CATEGORY_EN, formatPrice, localSize } from "@/lib/i18n/shared";
import { productImageSrc } from "@/lib/images";
import { inquiryHref, parseRef, store } from "@/lib/store";

type Props = {
  params: Promise<{ sku: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function findProduct(sku: string) {
  const all = await getPublicCatalog();
  let decoded = sku;
  try {
    decoded = decodeURIComponent(sku);
  } catch {}
  return { all, product: all.find((p) => p.sku === decoded) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, t } = await getT();
  const { product } = await findProduct((await params).sku);
  if (!product) return { title: t.product.notFound };
  return { title: `${product.name} ${localSize(product.size, lang)}`, description: product.description || undefined };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { lang, t } = await getT();
  const P = t.product;
  const { all, product: p } = await findProduct((await params).sku);
  if (!p) notFound();
  const size = localSize(p.size, lang);

  // Rebuild the listing URL from known filters only, so "back" can't point anywhere else.
  const sp = await searchParams;
  const backRaw = sp.back;
  const ref = parseRef(sp.ref);
  const backQuery = typeof backRaw === "string" ? filtersToQuery(parseFilters(new URLSearchParams(backRaw))) : null;
  const backHref = backQuery !== null ? `/products${backQuery}` : `/products?cat=${p.category}`;
  const base = categories.find((c) => c.slug === p.category)!;
  const cat = lang === "th" ? base : { ...base, ...CATEGORY_EN[base.slug] };
  // Related: same category, closest in price first (real catalogue data, no invented "pairs well with").
  const related = all
    .filter((x) => x.category === p.category && x.sku !== p.sku)
    .sort((a, b) => Math.abs(a.priceSatang - p.priceSatang) - Math.abs(b.priceSatang - p.priceSatang))
    .slice(0, 4);
  const ask = inquiryHref(p, ref, lang);

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-5 sm:px-8 sm:pt-8">
      {backQuery !== null ? (
        <BackToResults query={backQuery}>
          <span aria-hidden>←</span> {P.back}
        </BackToResults>
      ) : (
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 font-medium text-forest-700 hover:underline">
          <span aria-hidden>←</span> {P.seeCat(cat.name)}
        </Link>
      )}

      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_1fr] lg:gap-16">
        <ViewTransition name={`product-${p.sku}`} share="morph" default="none">
          <div>
            <Gallery
              images={p.images.map((f, i) => ({ src: productImageSrc(f), alt: P.photoAlt(`${p.name} ${size}`, i + 1) }))}
              note={p.sample ? P.sampleNote : undefined}
              fallback={<ProductArt name={p.name} size={size} category={p.category} note={P.noPhoto} large />}
            />
          </div>
        </ViewTransition>

        <div className="lg:sticky lg:top-32 lg:self-start">
          <p className="eyebrow !tracking-[0.16em] text-forest-500">
            <Link href={`/products?cat=${cat.slug}`} className="hover:underline">{cat.name}</Link> · {P.code} {p.sku}
          </p>
          <h1 className="mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">{p.name}</h1>
          {p.sample && (
            <p className="mt-2 inline-block rounded bg-glow-100 px-2 text-sm text-ink/80">{P.sample}</p>
          )}
          <dl className="mt-8 grid grid-cols-[7rem_1fr] items-baseline gap-y-4 border-y border-forest/15 py-6">
            <dt className="text-ink/65">{P.size}</dt>
            <dd className="font-medium">{size}</dd>
            <dt className="text-ink/65">{P.price}</dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-forest">{formatPrice(p.priceSatang, lang)}</dd>
          </dl>
          {p.description && <p className="mt-5 text-lg text-ink/85">{p.description}</p>}
          {p.staffPick && p.staffNote && (
            <blockquote className="mt-6 border-l-2 border-champagne bg-champagne-100/50 p-4 text-ink/85">
              <p className="text-sm font-bold text-forest-700">{P.staffPick}</p>
              <p className="mt-1">{p.staffNote}</p>
            </blockquote>
          )}

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            {/* LINE (external) opens in a new tab; the in-site fallback goes through Link so basePath is applied. */}
            {ask.startsWith("/") ? (
              <Link href={ask} className="inline-flex min-h-12 items-center justify-center rounded-full bg-forest px-7 font-bold text-ivory transition hover:bg-forest-700 active:scale-[0.98]">
                {P.ask}
              </Link>
            ) : (
              <a href={ask} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-full bg-forest px-7 font-bold text-ivory transition hover:bg-forest-700 active:scale-[0.98]">
                {P.ask}
              </a>
            )}
            <Link href="/contact" className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-forest px-7 font-bold text-forest hover:bg-forest/5">
              {P.visit}
            </Link>
          </div>
          <p className="mt-4 text-sm text-ink/60">
            {P.disclaimer(store.name)}
          </p>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-24 border-t border-forest/10 pt-12">
          <p className="eyebrow text-forest-500">{P.relatedEyebrow}</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-forest">{P.relatedTitle(cat.name)}</h2>
          <ul className={`${GRID} mt-8`}>
            {related.map((r) => (
              <li key={r.sku} className="flex">
                <ProductCard product={r} lang={lang} refCode={ref} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
