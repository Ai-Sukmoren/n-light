/**
 * Server-side tier discounts (D10). Clients never send discount amounts.
 * Applied % = min(tier %, SKU cap). Discounted unit price rounds UP to 0.01 baht (1 satang).
 */

export type MemberTier = "NONE" | "MEMBER" | "BO";

export const TIER_DISCOUNT_PCT: Record<MemberTier, number> = {
  NONE: 0,
  MEMBER: 10,
  BO: 15,
};

export function normalizeTier(raw: string | null | undefined): MemberTier {
  const t = (raw ?? "").trim().toUpperCase();
  if (t === "MEMBER" || t === "BO" || t === "NONE") return t;
  return "NONE"; // fail closed
}

export function skuCapForTier(tier: MemberTier, memberCapPct: number, boCapPct: number): number {
  if (tier === "BO") return boCapPct;
  if (tier === "MEMBER") return memberCapPct;
  return 0;
}

export function appliedDiscountPct(tier: MemberTier, memberCapPct: number, boCapPct: number): number {
  return Math.min(TIER_DISCOUNT_PCT[tier], skuCapForTier(tier, memberCapPct, boCapPct));
}

/** Round discounted unit price UP to the next satang (0.01 baht). */
export function discountedUnitSatang(listSatang: number, discountPct: number): number {
  if (discountPct <= 0) return listSatang;
  // ceil(list * (100 - pct) / 100)
  return Math.ceil((listSatang * (100 - discountPct)) / 100);
}

/**
 * Profit floor (baht), skipped when cost is unknown:
 * 0.86·list·(1−d) − cost − 0.19·BV − 0.10·list ≥ 0.10·list
 */
export function profitFloorOk(listBaht: number, discountPct: number, costBaht: number, bv: number): boolean {
  const d = discountPct / 100;
  const profit = 0.86 * listBaht * (1 - d) - costBaht - 0.19 * bv - 0.1 * listBaht;
  return profit + 1e-9 >= 0.1 * listBaht;
}
