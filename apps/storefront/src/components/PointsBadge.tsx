import { formatBv, formatPv } from "@nlight/catalog/points";

/** The note shown beside every PV/BV figure. Neutral wording: points from purchases, nothing else. */
export const POINTS_NOTE = "คะแนนสะสมจากการซื้อ";

/**
 * PV / BV badge for the signed-in member area. The numbers are passed in by the caller and only member pages
 * ever have them: public pages receive products with no BV/PV fields, so they cannot render this.
 */
export function PointsBadge({ bv, pvDeci }: { bv: number; pvDeci: number }) {
  return (
    <span className="inline-flex gap-1.5 text-xs text-forest-700" title={POINTS_NOTE} data-testid="points">
      <span className="rounded bg-sage px-1.5 py-0.5">PV {formatPv(pvDeci)}</span>
      <span className="rounded bg-sage px-1.5 py-0.5">BV {formatBv(bv)}</span>
    </span>
  );
}
