import { categories, type CategorySlug } from "./categories.ts";
import type { Product, PublicProduct } from "./catalog.ts";

export const SORTS = {
  recommended: "แนะนำ",
  "price-asc": "ราคา: ต่ำ → สูง",
  "price-desc": "ราคา: สูง → ต่ำ",
} as const;
export type Sort = keyof typeof SORTS;

/** Listing state. It lives in the URL (?q=&cat=&min=&max=&sort=) so results can be shared and restored. */
export type Filters = {
  q: string;
  cat: CategorySlug | "";
  /** Whole baht, inclusive. */
  min: number | null;
  max: number | null;
  sort: Sort;
};

export const NO_FILTERS: Filters = { q: "", cat: "", min: null, max: null, sort: "recommended" };

/** Ready-made price bands shown as chips. */
export const PRICE_BANDS = [
  { label: "ไม่เกิน 100 บาท", min: null, max: 100 },
  { label: "100–200 บาท", min: 100, max: 200 },
  { label: "200 บาทขึ้นไป", min: 200, max: null },
] as const;

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function one(params: Params, key: string) {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

function baht(s: string) {
  if (!/^\d{1,7}$/.test(s)) return null;
  return Number(s);
}

export function parseFilters(params: Params): Filters {
  const cat = one(params, "cat");
  const sort = one(params, "sort");
  let min = baht(one(params, "min"));
  let max = baht(one(params, "max"));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    q: one(params, "q").slice(0, 100),
    cat: categories.some((c) => c.slug === cat) ? (cat as CategorySlug) : "",
    min,
    max,
    sort: sort in SORTS ? (sort as Sort) : "recommended",
  };
}

/** Query string for a listing URL, leaving defaults out so links stay short. */
export function filtersToQuery(f: Partial<Filters>) {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.cat) sp.set("cat", f.cat);
  if (f.min != null) sp.set("min", String(f.min));
  if (f.max != null) sp.set("max", String(f.max));
  if (f.sort && f.sort !== "recommended") sp.set("sort", f.sort);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function hasFilters(f: Filters) {
  return Boolean(f.q || f.cat || f.min != null || f.max != null);
}

/** Case-, width- and space-insensitive form; Thai is written without spaces, so spaces never matter. */
export function normalize(s: string) {
  return s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

const categoryName = (slug: CategorySlug) => categories.find((c) => c.slug === slug)!.name;

/** 0 = no match; higher = better (name prefix > SKU > name contains > category). */
export function matchScore(p: Pick<Product, "name" | "sku" | "category">, q: string) {
  const n = normalize(q);
  if (!n) return 1;
  const name = normalize(p.name);
  if (name.startsWith(n)) return 4;
  if (normalize(p.sku).includes(n)) return 3;
  if (name.includes(n)) return 2;
  if (normalize(categoryName(p.category)).includes(n)) return 1;
  return 0;
}

export function applyFilters<P extends PublicProduct>(products: P[], f: Filters): P[] {
  const scored = products
    .map((p) => ({ p, score: matchScore(p, f.q) }))
    .filter(({ p, score }) => {
      if (score === 0) return false;
      if (f.cat && p.category !== f.cat) return false;
      if (f.min != null && p.priceSatang < f.min * 100) return false;
      if (f.max != null && p.priceSatang > f.max * 100) return false;
      return true;
    });
  const order = categories.map((c) => c.slug as string);
  scored.sort((a, b) => {
    if (f.sort === "price-asc") return a.p.priceSatang - b.p.priceSatang;
    if (f.sort === "price-desc") return b.p.priceSatang - a.p.priceSatang;
    return (
      b.score - a.score ||
      order.indexOf(a.p.category) - order.indexOf(b.p.category) ||
      a.p.name.localeCompare(b.p.name, "th")
    );
  });
  return scored.map(({ p }) => p);
}
