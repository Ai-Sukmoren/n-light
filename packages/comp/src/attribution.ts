// Step 1: attribution [D2 / D17], customer checks, the D19 per-customer cap, ARC and PCV.
import { assertBv, assertSatang } from "./money.ts";
import type { PlanParams } from "./params.ts";
import type { PeriodInput, SaleInput } from "./types.ts";
import { parentIndex } from "./tree.ts";

export type AttributionSource = "POS_TAG" | "MYSHOP" | "REFERRAL_CODE" | "SPONSOR" | "NEAREST_BO_UPLINE";

export interface Attributed {
  ids: string[];
  ix: Map<string, number>;
  parent: number[];
  /** Own BV after the cap (includes capped excess, no-OTP walk-ins and failed checks). */
  own: number[];
  /** Customer BV counted after the D19 cap. */
  cust: number[];
  arc: number[];
  pcv: number[];
  pcvRaw: number[];
  capped: number[];
  retail: bigint[];
  retailCarry: bigint[];
  unattributed: number;
  /** [D19] Retail on the capped excess, not earned (kept with the company). */
  retailD19Excluded: bigint[];
}

/** D2 order: POS tag > My Shop > referral code > sponsor; then MEMBER -> nearest BO upline; NONE -> nobody. */
export function attributeSale(s: SaleInput, isBo: (id: string) => boolean, members: Record<string, string>):
  { bo: string | null; source: AttributionSource | null; walkinNoOtp: boolean } {
  if (s.posTagBoId) return { bo: s.posTagBoId, source: "POS_TAG", walkinNoOtp: !s.otpVerified };
  if (s.myShopBoId) return { bo: s.myShopBoId, source: "MYSHOP", walkinNoOtp: false };
  if (s.referralBoId) return { bo: s.referralBoId, source: "REFERRAL_CODE", walkinNoOtp: false };
  if (s.sponsorBoId) return { bo: s.sponsorBoId, source: "SPONSOR", walkinNoOtp: false };
  if (s.buyerTier === "MEMBER" && s.buyerId) {
    const bo = nearestBoUpline(s.buyerId, isBo, members);
    return { bo, source: bo ? "NEAREST_BO_UPLINE" : null, walkinNoOtp: false };
  }
  return { bo: null, source: null, walkinNoOtp: false };
}

export function nearestBoUpline(memberId: string, isBo: (id: string) => boolean, members: Record<string, string>): string | null {
  let m = memberId; const seen = new Set<string>();
  for (;;) {
    const up = members[m];
    if (up === undefined || seen.has(up)) return null;
    if (isBo(up)) return up;
    seen.add(up); m = up;
  }
}

export function attribute(fx: PeriodInput, P: PlanParams): Attributed {
  const ids = fx.nodes.map((x) => x.id);
  const ix = new Map(ids.map((k, i) => [k, i]));
  const parent = parentIndex(ids, fx.nodes.map((x) => x.sponsorId));
  const n = ids.length;
  const own = new Array<number>(n).fill(0);
  const retail = new Array<bigint>(n).fill(0n);
  const retailCarry = new Array<bigint>(n).fill(0n);
  const cust: Map<string, number>[] = ids.map(() => new Map());
  const spend: Map<string, bigint>[] = ids.map(() => new Map());
  // retail of each counted-customer bill, kept for the D19 pro-rata below
  // (bo, customer) -> [retail payable now, retail carried], aggregated per customer like golden_engine.py v2.1.1
  const cret = new Map<string, [bigint, bigint]>();
  const members = fx.members ?? {};
  const isBo = (id: string) => ix.has(id);
  const boIndex = (id: string) => {
    const b = ix.get(id);
    if (b === undefined) throw new Error(`sale attributed to unknown BO ${id}`);
    return b;
  };
  let unattributed = 0;

  for (const s of fx.sales) {
    const bv = assertBv(s.bv, `bv of ${s.id}`);
    if (s.buyerTier === "BO" && s.buyerId) { own[boIndex(s.buyerId)] += bv; continue; }
    const a = attributeSale(s, isBo, members);
    if (a.bo === null) { unattributed += bv; continue; }        // untagged walk-in / unlinked NONE: nobody
    const b = boIndex(a.bo);
    const failed = (s.check ?? "OK") !== "OK";
    if (a.walkinNoOtp || failed) { own[b] += bv; continue; }    // Own BV, no Retail, no ARC
    const cid = s.customerId || `bill:${s.id}`;
    cust[b].set(cid, (cust[b].get(cid) ?? 0) + bv);
    spend[b].set(cid, (spend[b].get(cid) ?? 0n) + assertSatang(s.paidSatang ?? 0n));
    const r = assertSatang(s.retailSatang ?? 0n);
    const e = cret.get(JSON.stringify([b, cid])) ?? [0n, 0n];
    if (s.returnWindowOpenAtClose) e[1] += r; else e[0] += r;    // carried: paid next cycle once the 15-day window clears
    cret.set(JSON.stringify([b, cid]), e);
  }

  // D19: lim = floor(custCapPct% x PCV_raw), single pass, excess -> Own BV (no iteration).
  const custCounted = new Array<number>(n).fill(0);
  const capped = new Array<number>(n).fill(0);
  const arc = new Array<number>(n).fill(0);
  const pcvRaw = new Array<number>(n).fill(0);
  const countedOf: Map<string, number>[] = ids.map(() => new Map());
  const retailD19Excluded = new Array<bigint>(n).fill(0n);
  for (let b = 0; b < n; b++) {
    let raw = own[b];
    for (const v of cust[b].values()) raw += v;
    pcvRaw[b] = raw;
    const scaled = P.custCapPct * raw;
    const lim = (scaled - (scaled % 100)) / 100;          // integer floor, no float rounding
    for (const [cid, v] of cust[b]) {
      const counted = Math.min(v, lim);
      custCounted[b] += counted; own[b] += v - counted; capped[b] += v - counted;
      countedOf[b].set(cid, counted);
      if (spend[b].get(cid)! >= P.arcMinSpendSatang) arc[b]++;
    }
  }
  // [D19, spec v2.1.1 §2.1] the capped excess earns NO Retail, like a D17 tagged bill without OTP.
  // Retail is kept pro rata to the counted BV: kept = floor(retail x counted / customer BV), applied once
  // per (BO, customer) to the "payable now" and the "carried" buckets separately (same as golden_engine.py).
  for (let b = 0; b < n; b++) {
    for (const [cid, v] of cust[b]) {
      const counted = countedOf[b].get(cid) ?? 0;
      let [rn, rc] = cret.get(JSON.stringify([b, cid])) ?? [0n, 0n];
      if (v > 0 && counted < v) {
        const kn = (rn * BigInt(counted)) / BigInt(v); const kc = (rc * BigInt(counted)) / BigInt(v);
        retailD19Excluded[b] += (rn - kn) + (rc - kc);
        rn = kn; rc = kc;
      }
      retail[b] += rn; retailCarry[b] += rc;
    }
  }
  const pcv = own.map((o, i) => o + custCounted[i]);
  return { ids, ix, parent, own, cust: custCounted, arc, pcv, pcvRaw, capped, retail, retailCarry, unattributed, retailD19Excluded };
}
