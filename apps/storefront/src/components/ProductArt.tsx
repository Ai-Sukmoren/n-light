import type { CategorySlug } from "@nlight/catalog/categories";
import { Logo } from "./Logo";

/**
 * Shown where a product has no photograph yet. It is deliberately typographic (the product's real
 * name and size over an abstract shape), so it can never be mistaken for packaging or a label.
 * Real photos listed in products.xlsx replace it automatically.
 */
const look: Record<CategorySlug, { bg: string; ink: string; shape: string }> = {
  fnb: { bg: "bg-sage-100", ink: "text-forest", shape: "rounded-full bg-sage" },
  accessories: { bg: "bg-champagne-100", ink: "text-forest", shape: "rounded-t-full bg-champagne/70" },
  merch: { bg: "bg-forest", ink: "text-ivory", shape: "rounded-[18%] bg-forest-700" },
  herbal: { bg: "bg-sage-100", ink: "text-forest", shape: "rounded-t-full bg-sage" },
  skincare: { bg: "bg-ivory-200", ink: "text-forest", shape: "rounded-full bg-champagne/60" },
  essentials: { bg: "bg-ivory-200", ink: "text-forest", shape: "rounded-[18%] bg-sage/70" },
  flowers: { bg: "bg-sage-100", ink: "text-forest", shape: "rounded-full bg-sage" },
};

/** Stays in its light colours in dark mode too, like a photograph would. */
export function ProductArt({ name, size, category, note, large }: { name: string; size: string; category: CategorySlug; note: string; large?: boolean }) {
  const l = look[category];
  return (
    <div className={`theme-fixed @container absolute inset-0 overflow-hidden ${l.bg} ${l.ink}`} role="img" aria-label={`${name} ${size} ${note}`}>
      <span aria-hidden className={`absolute left-[52%] top-[14%] aspect-square w-[46%] opacity-80 transition-transform duration-700 ease-[var(--ease-out-soft)] group-hover:-translate-y-[3%] group-hover:rotate-3 ${l.shape}`} />
      <span aria-hidden className="absolute left-[44%] top-[48%] aspect-square w-[14%] rounded-full bg-current opacity-[0.07]" />
      <span aria-hidden className="absolute left-[5%] top-[5%] w-[34%] opacity-70">
        <Logo tone={category === "merch" ? "ivory" : "forest"} decorative className="h-auto w-full" />
      </span>
      <span aria-hidden className="absolute inset-x-[7%] bottom-[7%] block">
        <span className="block h-px w-[18%] bg-champagne" />
        <span className={`mt-[3cqw] line-clamp-3 font-display font-bold leading-[1.2] ${large ? "text-[7.5cqw]" : "text-[9cqw]"}`}>{name}</span>
        <span className="mt-[1.5cqw] block text-[5.5cqw] opacity-70">{size}</span>
      </span>
    </div>
  );
}
