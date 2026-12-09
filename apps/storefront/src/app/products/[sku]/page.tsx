import type { Metadata } from "next";
import Link from "next/link";
import { ViewTransition } from "react";
import { notFound } from "next/navigation";
import { categories } from "@nlight/catalog/categories";
import { formatBaht } from "@nlight/catalog/money";
import { filtersToQuery, parseFilters } from "@nlight/catalog/search";
import { BackToResults } from "@/components/BackToResults";
import { Gallery } from "@/components/Gallery";
import { GRID, ProductCard } from "@/components/ProductCard";
import { ProductArt } from "@/components/ProductArt";
import { getPublicCatalog } from "@/lib/catalog";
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
  const { product } = await findProduct((await params).sku);
  if (!product) return { title: "ไม่พบสินค้า" };
  return { title: `${product.name} ${product.size}`, description: product.description || undefined };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { all, product: p } = await findProduct((await params).sku);
  if (!p) notFound();

  // Rebuild the listing URL from known filters only, so "back" can't point anywhere else.
  const sp = await searchParams;
  const backRaw = sp.back;
  const ref = parseRef(sp.ref);
  const backQuery = typeof backRaw === "string" ? filtersToQuery(parseFilters(new URLSearchParams(backRaw))) : null;
  const backHref = backQuery !== null ? `/products${backQuery}` : `/products?cat=${p.category}`;
  const cat = categories.find((c) => c.slug === p.category)!;
  // Related: same category, closest in price first (real catalogue data, no invented "pairs well with").
  const related = all
    .filter((x) => x.category === p.category && x.sku !== p.sku)
    .sort((a, b) => Math.abs(a.priceSatang - p.priceSatang) - Math.abs(b.priceSatang - p.priceSatang))
    .slice(0, 4);
  const ask = inquiryHref(p, ref);

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-5 sm:px-8 sm:pt-8">
      {backQuery !== null ? (
        <BackToResults query={backQuery}>
          <span aria-hidden>←</span> กลับไปผลการค้นหา
        </BackToResults>
      ) : (
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 font-medium text-forest-700 hover:underline">
          <span aria-hidden>←</span> ดูสินค้าหมวด{cat.name}
        </Link>
      )}

      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_1fr] lg:gap-16">
        <ViewTransition name={`product-${p.sku}`} share="morph" default="none">
          <div>
            <Gallery
              images={p.images.map((f, i) => ({ src: productImageSrc(f), alt: `${p.name} ${p.size} รูปที่ ${i + 1}` }))}
              note={p.sample ? "ภาพประกอบของข้อมูลตัวอย่าง ไม่ใช่ภาพสินค้าจริง" : undefined}
              fallback={<ProductArt name={p.name} size={p.size} category={p.category} large />}
            />
          </div>
        </ViewTransition>

        <div className="lg:sticky lg:top-32 lg:self-start">
          <p className="eyebrow !tracking-[0.16em] text-forest-500">
            <Link href={`/products?cat=${cat.slug}`} className="hover:underline">{cat.name}</Link> · รหัส {p.sku}
          </p>
          <h1 className="mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">{p.name}</h1>
          {p.sample && (
            <p className="mt-2 inline-block rounded bg-glow-100 px-2 text-sm text-ink/80">ข้อมูลตัวอย่างสำหรับทดสอบระบบ ยังไม่ใช่สินค้าจริง</p>
          )}
          <dl className="mt-8 grid grid-cols-[7rem_1fr] items-baseline gap-y-4 border-y border-forest/15 py-6">
            <dt className="text-ink/65">ขนาด/ปริมาณ</dt>
            <dd className="font-medium">{p.size}</dd>
            <dt className="text-ink/65">ราคาขายปลีก</dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-forest">{formatBaht(p.priceSatang)}</dd>
          </dl>
          {p.description && <p className="mt-5 text-lg text-ink/85">{p.description}</p>}
          {p.staffPick && p.staffNote && (
            <blockquote className="mt-6 border-l-2 border-champagne bg-champagne-100/50 p-4 text-ink/85">
              <p className="text-sm font-bold text-forest-700">ทีมงานแนะนำ</p>
              <p className="mt-1">{p.staffNote}</p>
            </blockquote>
          )}

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            {/* LINE (external) opens in a new tab; the in-site fallback goes through Link so basePath is applied. */}
            {ask.startsWith("/") ? (
              <Link href={ask} className="inline-flex min-h-12 items-center justify-center rounded-full bg-forest px-7 font-bold text-ivory transition hover:bg-forest-700 active:scale-[0.98]">
                สอบถามสินค้านี้
              </Link>
            ) : (
              <a href={ask} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-full bg-forest px-7 font-bold text-ivory transition hover:bg-forest-700 active:scale-[0.98]">
                สอบถามสินค้านี้
              </a>
            )}
            <Link href="/contact" className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-forest px-7 font-bold text-forest hover:bg-forest/5">
              เยี่ยมชมร้าน
            </Link>
          </div>
          <p className="mt-4 text-sm text-ink/60">
            ราคาบนเว็บไซต์คือราคาขายปลีกที่ร้าน {store.name} กรุงเทพฯ สินค้าบางรายการอาจหมดชั่วคราว กรุณาสอบถามก่อนเดินทาง
          </p>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-24 border-t border-forest/10 pt-12">
          <p className="eyebrow text-forest-500">ใกล้เคียงกัน</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-forest">สินค้าอื่นในหมวด{cat.name}</h2>
          <ul className={`${GRID} mt-8`}>
            {related.map((r) => (
              <li key={r.sku} className="flex">
                <ProductCard product={r} refCode={ref} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
