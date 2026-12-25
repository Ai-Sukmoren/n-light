import { store } from "@nlight/catalog/store";
import { dict } from "./i18n/dict";
import { localSize, type Lang } from "./i18n/shared";

export { store, PENDING, hasValue, orPending, validTaxId, type StoreInfo } from "@nlight/catalog/store";

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function mapHref(map: { lat: number; lng: number }) {
  return `https://www.google.com/maps/search/?api=1&query=${map.lat},${map.lng}`;
}

/** Absolute public address; falls back to a site-relative path when no public URL is configured. */
export function siteUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${base.replace(/\/$/, "")}${path}`;
}

/**
 * A member code carried from a member's shared collection (?ref=M0001 or ?ref=NL27001000001).
 * Anything else is ignored, so a phone number can never travel in a shared link.
 */
export function parseRef(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]+/g, "").toUpperCase();
  return /^M\d{4,6}$/.test(code) || /^NL\d{11}$/.test(code) ? code : null;
}

type Inquiry = { name: string; size: string; sku: string };

/** The ready-to-send enquiry: product name, size, SKU, link, and the referring member if any. */
export function inquiryMessage(p: Inquiry, ref?: string | null, lang: Lang = "th") {
  const t = dict[lang].inquiry;
  return [
    t.message(p.name, localSize(p.size, lang), p.sku),
    siteUrl(`/products/${encodeURIComponent(p.sku)}`),
    ref ? t.ref(ref) : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Where "สอบถามสินค้านี้" goes. With a confirmed LINE OA the message is pre-filled in LINE;
 * otherwise the contact page opens with the product named and a copyable message.
 */
export function inquiryHref(p: Inquiry, ref?: string | null, lang: Lang = "th") {
  if (store.line) {
    return `https://line.me/R/oaMessage/${encodeURIComponent(store.line.id)}/?${encodeURIComponent(inquiryMessage(p, ref, lang))}`;
  }
  return `/contact?product=${encodeURIComponent(p.sku)}${ref ? `&ref=${ref}` : ""}`;
}
