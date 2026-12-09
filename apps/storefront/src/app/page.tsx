import Image, { getImageProps, type StaticImageData } from "next/image";
import Link from "next/link";
import { categoriesIn, type CategorySlug } from "@nlight/catalog/categories";
import type { PublicProduct } from "@nlight/catalog";
import { applyFilters, filtersToQuery, NO_FILTERS } from "@nlight/catalog/search";
import { ButtonLink } from "@/components/ButtonLink";
import { MemberCard } from "@/components/MemberCard";
import { NViewer } from "@/components/NViewer";
import { Parallax } from "@/components/Parallax";
import { ProductCard } from "@/components/ProductCard";
import { VisitInfo } from "@/components/VisitInfo";
import { getPublicCatalog } from "@/lib/catalog";
import { store } from "@/lib/store";
import heroWide from "@/assets/hero-wide.jpg";
import heroTall from "@/assets/hero-tall.jpg";
import nStill from "@/assets/n-still.jpg";
import ritual from "@/assets/ritual.jpg";
import storeConcept from "@/assets/store.jpg";
import catFnb from "@/assets/cat-fnb.jpg";
import catAccessories from "@/assets/cat-accessories.jpg";
import catMerch from "@/assets/cat-merch.jpg";
import herbal from "@/assets/category-herbal.jpg";
import skincare from "@/assets/category-skincare.jpg";
import essentials from "@/assets/category-essentials.jpg";

/** Hero wallpapers are N-light brand artwork supplied by the owner. Studio still lifes rendered for N-light (art/render.py). Unbranded props, never a real product. */
const categoryArt: Record<CategorySlug, StaticImageData> = {
  fnb: catFnb,
  accessories: catAccessories,
  merch: catMerch,
  herbal,
  skincare,
  essentials,
  flowers: herbal,
};

/** Everyday shortcuts. Each one is shown only while the public catalog actually has matching products. */
const SHORTCUTS = ["ชา", "กาแฟ", "น้ำ", "ยาหม่อง", "บาล์ม", "เสื้อ", "สบู่", "โลชั่น"];

/** What membership gives today, worded as the store's purchase-based programme. */
const memberBenefits = [
  { title: "ดูรายการของตัวเองได้ตลอด", body: "รายการซื้อ การคืนสินค้า และสถานะสมาชิก อ้างอิงเลขที่ใบเสร็จทุกรายการ" },
  { title: "จัดรายการสินค้าที่ใช้จริง", body: "เลือกสินค้าจากร้านเป็นรายการของคุณ แล้วส่งลิงก์ให้คนรู้จักดูราคาก่อนมาที่ร้าน" },
  { title: "สิทธิ์ส่วนลดตามเงื่อนไขของร้าน", body: "สิทธิ์อิงจากการซื้อสินค้าจริงที่ร้าน การสมัครหรือการแนะนำผู้อื่นไม่มีค่าตอบแทน" },
];

/** Staff picks first, then an even spread across categories, so the row shows the range of the shop. */
function featured(all: PublicProduct[], n: number) {
  const picks = all.filter((p) => p.staffPick);
  const byCat = new Map<string, PublicProduct[]>();
  for (const p of all) if (!p.staffPick) byCat.set(p.category, [...(byCat.get(p.category) ?? []), p]);
  const queues = [...byCat.values()];
  const out = [...picks];
  for (let i = 0; out.length < n && queues.some((q) => q.length > i); i++) for (const q of queues) if (q[i] && out.length < n) out.push(q[i]);
  return out.slice(0, n);
}

export default async function Home() {
  const catalog = await getPublicCatalog();
  const cats = categoriesIn(catalog);
  const count = (slug: string) => catalog.filter((p) => p.category === slug).length;
  const rail = featured(catalog, 8);
  const shortcuts = SHORTCUTS.filter((q) => applyFilters(catalog, { ...NO_FILTERS, q }).length > 0).slice(0, 6);

  // Art direction: a wide composition for landscape screens, a tall one for phones.
  const common = { alt: "", sizes: "100vw", priority: true, placeholder: "blur" as const };
  const { props: { srcSet: wideSet } } = getImageProps({ ...common, src: heroWide, quality: 80 });
  const { props: tallProps } = getImageProps({ ...common, src: heroTall, quality: 80 });

  return (
    <>
      {/* ---------- 1. Cinematic hero ---------- */}
      <section aria-labelledby="hero-title" className="relative isolate -mt-px overflow-hidden bg-[#f2e6d2]">
        <Parallax className="relative min-h-[100svh] sm:min-h-[88svh] lg:min-h-[calc(100svh-6.5rem)]">
          <div aria-hidden className="hero-away absolute inset-0 -z-10">
            <picture className="drift-layer block h-full w-full scale-[1.04] [--depth:-14px]">
              <source media="(min-aspect-ratio: 4/5)" srcSet={wideSet} />
              {/* eslint-disable-next-line @next/next/no-img-element -- art-directed <picture> from getImageProps */}
              <img {...tallProps} alt="" className="h-full w-full object-cover object-[50%_100%] [@media(min-aspect-ratio:4/5)]:object-[80%_60%]" />
            </picture>
          </div>
          {/* Readability wash: from the top on phones, from the left on wide screens. */}
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-[#f2e6d2]/70 via-[#f2e6d2]/25 via-40% to-transparent to-60% [@media(min-aspect-ratio:4/5)]:bg-gradient-to-r [@media(min-aspect-ratio:4/5)]:from-[#f2e6d2]/60 [@media(min-aspect-ratio:4/5)]:via-[#f2e6d2]/20 [@media(min-aspect-ratio:4/5)]:to-50%" />

          <div className="mx-auto flex min-h-[inherit] max-w-7xl flex-col px-5 pb-10 pt-10 sm:px-8 lg:pt-[12vh]">
            <div className="max-w-xl">
              <p className="eyebrow line-in flex items-center gap-3 text-forest-500">
                N·light <span aria-hidden className="h-px w-8 bg-champagne" /> <span className="normal-case tracking-normal">กรุงเทพฯ · เปิด {store.opening}</span>
              </p>
              <h1 id="hero-title" className="mt-5 font-display text-[2.75rem] font-bold leading-[1.18] text-forest sm:text-6xl lg:text-7xl lg:leading-[1.12]">
                <span className="line-in block [animation-delay:80ms]">สิ่งดี ๆ</span>
                <span className="line-in block [animation-delay:200ms]">ที่เติมเต็มทุกวัน</span>
              </h1>
              <p lang="en" className="line-in mt-3 font-latin text-2xl italic text-[#9c8657] [animation-delay:320ms] sm:text-3xl">
                A Brighter Everyday.
              </p>
              <p className="line-in mt-5 max-w-md text-base text-ink/80 [animation-delay:400ms] sm:text-lg">
                ร้านของใช้และไลฟ์สไตล์ในกรุงเทพฯ ดูสินค้าและราคาได้ที่นี่ แล้วแวะมาเลือกด้วยตัวเองที่ร้าน
              </p>
              <div className="line-in mt-7 flex flex-wrap items-center gap-3 [animation-delay:480ms]">
                <ButtonLink href="/products" className="flex-1 px-5 sm:flex-none sm:px-7">ดูสินค้าทั้งหมด</ButtonLink>
                <ButtonLink href="/contact" variant="secondary" className="flex-1 bg-ivory/70 px-5 backdrop-blur-sm sm:flex-none sm:px-7">เยี่ยมชมร้าน</ButtonLink>
                <Link href="/about" className="group inline-flex min-h-12 w-full items-center gap-2 px-1 font-bold text-forest sm:w-auto sm:px-2">
                  รู้จัก N-Light <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span>
                </Link>
              </div>
            </div>
            <a href="#experience" className="mt-auto hidden items-center gap-3 self-start pt-10 text-sm text-forest/80 hover:text-forest lg:flex">
              <span aria-hidden className="relative h-10 w-6 rounded-full border border-forest/40">
                <span className="absolute left-1/2 top-2 h-2 w-0.5 -translate-x-1/2 animate-bounce rounded bg-forest/60" />
              </span>
              เลื่อนลงเพื่อหมุนดูประติมากรรม N แบบ 3D
            </a>
          </div>
        </Parallax>
      </section>

      {/* ---------- 2. Categories, editorial composition ---------- */}
      <section aria-labelledby="cats" className="grain">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <div className="reveal flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow text-forest-500">หมวดสินค้า</p>
              <h2 id="cats" className="mt-2 font-display text-4xl font-bold text-forest sm:text-5xl">เลือกตามหมวด</h2>
            </div>
            <Link href="/products" className="font-bold text-forest underline decoration-champagne underline-offset-8 hover:decoration-forest">ดูสินค้าทั้งหมด {catalog.length} รายการ</Link>
          </div>
          <ul className="mt-10 grid gap-4 sm:gap-5 lg:grid-cols-12">
            {cats.map((c, i) => (
              <li key={c.slug} className={i === 0 ? "lg:col-span-7 lg:row-span-2" : "lg:col-span-5"}>
                <Link href={`/products?cat=${c.slug}`} className="group relative block h-full overflow-hidden rounded-sm bg-ivory-200">
                  <div className={`reveal-img relative w-full ${i === 0 ? "aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[36rem]" : "aspect-[16/10]"}`}>
                    <Image src={categoryArt[c.slug]} alt="" fill placeholder="blur" sizes={i === 0 ? "(min-width: 1024px) 58vw, 100vw" : "(min-width: 1024px) 42vw, 100vw"} className="object-cover transition-transform duration-[1.2s] ease-[var(--ease-out-soft)] group-hover:scale-[1.05]" />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-forest-900/75 via-forest-900/30 to-transparent p-5 pt-16 text-ivory sm:p-7">
                    <div>
                      <p className="text-xs text-ivory/75">{count(c.slug)} รายการ</p>
                      <h3 className="font-display text-2xl font-bold sm:text-3xl">{c.name}</h3>
                      <p className="mt-1 max-w-sm text-sm text-ivory/80">{c.blurb}</p>
                    </div>
                    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ivory/50 transition group-hover:bg-ivory group-hover:text-forest">→</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {shortcuts.length > 0 && (
            <div className="reveal mt-8 flex flex-wrap items-center gap-2" aria-label="ทางลัดค้นหา">
              <span className="mr-1 text-sm text-ink/60">ค้นหาบ่อย</span>
              {shortcuts.map((q) => (
                <Link key={q} href={`/products${filtersToQuery({ q })}`} className="inline-flex min-h-11 items-center rounded-full border border-ivory-300 bg-ivory px-4 text-sm font-medium text-forest transition hover:border-forest">
                  {q}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---------- 3. Everyday products rail ---------- */}
      {rail.length > 0 && (
        <section aria-labelledby="everyday" className="bg-white/70">
          <div className="mx-auto max-w-7xl py-20 lg:py-24">
            <div className="reveal flex flex-wrap items-end justify-between gap-4 px-5 sm:px-8">
              <div>
                <p className="eyebrow text-forest-500">ในร้านของเรา</p>
                <h2 id="everyday" className="mt-2 font-display text-4xl font-bold text-forest sm:text-5xl">ของใช้ทุกวัน</h2>
              </div>
              <p className="max-w-sm text-ink/70">ราคาขายปลีกที่ร้าน ดูได้โดยไม่ต้องเข้าสู่ระบบ</p>
            </div>
            <ul className="no-scrollbar mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-2 sm:scroll-px-8 sm:px-8 lg:grid lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12 lg:overflow-visible">
              {rail.map((p) => (
                <li key={p.sku} className="w-[68%] shrink-0 snap-start sm:w-[40%] lg:w-auto">
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ---------- 4. Editorial story ---------- */}
      <section aria-labelledby="story" className="grain overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:py-28">
          <figure className="relative lg:col-span-6">
            <div className="reveal-img relative aspect-[4/5] overflow-hidden rounded-sm">
              <Image src={ritual} alt="ประติมากรรมตัว N แก้วสีมรกตในแสงยามบ่ายที่ลอดผ่านใบไม้" fill placeholder="blur" sizes="(min-width: 1024px) 45vw, 100vw" className="parallax scale-110 object-cover [--drift:-40px]" />
            </div>
            <figcaption className="mt-3 text-xs text-ink/55">ภาพเรนเดอร์ 3 มิติของประติมากรรม N-light</figcaption>
          </figure>
          <div className="lg:col-span-6">
            <p className="eyebrow reveal text-forest-500">เรื่องของ N-light</p>
            <h2 id="story" className="reveal mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">
              ร้านเล็ก ๆ ที่อยาก<br />ให้ทุกวันสว่างขึ้นอีกนิด
            </h2>
            <p className="reveal mt-6 text-lg text-ink/80">
              N-light เริ่มจากพีทและไอ ที่อยากมีร้านในกรุงเทพฯ สำหรับของใช้ที่หยิบได้ทุกวัน ทั้งเครื่องดื่ม ของว่าง อุปกรณ์ และของที่ระลึกของร้าน
              วางให้ดูง่าย ราคาชัดเจน และมีคนในร้านพร้อมแนะนำ
            </p>
            <blockquote className="reveal mt-8 border-l-2 border-champagne pl-5 font-display text-2xl leading-snug text-forest">
              “ดูราคาได้ก่อนออกจากบ้าน แล้วมาเลือกของจริงที่ร้าน”
            </blockquote>
            <div className="reveal mt-8">
              <ButtonLink href="/about" variant="secondary">อ่านเรื่องของเรา</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 5. Interactive brand experience ---------- */}
      <section id="experience" aria-labelledby="exp" className="scroll-mt-16 bg-forest text-ivory">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:py-28">
          <div className="lg:col-span-4">
            <p className="eyebrow reveal text-champagne">ประสบการณ์ 3 มิติ</p>
            <h2 id="exp" className="reveal mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">แสงที่ส่องผ่าน N</h2>
            <p className="reveal mt-5 text-ivory/80">
              ประติมากรรมแก้วสีมรกตของ N-light ลากเพื่อหมุนดูรอบด้าน ขยับเมาส์ หรือเลื่อนหน้าจอเพื่อให้แสงเปลี่ยนมุม
            </p>
            <ul className="reveal mt-6 space-y-2 text-sm text-ivory/70">
              <li>ลากหรือปัด เพื่อหมุน</li>
              <li>ลูกศรบนแป้นพิมพ์ หมุน · ปุ่ม + และ − ซูม · Home รีเซ็ต</li>
            </ul>
          </div>
          <NViewer still={nStill} alt="ประติมากรรมตัวอักษร N จากแก้วสีมรกต วางบนแท่นหินท่ามกลางวัตถุลอยตัว" className="aspect-square w-full rounded-sm lg:col-span-8 lg:aspect-[16/11]" />
        </div>
      </section>

      {/* ---------- 6. Membership ---------- */}
      <section aria-labelledby="member" className="overflow-hidden bg-champagne-100/60">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-28">
          <div className="order-2 lg:order-1">
            <p className="eyebrow reveal text-forest-500">สมาชิก N-light</p>
            <h2 id="member" className="reveal mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">สิทธิ์ที่มาจาก<br />การซื้อที่ร้าน</h2>
            <ol className="mt-8 divide-y divide-forest/15 border-y border-forest/15">
              {memberBenefits.map((f, i) => (
                <li key={f.title} className="reveal grid grid-cols-[2.5rem_1fr] gap-2 py-5">
                  <span className="font-display text-lg text-champagne">0{i + 1}</span>
                  <div>
                    <h3 className="font-bold text-forest">{f.title}</h3>
                    <p className="mt-1 text-ink/75">{f.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="reveal mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/member">เข้าสู่หน้าสมาชิก</ButtonLink>
              <ButtonLink href="/about#membership" variant="secondary">รายละเอียดระบบสมาชิก</ButtonLink>
            </div>
            <p className="mt-4 text-sm text-ink/60">สมัครสมาชิกได้ที่ร้าน พนักงานจะให้รหัสสมาชิกและรหัสผ่านสำหรับหน้าสมาชิก</p>
          </div>
          <div className="order-1 mx-auto w-full max-w-md lg:order-2">
            <MemberCard />
            <p className="mt-10 text-center text-xs text-ink/50">บัตรสมาชิกแบบดิจิทัล แสดงในหน้าสมาชิกของคุณ</p>
          </div>
        </div>
      </section>

      {/* ---------- 7. The physical store ---------- */}
      <section aria-labelledby="visit">
        <figure className="relative">
          <div className="reveal-img relative aspect-[4/3] w-full overflow-hidden sm:aspect-[21/9]">
            <Image src={storeConcept} alt="ภาพจำลองแนวคิดการตกแต่งร้าน: ผนังสีเซจ ช่องโค้งวางสินค้า และโต๊ะไม้โอ๊ครูปทรงอิสระ" fill placeholder="blur" sizes="100vw" className="object-cover" />
          </div>
          <figcaption className="absolute bottom-3 left-3 rounded-full bg-ivory/90 px-3 py-1 text-xs text-ink/75 backdrop-blur-sm">ภาพจำลองแนวคิดร้าน · ภาพถ่ายจริงจะอัปเดตเมื่อร้านพร้อม</figcaption>
        </figure>
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-4">
            <p className="eyebrow reveal text-forest-500">หน้าร้าน</p>
            <h2 id="visit" className="reveal mt-3 font-display text-4xl font-bold text-forest sm:text-5xl">แวะมาที่ร้าน</h2>
            <p className="reveal mt-4 text-ink/75">ร้านอยู่ในกรุงเทพมหานคร เตรียมเปิดให้บริการ {store.opening} รายละเอียดจะอัปเดตเมื่อร้านยืนยันข้อมูลแล้ว</p>
            <div className="reveal mt-8">
              <ButtonLink href="/contact">ดูรายละเอียดการเดินทาง</ButtonLink>
            </div>
          </div>
          <div className="reveal lg:col-span-8">
            <VisitInfo />
          </div>
        </div>
      </section>
    </>
  );
}
