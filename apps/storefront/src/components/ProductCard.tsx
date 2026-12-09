import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { categories } from "@nlight/catalog/categories";
import type { PublicProduct } from "@nlight/catalog";
import { productImageSrc } from "@/lib/images";
import { clientDict } from "@/lib/i18n/client-dict";
import { CATEGORY_EN, formatPrice, localSize, type Lang } from "@/lib/i18n/shared";
import { ProductArt } from "./ProductArt";

const SIZES = "(min-width: 1024px) 300px, (min-width: 640px) 33vw, 50vw";

/**
 * `back` is the listing query string, carried to the product page for its "back to results" link.
 * `refCode` is the member who shared a collection; it travels into the enquiry message.
 */
export function ProductCard({ product: p, lang, back, priority, refCode }: { product: PublicProduct; lang: Lang; back?: string; priority?: boolean; refCode?: string | null }) {
  const q = new URLSearchParams();
  if (back) q.set("back", back);
  if (refCode) q.set("ref", refCode);
  const href = `/products/${encodeURIComponent(p.sku)}${q.size ? `?${q}` : ""}`;
  const catName = lang === "th" ? categories.find((c) => c.slug === p.category)!.name : CATEGORY_EN[p.category].name;
  const size = localSize(p.size, lang);
  return (
    <Link href={href} className="group flex h-full w-full flex-col">
      <ViewTransition name={`product-${p.sku}`} share="morph" default="none">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-sm bg-ivory-200">
          {p.images[0] ? (
            <Image
              src={productImageSrc(p.images[0])}
              alt={`${p.name} ${size}`}
              fill
              sizes={SIZES}
              priority={priority}
              className="object-cover transition-transform duration-700 ease-[var(--ease-out-soft)] group-hover:scale-[1.04]"
            />
          ) : (
            <ProductArt name={p.name} size={size} category={p.category} note={clientDict[lang].card.noPhoto} />
          )}
          {p.sample && (
            <span className="absolute left-2 top-2 rounded-sm bg-champagne-100/95 px-2 text-xs font-medium text-ink/80">{clientDict[lang].card.sample}</span>
          )}
          <span aria-hidden className="absolute bottom-3 right-3 grid h-9 w-9 translate-y-2 place-items-center rounded-full bg-ivory/95 text-forest opacity-0 shadow-sm transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
            →
          </span>
        </div>
      </ViewTransition>
      <div className="flex flex-1 flex-col pt-3">
        <p className="eyebrow !text-[0.65rem] !tracking-[0.18em] text-forest-500">{catName}</p>
        <h3 className="mt-1 line-clamp-2 font-medium leading-snug text-ink decoration-champagne underline-offset-4 group-hover:underline">{p.name}</h3>
        <div className="mt-auto flex items-baseline justify-between gap-2 pt-1.5">
          <p className="text-sm text-ink/60">{size}</p>
          <p className="font-display text-lg font-bold tabular-nums text-forest">{formatPrice(p.priceSatang, lang)}</p>
        </div>
      </div>
    </Link>
  );
}

/** Placeholder with the card's final dimensions, shown while results load. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="flex h-full w-full flex-col">
      <div className="skeleton aspect-[4/5] w-full rounded-sm" />
      <div className="flex flex-1 flex-col gap-2 pt-3">
        <div className="skeleton h-3 w-1/3 rounded" />
        <div className="skeleton h-4 w-4/5 rounded" />
        <div className="skeleton h-3 w-1/2 rounded" />
        <div className="skeleton mt-3 h-5 w-2/5 rounded" />
      </div>
    </div>
  );
}

export const GRID = "grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 lg:gap-y-12";
