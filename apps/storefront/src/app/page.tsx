import Image from "next/image";
import Link from "next/link";
import { categories, categoriesIn } from "@nlight/catalog/categories";
import { applyFilters, filtersToQuery, NO_FILTERS } from "@nlight/catalog/search";
import { ButtonLink } from "@/components/ButtonLink";
import { NViewer } from "@/components/NViewer";
import { GRID, ProductCard } from "@/components/ProductCard";
import { VisitInfo } from "@/components/VisitInfo";
import { getPublicCatalog } from "@/lib/catalog";
import { store } from "@/lib/store";
import nStill from "@/assets/n-still.jpg";
import herbal from "@/assets/category-herbal.jpg";
import skincare from "@/assets/category-skincare.jpg";
import essentials from "@/assets/category-essentials.jpg";

const categoryArt: Record<(typeof categories)[number]["slug"], typeof herbal> = {
  herbal,
  skincare,
  essentials,
  // New BCL categories reuse existing art until dedicated photos exist.
  fnb: essentials,
  accessories: herbal,
  merch: skincare,
  flowers: herbal,
};

/** Everyday shortcuts. Each one is shown only while the public catalog actually has matching products. */
const SHORTCUTS = ["สบู่", "ชา", "โลชั่น", "ยาหม่อง", "น้ำมัน", "แชมพู"];

/** What membership gives today. Discount rates and tiers appear only after the owner approves them. */
const memberBenefits = [
  { title: "ดูรายการของตัวเองได้ตลอด", body: "หน้าสมาชิกแสดงรายการที่ร้านบันทึกไว้ การคืนสินค้า และสถานะสิทธิ์สมาชิก โดยอ้างอิงเลขที่ใบเสร็จทุกรายการ" },
  { title: "จัดรายการสินค้าที่ใช้จริง", body: "เลือกสินค้าจากร้านมาจัดเป็นรายการของคุณ แล้วส่งลิงก์ให้คนรู้จักดูราคาและรายละเอียดก่อนมาที่ร้าน" },
  { title: "สิทธิ์ส่วนลดตามเงื่อนไขของร้าน", body: "สิทธิ์สมาชิกอิงจากการซื้อสินค้าจริงที่ร้าน การสมัครหรือการแนะนำให้ผู้อื่นสมัครไม่มีค่าตอบแทน เงื่อนไขฉบับเต็มจะประกาศเมื่อร้านยืนยัน" },
];

export default async function Home() {
  const catalog = await getPublicCatalog();
  const picks = catalog.filter((p) => p.staffPick).slice(0, 4);
  const shortcuts = SHORTCUTS.filter((q) => applyFilters(catalog, { ...NO_FILTERS, q }).length > 0);

  return (
    <>
      {/* Cover. Text comes first in the markup, so the headline and buttons are usable before any image loads. */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-glow/15 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pb-20 lg:pt-14">
          <div>
            <p className="flex flex-wrap items-center gap-x-3 text-xs font-medium uppercase tracking-[0.2em] text-forest-500">
              <span>N·light</span>
              <span aria-hidden className="h-px w-8 bg-forest-500/50" />
              <span className="normal-case tracking-normal">ฉบับเปิดร้าน · {store.opening}</span>
            </p>
            <h1 className="mt-4 font-display text-[2.6rem] font-bold leading-[1.25] text-forest sm:text-6xl sm:leading-[1.2]">
              ของใช้ดี ๆ
              <br />
              สำหรับทุกวัน
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink/80">
              ผลิตภัณฑ์สมุนไพร ดูแลผิว และของใช้ประจำวัน ค้นหาและดูราคาได้ที่นี่ ก่อนแวะมาเลือกซื้อที่ร้านในกรุงเทพฯ
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/products">ดูสินค้า</ButtonLink>
              <ButtonLink href="/contact" variant="secondary">
                เยี่ยมชมร้าน
              </ButtonLink>
            </div>
          </div>
          <div className="mx-auto w-full max-w-[520px]">
            <NViewer still={nStill} alt="ประติมากรรมตัวอักษร N จากแก้วโปร่งแสง วางบนพื้นสีงาช้างในแสงอุ่นยามบ่าย" />
          </div>
        </div>
      </section>

      <section aria-labelledby="cats" className="bg-white/60">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="cats" className="font-display text-3xl font-bold text-forest">เลือกตามหมวด</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {categoriesIn(catalog).map((c) => (
              <li key={c.slug}>
                <Link href={`/products?cat=${c.slug}`} className="group block overflow-hidden rounded-3xl bg-ivory ring-1 ring-ivory-300">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <Image
                      src={categoryArt[c.slug]}
                      alt=""
                      fill
                      sizes="(min-width: 640px) 33vw, 100vw"
                      placeholder="blur"
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-5">
                    <h3 className="font-display text-xl font-bold text-forest">{c.name}</h3>
                    <p className="mt-1 text-ink/75">{c.blurb}</p>
                    <p className="mt-3 text-sm font-bold text-forest-700">ดูสินค้าในหมวดนี้ →</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {shortcuts.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2" aria-label="ทางลัดค้นหา">
              <span className="text-sm text-ink/65">ค้นหายอดนิยม:</span>
              {shortcuts.map((q) => (
                <Link key={q} href={`/products${filtersToQuery({ q })}`} className="inline-flex min-h-11 items-center rounded-full bg-ivory px-4 font-medium text-forest ring-1 ring-ivory-300 hover:ring-forest">
                  {q}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {picks.length > 0 && (
        <section aria-labelledby="picks">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 id="picks" className="font-display text-3xl font-bold text-forest">ทีมงานแนะนำ</h2>
            <p className="mt-1 text-ink/70">สินค้าที่พีทและไอเลือกจากการใช้จริง</p>
            <ul className={`${GRID} mt-6`}>
              {picks.map((p) => (
                <li key={p.sku} className="flex flex-col gap-2">
                  <ProductCard product={p} />
                  {p.staffNote && <p className="px-1 text-sm text-ink/75">“{p.staffNote}”</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section aria-labelledby="member" className="bg-forest text-ivory">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-medium text-glow-100">สมาชิก N-light</p>
          <h2 id="member" className="mt-1 font-display text-3xl font-bold">โปรแกรมสะสมสิทธิ์จากการซื้อที่ร้าน</h2>
          <ul className="mt-8 grid gap-8 sm:grid-cols-3">
            {memberBenefits.map((f) => (
              <li key={f.title}>
                <h3 className="text-lg font-bold text-glow-100">{f.title}</h3>
                <p className="mt-2 text-ivory/80">{f.body}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/about#membership" variant="light">อ่านรายละเอียดระบบสมาชิก</ButtonLink>
            <Link href="/member" className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-ivory/60 px-7 font-bold text-ivory hover:bg-white/10">
              เข้าสู่หน้าสมาชิก
            </Link>
          </div>
          <p className="mt-4 text-sm text-ivory/70">สมัครสมาชิกได้ที่ร้าน พนักงานจะให้รหัสสมาชิกและรหัสผ่านสำหรับหน้าสมาชิก</p>
        </div>
      </section>

      <section aria-labelledby="visit">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="visit" className="font-display text-3xl font-bold text-forest">วางแผนมาที่ร้าน</h2>
          <p className="mb-6 mt-2 text-ink/75">ร้านตั้งอยู่ในกรุงเทพมหานคร รายละเอียดจะอัปเดตเมื่อร้านยืนยันข้อมูลแล้ว</p>
          <VisitInfo />
          <div className="mt-8">
            <ButtonLink href="/contact" variant="secondary">ดูรายละเอียดการเดินทาง</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
