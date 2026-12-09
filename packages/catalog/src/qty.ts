/** Quantity is stored as integer centi-units (×100): 1 piece = 100, 12.75 g = 1275. */

export const QTY_SCALE = 100;
export const MAX_QTY_UNITS = 999;

export function toCenti(units: number): number {
  return Math.round(units * QTY_SCALE);
}

export function fromCenti(centi: number): number {
  return centi / QTY_SCALE;
}

/** Accepts up to 2 decimal places; returns centi-units or null when invalid. */
export function parseQtyUnits(raw: number, { allowFractional }: { allowFractional: boolean }): number | null {
  if (!Number.isFinite(raw) || raw <= 0 || raw > MAX_QTY_UNITS) return null;
  const centi = toCenti(raw);
  if (Math.abs(fromCenti(centi) - raw) > 1e-9) return null;
  if (!allowFractional && centi % QTY_SCALE !== 0) return null;
  return centi;
}

export function formatQty(centi: number): string {
  const u = fromCenti(centi);
  return Number.isInteger(u) ? String(u) : u.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
