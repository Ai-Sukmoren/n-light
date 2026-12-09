import { formatBaht } from "@nlight/catalog/money";
import type { CategorySlug } from "@nlight/catalog/categories";

/**
 * Language and theme preferences, shared by server and browser code.
 * Thai is the default; the visitor's choice is kept in a cookie so every page (and its first paint) matches it.
 */
export type Lang = "th" | "en";
export const LANG_COOKIE = "nl-lang";
export const THEME_COOKIE = "nl-theme";
export type Theme = "light" | "dark";

export const asLang = (v: string | undefined): Lang => (v === "en" ? "en" : "th");
export const asTheme = (v: string | undefined): Theme | undefined => (v === "light" || v === "dark" ? v : undefined);

/** English category labels; the Thai ones live with the catalog. */
export const CATEGORY_EN: Record<CategorySlug, { name: string; blurb: string }> = {
  herbal: { name: "Herbal", blurb: "Herbal teas, balms, massage oils and other Thai plant products" },
  skincare: { name: "Skincare", blurb: "Soap, lotion and everyday skincare" },
  essentials: { name: "Everyday essentials", blurb: "Household and personal items for every day" },
  fnb: { name: "Food & drinks", blurb: "Drinks, snacks and other food from the shop" },
  accessories: { name: "Accessories", blurb: "Accessories and small goods sold in store" },
  merch: { name: "Merchandise", blurb: "Shirts and keepsakes from Broccoli / N-light" },
  flowers: { name: "Flowers", blurb: "Training items for in-store practice only" },
};

/** A category list in the visitor's language, keeping the catalog's order and slugs. */
export function localCategories<C extends { slug: CategorySlug; name: string; blurb: string }>(cats: readonly C[], lang: Lang): C[] {
  return lang === "th" ? [...cats] : cats.map((c) => ({ ...c, ...CATEGORY_EN[c.slug] }));
}

const UNITS: [RegExp, string][] = [
  [/ซอง/g, "sachets"],
  [/กรัม/g, "g"],
  [/มล\./g, "ml"],
  [/ม้วน/g, "rolls"],
  [/ชิ้น/g, "pc"],
  [/\sx\s/g, " × "],
];

/** "100 มล." → "100 ml". Sizes are catalogue data, so only the units are translated. */
export function localSize(size: string, lang: Lang) {
  return lang === "th" ? size : UNITS.reduce((s, [re, en]) => s.replace(re, en), size);
}

const en = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export function formatPrice(satang: number, lang: Lang) {
  if (lang === "th") return formatBaht(satang);
  const sign = satang < 0 ? "−" : "";
  return `${sign}฿${en.format(Math.abs(satang) / 100)}`;
}

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The store's opening date as entered in Thai ("มกราคม 2570"), in English when asked ("January 2027"). */
export function localOpening(opening: string, lang: Lang) {
  if (lang === "th") return opening;
  const m = opening.match(/^(\S+)\s+(\d{4})$/);
  const i = m ? TH_MONTHS.indexOf(m[1]) : -1;
  return m && i >= 0 ? `${EN_MONTHS[i]} ${Number(m[2]) - 543}` : opening;
}

export function formatDate(iso: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium" }).format(new Date(iso));
}
