/**
 * Purchase points (BV / PV) arithmetic shared by checkout, the POS cart preview and the member statement.
 * One implementation, so what the cashier sees in the cart equals what is stored on the receipt.
 *
 * BV is a whole number per unit. PV is stored in tenths ("pvDeci": 15 = PV 1.5).
 * Quantity is in centi-units (see qty.ts): 1 piece = 100, 12.75 g = 1275.
 * Discounts never change points: they depend only on the product snapshot and the quantity.
 */
import { QTY_SCALE, toCenti } from "./qty.ts";

/** BV for a line = unit BV × quantity, truncated to a whole number. */
export const linePoints = (bv: number, qtyCenti: number) => Math.trunc((bv * qtyCenti) / QTY_SCALE);

/** PV (in tenths) for a line = unit PV × quantity, truncated to a tenth. */
export const linePvDeci = (pvDeci: number, qtyCenti: number) => Math.trunc((pvDeci * qtyCenti) / QTY_SCALE);

/**
 * Share of a line's points reversed when `returnedCenti` more units come back after `alreadyReturnedCenti`.
 * Cumulative, so partial returns never reverse more than the line earned.
 */
export function reversedShare(linePointsTotal: number, lineQtyCenti: number, alreadyReturnedCenti: number, returnedCenti: number) {
  const upTo = (n: number) => Math.floor((linePointsTotal * n) / lineQtyCenti);
  return upTo(alreadyReturnedCenti + returnedCenti) - upTo(alreadyReturnedCenti);
}

export type PointsLine = { bv: number; pvDeci: number; qtyUnits: number };

/** Points for one cart line from its display quantity (pieces or grams, ≤ 2 decimals). */
export function cartLinePoints(l: PointsLine) {
  const qtyCenti = toCenti(l.qtyUnits);
  return { bv: linePoints(l.bv, qtyCenti), pvDeci: linePvDeci(l.pvDeci, qtyCenti) };
}

/** Cart totals: the sum of the per-line values, exactly as the receipt stores and adds them. */
export function cartPointsTotals(lines: PointsLine[]) {
  return lines.reduce(
    (t, l) => {
      const p = cartLinePoints(l);
      return { bv: t.bv + p.bv, pvDeci: t.pvDeci + p.pvDeci };
    },
    { bv: 0, pvDeci: 0 },
  );
}

/** "1.5", "55.0". PV is held in tenths. */
export const formatPv = (pvDeci: number) => (pvDeci / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "1,234". */
export const formatBv = (bv: number) => bv.toLocaleString("en-US", { maximumFractionDigits: 0 });
