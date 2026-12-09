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
import { getT } from "@/lib/i18n/server";
import { localCategories, localOpening } from "@/lib/i18n/shared";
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

/** Everyday shortcuts: the Thai search term (catalogue names are Thai) and its English label.
 * Each one is shown only while the public catalog actually has matching products. */
const SHORTCUTS = [
  { q: "ชา", en: "Tea" },
  { q: "กาแฟ", en: "Coffee" },
  { q: "น้ำ", en: "Water" },
  { q: "ยาหม่อง", en: "Herbal balm" },
  { q: "บาล์ม", en: "Balm" },
  { q: "เสื้อ", en: "Shirts" },
  { q: "สบู่", en: "Soap" },
  { q: "โลชั่น", en: "Lotion" },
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
  const { lang, t } = await getT();
  const h = t.home;
  const opening = localOpening(store.opening, lang);
  const catalog = await getPublicCatalog();
  const cats = localCategories(categoriesIn(catalog), lang);
  const count = (slug: string) => catalog.filter((p) => p.category === slug).length;
  const rail = featured(catalog, 8);
  const shortcuts = SHORTCUTS.filter(({ q }) => applyFilters(catalog, { ...NO_FILTERS, q }).length > 0).slice(0, 6);

  // Art direction: a wide composition for landscape screens, a tall one for phones.
  const common = { alt: "", sizes: "100vw", priority: true, placeholder: "blur" as const };
  const { props: { srcSet: wideSet } } = getImageProps({ ...common, src: heroWide, quality: 80 });
  const { props: tallProps } = getImageProps({ ...common, src: heroTall, quality: 80 });

  return (
    <>
      {/* ---------- 1. Cinematic hero ---------- */}
      <section aria-labelledby="hero-title" className="relative isolate -mt-px overflow-hidden bg-wash">
        <Parallax className="relative min-h-[100svh] sm:min-h-[88svh] lg:min-h-[calc(100svh-6.5rem)]">
          <div aria-hidden className="hero-away absolute inset-0 -z-10">
            <picture className="drift-layer block h-full w-full scale-[1.04] [--depth:-14px] dark:brightness-[.42] dark:saturate-[.85]">
              <source media="(min-aspect-ratio: 4/5)" srcSet={wideSet} />
              {/* eslint-disable-next-line @next/next/no-img-element -- art-directed <picture> from getImageProps */}
              <img {...tallProps} alt="" className="h-full w-full object-cover object-[50%_100%] [@media(min-aspect-ratio:4/5)]:object-[80%_60%]" />
            </picture>
          </div>
          {/* Readability wash: from the top on phones, from the left on wide screens. */}
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-wash/70 via-wash/25 via-40% to-transparent to-60% [@media(min-aspect-ratio:4/5)]:bg-gradient-to-r [@media(min-aspect-ratio:4/5)]:from-wash/60 [@media(min-aspect-ratio:4/5)]:via-wash/20 [@media(min-aspect-ratio:4/5)]:to-50%" />

          <div className="mx-auto flex min-h-[inherit] max-w-7xl flex-col px-5 pb-10 pt-10 sm:px-8 lg:pt-[12vh]">
            <div className="max-w-xl">
              <p className="eyebrow line-in flex items-center gap-3 text-forest-500">
                N·light <span aria-hidden className="h-px w-8 bg-champagne" /> <span className="normal-case tracking-normal">{h.eyebrow(opening)}</span>
              </p>
              <h1 id="hero-title" className="mt-5 font-display text-[2.75rem] font-bold leading-[1.18] text-forest sm:text-6xl lg:text-7xl lg:leading-[1.12]">
                <span className="line-in block [animation-delay:80ms]">{h.h1[0]}</span>
                <span className="line-in block [animation-delay:200ms]">{h.h1[1]}</span>
              </h1>
              <p lang="en" className="line-in mt-3 font-latin text-2xl italic text-tagline [animation-delay:320ms] sm:text-3xl">
                A Brighter Everyday.
              </p>
              <p className="line-in mt-5 max-w-md text-base text-ink/80 [animation-delay:400ms] sm:text-lg">
                {h.lead}
              </p>
              <div className="line-in mt-7 flex flex-wrap items-center gap-3 [animation-delay:480ms]">
                <ButtonLink href="/products" className="flex-1 px-5 sm:flex-none sm:px-7">{h.ctaAll}</ButtonLink>
                <ButtonLink href="/contact" variant="secondary" className="flex-1 bg-ivory/70 px-5 backdrop-blur-sm sm:flex-none sm:px-7">{h.ctaVisit}</ButtonLink>
                <Link href="/about" className="group inline-flex min-h-12 w-full items-center gap-2 px-1 font-bold text-forest sm:w-auto sm:px-2">
                  {h.ctaAbout} <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span>
                </Link>
              </div>
            </div>
            <a href="#experience" className="mt-auto hidden items-center gap-3 self-start pt-10 text-sm text-forest/80 hover:text-forest lg:flex">
              <span aria-hidden className="relative h-10 w-6 rounded-full border border-forest/40">
                <span className="absolute left-1/2 top-2 h-2 w-0.5 -translate-x-1/2 animate-bounce rounded bg-forest/60" />
              </span>
              {h.scrollCue}
            </a>
          </div>
        </Parallax>
      </section>

      {/* ---------- 2. Categories, editorial composition ---------- */}
      <section aria-labelledby="cats" className="grain">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <div className="reveal flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow text-forest-500">{h.catsEyebrow}</p>
              <h2 id="cats" className="mt-2 font-display text-4xl font-bold text-forest sm:text-5xl">{h.catsTitle}</h2>
            </div>
            <Link href="/products" className="font-bold text-forest underline decoration-champagne underline-offset-8 hover:decoration-forest">{h.seeAll(catalog.length)}</Link>
          </div>
          <ul className="mt-10 grid gap-4 sm:gap-5 lg:grid-cols-12">
            {cats.map((c, i) => (
              <li key={c.slug} className={i === 0 ? "lg:col-span-7 lg:row-span-2" : "lg:col-span-5"}>
                <Link href={`/products?cat=${c.slug}`} className="theme-fixed group relative block h-full overflow-hidden rounded-sm bg-ivory-200">
                  <div className={`reveal-img relative w-full ${i === 0 ? "aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[36rem]" : "aspect-[16/10]"}`}>
                    <Image src={categoryArt[c.slug]} alt="" fill placeholder="blur" sizes={i === 0 ? "(min-width: 1024px) 58vw, 100vw" : "(min-width: 1024px) 42vw, 100vw"} className="object-cover transition-transform duration-[1.2s] ease-[var(--ease-out-soft)] group-hover:scale-[1.05]" />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-forest-900/75 via-forest-900/30 to-transparent p-5 pt-16 text-ivory sm:p-7">
                    <div>
                      <p className="text-xs text-ivory/75">{h.items(count(c.slug))}</p>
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
            <div className="reveal mt-8 flex flex-wrap items-center gap-2" aria-label={h.shortcutsLabel}>
              <span className="mr-1 text-sm text-ink/60">{h.shortcutsTitle}</span>
              {shortcuts.map(({ q, en }) => (
                <Link key={q} href={`/products${filtersToQuery({ q })}`} className="inline-flex min-h-11 items-center rounded-full border border-ivory-300 bg-ivory px-4 text-sm font-medium text-forest transition hover:border-forest">
                  {lang === "th" ? q : en}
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
                <p className="eyebrow text-forest-500">{h.railEyebrow}</p>
                <h2 id="everyday" className="mt-2 font-display text-4xl font-bold text-forest sm:text-5xl">{h.railTitle}</h2>
              </div>
              <p className="max-w-sm text-ink/70">{h.railNote}</p>
            </div>
            <ul className="no-scrollbar mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-2 sm:scroll-px-8 sm:px-8 lg:grid lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12 lg:overflow-visible">
              {rail.map((p) => (
                <li key={p.sku} className="w-[68%] shrink-0 snap-start sm:w-[40%] lg:w-auto">
                  <ProductCard product={p} lang={lang} />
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
              <Image src={ritual} alt={h.storyAlt} fill placeholder="blur" sizes="(min-width: 1024px) 45vw, 100vw" className="parallax scale-110 object-cover [--drift:-40px]" />
            </div>
            <figcaption className="mt-3 text-xs text-ink/55">{h.storyCaption}</figcaption>
          </figure>
          <div className="lg:col-span-6">
            <p className="eyebrow reveal text-forest-500">{h.storyEyebrow}</p>
            <h2 id="story" className="reveal mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">
              {h.storyTitle[0]}<br />{h.storyTitle[1]}
            </h2>
            <p className="reveal mt-6 text-lg text-ink/80">
              {h.storyBody}
            </p>
            <blockquote className="reveal mt-8 border-l-2 border-champagne pl-5 font-display text-2xl leading-snug text-forest">
              {h.storyQuote}
            </blockquote>
            <div className="reveal mt-8">
              <ButtonLink href="/about" variant="secondary">{h.storyCta}</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 5. Interactive brand experience ---------- */}
      <section id="experience" aria-labelledby="exp" className="theme-fixed scroll-mt-16 bg-forest text-ivory">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:py-28">
          <div className="lg:col-span-4">
            <p className="eyebrow reveal text-champagne">{h.expEyebrow}</p>
            <h2 id="exp" className="reveal mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">{h.expTitle}</h2>
            <p className="reveal mt-5 text-ivory/80">
              {h.expBody}
            </p>
            <ul className="reveal mt-6 space-y-2 text-sm text-ivory/70">
              {h.expHints.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
          <NViewer still={nStill} alt={h.expAlt} className="aspect-square w-full rounded-sm lg:col-span-8 lg:aspect-[16/11]" />
        </div>
      </section>

      {/* ---------- 6. Membership ---------- */}
      <section aria-labelledby="member" className="overflow-hidden bg-champagne-100/60">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-28">
          <div className="order-2 lg:order-1">
            <p className="eyebrow reveal text-forest-500">{h.memberEyebrow}</p>
            <h2 id="member" className="reveal mt-3 font-display text-4xl font-bold leading-tight text-forest sm:text-5xl">{h.memberTitle[0]}<br />{h.memberTitle[1]}</h2>
            <ol className="mt-8 divide-y divide-forest/15 border-y border-forest/15">
              {h.benefits.map((f, i) => (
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
              <ButtonLink href="/member">{h.memberCta}</ButtonLink>
              <ButtonLink href="/about#membership" variant="secondary">{h.memberMore}</ButtonLink>
            </div>
            <p className="mt-4 text-sm text-ink/60">{h.memberNote}</p>
          </div>
          <div className="order-1 mx-auto w-full max-w-md lg:order-2">
            <MemberCard />
            <p className="mt-10 text-center text-xs text-ink/50">{h.cardNote}</p>
          </div>
        </div>
      </section>

      {/* ---------- 7. The physical store ---------- */}
      <section aria-labelledby="visit">
        <figure className="relative">
          <div className="reveal-img relative aspect-[4/3] w-full overflow-hidden sm:aspect-[21/9]">
            <Image src={storeConcept} alt={h.storeAlt} fill placeholder="blur" sizes="100vw" className="object-cover" />
          </div>
          <figcaption className="absolute bottom-3 left-3 rounded-full bg-ivory/90 px-3 py-1 text-xs text-ink/75 backdrop-blur-sm">{h.storeCaption}</figcaption>
        </figure>
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-4">
            <p className="eyebrow reveal text-forest-500">{h.visitEyebrow}</p>
            <h2 id="visit" className="reveal mt-3 font-display text-4xl font-bold text-forest sm:text-5xl">{h.visitTitle}</h2>
            <p className="reveal mt-4 text-ink/75">{h.visitBody(opening)}</p>
            <div className="reveal mt-8">
              <ButtonLink href="/contact">{h.visitCta}</ButtonLink>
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
