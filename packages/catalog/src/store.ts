/**
 * The ONE place for store details. The website (contact page, footer) and the POS receipt and
 * return slip all read from here, so a value is entered once.
 *
 * Leave a field as null until the owner confirms it. Never guess a value. Wherever a null field
 * is shown, pages and receipts print the placeholder "(รอข้อมูล)" (see `orPending`), and the map
 * button stays hidden until `map` holds verified coordinates.
 * After editing, run `npm run build` and restart the website and the POS.
 */
export type StoreInfo = {
  name: string;
  city: string;
  opening: string;
  address: string | null;
  /** Opening hours as free text, e.g. "ทุกวัน 10:00–20:00". */
  hours: string | null;
  phone: string | null; // as printed, e.g. "02-123-4567"
  /** LINE Official Account, e.g. { id: "@nlight", url: "https://line.me/R/ti/p/@nlight" }. */
  line: { id: string; url: string } | null;
  map: { lat: number; lng: number } | null;
  /** Registered business name and 13-digit tax ID, printed on receipts once supplied. */
  legalName: string | null;
  taxId: string | null;
};

export const store: StoreInfo = {
  name: "N-light",
  city: "กรุงเทพมหานคร",
  opening: "มกราคม 2570",
  address: null,
  hours: null,
  phone: null,
  line: null,
  map: null,
  legalName: null,
  taxId: null,
};

/** Shown wherever a store detail has not been supplied yet. */
export const PENDING = "(รอข้อมูล)";

/** True when the owner has supplied a real (non-blank) value. */
export function hasValue(v: string | null | undefined): v is string {
  return typeof v === "string" && v.trim() !== "";
}

/** The value, trimmed, or "(รอข้อมูล)" when it is missing or blank. */
export function orPending(v: string | null | undefined): string {
  return hasValue(v) ? v.trim() : PENDING;
}

/** A tax ID is printed only if it is exactly 13 digits; anything else counts as missing. */
export function validTaxId(v: string | null | undefined): string | null {
  const digits = typeof v === "string" ? v.replace(/[\s-]/g, "") : "";
  return /^\d{13}$/.test(digits) ? digits : null;
}
