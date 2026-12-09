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
  SORTS,
  type Filters,
  type Sort,
} from "@nlight/catalog/search";
import { GRID, ProductCard } from "@/components/ProductCard";
import { ResultsRegion } from "@/components/ResultsRegion";
import { ScrollMemory } from "@/components/ScrollMemory";
import { getPublicCatalog } from "@/lib/catalog";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const f = parseFilters(await searchParams);
  if (f.q) return { title: `ค้นหา “${f.q}”` };
  const cat = categoriesIn(await getPublicCatalog()).find((c) => c.slug === f.cat);
  return { title: cat ? cat.name : "สินค้าทั้งหมด" };
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      scroll={false}
      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
        active ? "border-forest bg-forest text-ivory" : "border-ivory-300 bg-white text-ink hover:border-forest-500"
      }`}
    >
      {children}
    </Link>
  );
}

const url = (f: Partial<Filters>) => `/products${filtersToQuery(f)}`;

export default async function ProductsPage({ searchParams }: Props) {
  const f = parseFilters(await searchParams);
  const all = await getPublicCatalog();
  const results = applyFilters(all, f);
  const query = filtersToQuery(f).slice(1); // carried to product pages for "back to results"
  const visible = categoriesIn(all);
  const cat = visible.find((c) => c.slug === f.cat);
  const title = f.q ? `ผลการค้นหา “${f.q}”` : (cat?.name ?? "สินค้าทั้งหมด");

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <nav aria-label="ตำแหน่งหน้า" className="text-sm text-ink/60">
        <Link href="/" className="hover:underline">หน้าแรก</Link> <span aria-hidden>›</span> สินค้า
      </nav>
      <h1 className="mt-2 font-display text-3xl font-bold text-forest sm:text-4xl">{title}</h1>
      {all.length > 0 && (
        <p className="mt-1 text-ink/70" aria-live="polite">
          {results.length > 0 ? `พบ ${results.length} รายการ` : "ไม่พบสินค้า"} · ราคาขายปลีกเป็นเงินบาท
        </p>
      )}

      {all.length === 0 ? (
        <div className="mt-10 rounded-3xl bg-white p-8 text-center ring-1 ring-ivory-300">
          <p className="font-display text-xl font-bold text-forest">กำลังเตรียมรายการสินค้า</p>
          <p className="mt-2 text-ink/75">ร้านจะแสดงสินค้าและราคาที่นี่ก่อนเปิดให้บริการ</p>
          <Link href="/contact" className="mt-4 inline-block font-medium text-forest-700 underline underline-offset-4">
            ดูวิธีเดินทางมาที่ร้าน
          </Link>
        </div>
      ) : (
        <>
          <section aria-label="ตัวกรอง" className="mt-6 space-y-3">
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              <Chip href={url({ ...f, cat: "" })} active={!f.cat}>ทุกหมวด</Chip>
              {visible.map((c) => (
                <Chip key={c.slug} href={url({ ...f, cat: c.slug })} active={f.cat === c.slug}>
                  {c.name}
                </Chip>
              ))}
            </div>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              {PRICE_BANDS.map((b) => {
                const active = f.min === b.min && f.max === b.max;
                return (
                  <Chip key={b.label} href={url(active ? { ...f, min: null, max: null } : { ...f, min: b.min, max: b.max })} active={active}>
                    {b.label}
                  </Chip>
                );
              })}
            </div>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <Form action="/products" className="flex flex-wrap items-end gap-2" aria-label="กำหนดช่วงราคาเอง">
                {f.q && <input type="hidden" name="q" value={f.q} />}
                {f.cat && <input type="hidden" name="cat" value={f.cat} />}
                {f.sort !== "recommended" && <input type="hidden" name="sort" value={f.sort} />}
                <label className="text-sm">
                  <span className="block text-ink/65">ราคาต่ำสุด (บาท)</span>
                  <input name="min" inputMode="numeric" pattern="\d*" defaultValue={f.min ?? ""} key={`min-${f.min}`} className="h-10 w-28 rounded-xl border border-ivory-300 bg-white px-3" />
                </label>
                <label className="text-sm">
                  <span className="block text-ink/65">ราคาสูงสุด (บาท)</span>
                  <input name="max" inputMode="numeric" pattern="\d*" defaultValue={f.max ?? ""} key={`max-${f.max}`} className="h-10 w-28 rounded-xl border border-ivory-300 bg-white px-3" />
                </label>
                <button type="submit" className="h-10 rounded-xl bg-forest px-4 text-sm font-bold text-ivory hover:bg-forest-700">
                  ใช้ช่วงราคา
                </button>
              </Form>
              <div className="flex items-center gap-2 text-sm" role="group" aria-label="เรียงตาม">
                <span className="text-ink/65">เรียงตาม</span>
                {(Object.keys(SORTS) as Sort[]).map((s) => (
                  <Chip key={s} href={url({ ...f, sort: s })} active={f.sort === s}>
                    {SORTS[s]}
                  </Chip>
                ))}
              </div>
            </div>
          </section>

          <ScrollMemory />
          <ResultsRegion count={results.length}>
          {results.length === 0 ? (
            <div className="mt-8 rounded-3xl bg-white p-8 text-center ring-1 ring-ivory-300">
              <p className="font-display text-xl font-bold text-forest">
                {f.q ? `ไม่พบสินค้าสำหรับ “${f.q}”` : "ไม่พบสินค้าตามตัวกรองที่เลือก"}
              </p>
              <p className="mt-2 text-ink/70">ลองใช้คำที่สั้นลง ค้นด้วยรหัสสินค้า หรือล้างตัวกรองเพื่อดูสินค้าทั้งหมด</p>
              <Link href="/products" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-forest px-6 font-bold text-ivory hover:bg-forest-700">
                ล้างตัวกรอง
              </Link>
            </div>
          ) : (
            <>
              {hasFilters(f) && (
                <p className="mt-6 text-sm">
                  <Link href="/products" className="font-medium text-forest-700 underline underline-offset-4">ล้างตัวกรอง</Link>
                </p>
              )}
              <ul className={`${GRID} mt-4`}>
                {results.map((p, i) => (
                  <li key={p.sku} className="flex">
                    <ProductCard product={p} back={query} priority={i < 2} />
                  </li>
                ))}
              </ul>
            </>
          )}
          </ResultsRegion>
        </>
      )}
    </div>
  );
}
