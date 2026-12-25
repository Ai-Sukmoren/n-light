import { type Db, nowIso, tx } from "./connection.ts";
import { findMember } from "./members.ts";
import { SaleError } from "./sales.ts";

/**
 * Founding Annual Pass Wave 1 coupons (locked by the owner on 25 Dec 2026).
 *
 * - Fixed deduction ฿250 per coupon; at most 1 coupon per bill.
 * - Minimum spend ฿1,000 per bill, counted AFTER the member tier discount and BEFORE the ฿250.
 * - Each eligible member holds 4 single-use coupons. Stackable with member pricing.
 * - BV/PV of the bill are scaled by netPaid / grossAfterMemberDiscount.
 *
 * Money is integer satang, as everywhere in packages/db.
 */
export const FOUNDING_WAVE_1 = "FOUNDING_WAVE_1";
export const FOUNDING_COUPON_DISCOUNT_SATANG = 25_000;
export const FOUNDING_COUPON_MIN_SPEND_SATANG = 100_000;
export const FOUNDING_WAVE_1_COUPONS_PER_MEMBER = 4;

export type MemberCoupon = {
  id: number;
  code: string;
  campaign: string;
  member_id: number;
  discount_amount: number;
  min_spend: number;
  status: "AVAILABLE" | "REDEEMED" | "VOIDED";
  sale_id: number | null;
  redeemed_at: string | null;
  created_at: string;
};

/**
 * Gives a member their 4 Wave 1 coupons. Idempotent: running it again never creates more than 4
 * (a UNIQUE(member_id, campaign, slot) constraint also enforces the cap in the database).
 */
export function grantFoundingWave1Coupons(db: Db, memberCode: string): { memberId: number; granted: number; coupons: MemberCoupon[] } {
  const m = findMember(db, memberCode);
  if (!m) throw new SaleError("ไม่พบสมาชิก", "bad_member");
  return tx(db, () => {
    const at = nowIso();
    let granted = 0;
    for (let slot = 1; slot <= FOUNDING_WAVE_1_COUPONS_PER_MEMBER; slot++) {
      const code = `FW1-${m.member_code}-${slot}`;
      const r = db.prepare(
        `INSERT INTO member_coupons (code, campaign, member_id, slot, discount_amount, min_spend, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?)
         ON CONFLICT (member_id, campaign, slot) DO NOTHING`,
      ).run(code, FOUNDING_WAVE_1, m.id, slot, FOUNDING_COUPON_DISCOUNT_SATANG, FOUNDING_COUPON_MIN_SPEND_SATANG, at);
      granted += Number(r.changes);
    }
    return { memberId: m.id, granted, coupons: listMemberCoupons(db, m.id) };
  });
}

export function listMemberCoupons(db: Db, memberId: number): MemberCoupon[] {
  return db.prepare(
    `SELECT id, code, campaign, member_id, discount_amount, min_spend, status, sale_id, redeemed_at, created_at
     FROM member_coupons WHERE member_id = ? AND campaign = ? ORDER BY slot`,
  ).all(memberId, FOUNDING_WAVE_1) as MemberCoupon[];
}

/** Coupons the member can still use. */
export function availableFoundingCoupons(db: Db, memberId: number): MemberCoupon[] {
  return listMemberCoupons(db, memberId).filter((c) => c.status === "AVAILABLE");
}

/** Same as availableFoundingCoupons, looked up by member code (for the POS). Unknown/inactive member → null. */
export function foundingCouponSummaryForCode(db: Db, memberCode: string) {
  const m = memberCode.trim() ? findMember(db, memberCode) : null;
  if (!m || m.status !== "active") return null;
  const all = listMemberCoupons(db, m.id);
  return {
    memberId: m.id,
    available: all.filter((c) => c.status === "AVAILABLE").length,
    granted: all.length,
    discountSatang: FOUNDING_COUPON_DISCOUNT_SATANG,
    minSpendSatang: FOUNDING_COUPON_MIN_SPEND_SATANG,
  };
}

/**
 * Splits `amount` across `weights` proportionally, in whole units, summing exactly to `amount`.
 * Largest-remainder method: each share starts at floor(amount × w / Σw); leftover units go to the
 * largest remainders, ties broken by line order. Deterministic, integer-only.
 */
export function allocateProportional(weights: number[], amount: number): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (sum <= 0 || amount <= 0) return weights.map(() => 0);
  const shares = weights.map((w, i) => {
    const prod = w * amount;
    return { i, base: Math.floor(prod / sum), rem: prod % sum };
  });
  let left = amount - shares.reduce((a, s) => a + s.base, 0);
  const order = [...shares].sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const s of order) {
    if (left <= 0) break;
    s.base += 1;
    left -= 1;
  }
  return shares.map((s) => s.base);
}

/**
 * Scales each line's BV (or PV) by net / gross, in whole units.
 *
 * Rounding rule: the BILL total is rounded half-up, target = floor((Σv × net + gross/2) / gross),
 * computed with integers as floor((2 × Σv × net + gross) / (2 × gross)). Each line is then given
 * floor(v × net / gross) and the difference is handed out by largest remainder, so the stored
 * line values always add up to the rounded bill total. Never exceeds the unscaled value.
 */
export function scalePointsProportionally(values: number[], net: number, gross: number): number[] {
  if (gross <= 0 || net >= gross) return [...values];
  if (net <= 0) return values.map(() => 0);
  const total = values.reduce((a, v) => a + v, 0);
  const target = Math.floor((2 * total * net + gross) / (2 * gross));
  const parts = values.map((v, i) => {
    const prod = v * net;
    return { i, base: Math.floor(prod / gross), rem: prod % gross };
  });
  let left = target - parts.reduce((a, p) => a + p.base, 0);
  const order = [...parts].sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const p of order) {
    if (left <= 0) break;
    p.base += 1;
    left -= 1;
  }
  return parts.map((p) => p.base);
}
