import { formatBv, formatPv } from "@nlight/catalog/points";

/**
 * PV / BV badge for the signed-in member area. The numbers are passed in by the caller and only member pages
 * ever have them: public pages receive products with no BV/PV fields, so they cannot render this.
 */
export function PointsBadge({ bv, pvDeci, note }: { bv: number; pvDeci: number; note: string }) {
  return (
    <span className="inline-flex gap-1.5 text-xs text-forest-700" title={note} data-testid="points">
      <span className="rounded bg-sage px-1.5 py-0.5">PV {formatPv(pvDeci)}</span>
      <span className="rounded bg-sage px-1.5 py-0.5">BV {formatBv(bv)}</span>
    </span>
  );
}
