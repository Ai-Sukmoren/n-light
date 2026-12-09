/**
 * Store details shared by the website and POS receipts. Leave a field as null until the owner
 * confirms it: pages then show "รอยืนยันข้อมูลจากร้าน" instead of a guess, the map button stays
 * hidden until `map` holds verified coordinates, and receipts omit the line.
 */
export type StoreInfo = {
  name: string;
  city: string;
  opening: string;
  address: string | null;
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
