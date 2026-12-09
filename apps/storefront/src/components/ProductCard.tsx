import Image from "next/image";
import Link from "next/link";
import { categories } from "@nlight/catalog/categories";
import { formatBaht } from "@nlight/catalog/money";
import type { PublicProduct } from "@nlight/catalog";
import { productImageSrc } from "@/lib/images";

const SIZES = "(min-width: 1024px) 270px, (min-width: 640px) 33vw, 50vw";

/**
 * `back` is the listing query string, carried to the product page for its "back to results" link.
 * `refCode` is the member who shared a collection; it travels into the enquiry message.
 */
export function ProductCard({ product: p, back, priority, refCode }: { product: PublicProduct; back?: string; priority?: boolean; refCode?: string | null }) {
  const q = new URLSearchParams();
  if (back) q.set("back", back);
  if (refCode) q.set("ref", refCode);
  const href = `/products/${encodeURIComponent(p.sku)}${q.size ? `?${q}` : ""}`;
  const cat = categories.find((c) => c.slug === p.category)!;
  return (
    <Link href={href} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-ivory-300 transition-shadow hover:shadow-md">
      <div className="relative aspect-square w-full overflow-hidden bg-ivory-200">
        {p.images[0] ? (
          <Image
            src={productImageSrc(p.images[0])}
            alt={`${p.name} ${p.size}`}
            fill
            sizes={SIZES}
            priority={priority}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-sm text-ink/50">ยังไม่มีรูปสินค้า</span>
        )}
        {p.sample && (
          <span className="absolute left-2 top-2 rounded bg-glow-100/95 px-2 text-xs font-medium text-ink/80">ข้อมูลตัวอย่าง</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="text-xs text-forest-500">{cat.name}</p>
        <h3 className="mt-0.5 line-clamp-2 font-bold leading-snug text-ink">{p.name}</h3>
        <p className="text-sm text-ink/65">{p.size}</p>
        <p className="mt-auto pt-2 text-lg font-bold text-forest">{formatBaht(p.priceSatang)}</p>
      </div>
    </Link>
  );
}

/** Placeholder with the card's final dimensions, shown while results load. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-ivory-300">
      <div className="skeleton aspect-square w-full" />
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="skeleton h-3 w-1/3 rounded" />
        <div className="skeleton h-4 w-4/5 rounded" />
        <div className="skeleton h-3 w-1/2 rounded" />
        <div className="skeleton mt-3 h-5 w-2/5 rounded" />
      </div>
    </div>
  );
}

export const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4";
