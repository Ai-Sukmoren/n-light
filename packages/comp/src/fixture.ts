// Adapters between the golden fixture JSON (Keita's comp7030/golden/*.json, snake_case, satang as numbers)
// and the engine types (camelCase, satang as bigint).
import { satangToNumber } from "./money.ts";
import type { PeriodInput, PeriodResult, SaleInput } from "./types.ts";

type J = Record<string, any>;
const big = (v: unknown) => {
  if (v === undefined || v === null) return 0n;
  if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new RangeError(`satang must be an integer, got ${v}`);
  return BigInt(v);
};

export function fromFixture(fx: J): PeriodInput {
  const sales: SaleInput[] = (fx.sales as J[]).map((s) => ({
    id: s.id, bv: s.bv, paidSatang: big(s.paid_satang), buyerTier: s.buyer_tier ?? "NONE", buyerId: s.buyer ?? null,
    posTagBoId: s.pos_tag ?? null, otpVerified: !!s.otp, myShopBoId: s.my_shop ?? null, referralBoId: s.referral ?? null,
    sponsorBoId: s.sponsor_attr ?? null, customerId: s.customer ?? null, check: s.check ?? "OK",
    retailSatang: big(s.retail_satang), returnWindowOpenAtClose: !!s.return_window_open_at_close,
  }));
  const history: PeriodInput["history"] = {};
  for (const [k, h] of Object.entries((fx.history ?? {}) as Record<string, J>)) history[k] = { aurumPrev: h.aurum_prev, qlPrev: h.ql_prev };
  return {
    id: fx.id, nodes: (fx.nodes as J[]).map((x) => ({ id: x.id, sponsorId: x.sponsor ?? null })),
    members: fx.members ?? {}, sales, history, fyCycleIndex: fx.fy_cycle_index, aurumWindow: fx.aurum_window,
    periodRule: fx.period_rule,
  };
}

/** Render a result in the exact golden JSON shape (golden_engine.compute output). */
export function toGolden(r: PeriodResult): J {
  const bos: J = {};
  for (const [k, b] of Object.entries(r.bos)) {
    const s = b.stats;
    bos[k] = {
      stats: {
        rank: s.rank, team_ok: s.teamOk, own_bv: s.ownBv, customer_bv: s.customerBv, pcv: s.pcv, pcv_raw: s.pcvRaw,
        capped_bv: s.cappedBv, gbv: s.gbv, arc: s.arc, ql: s.ql, aurum: s.aurum,
        retail_carry_next_cycle_satang: satangToNumber(s.retailCarryNextCycleSatang),
      },
      lines: b.lines.map((l) => ({ type: l.type, satang: satangToNumber(l.satang), payable: l.payable, ...(l.src ? { src: l.src } : {}) })),
      paid_satang: satangToNumber(b.paidSatang),
    };
  }
  return {
    fixture: r.fixture, rules: r.rules, period_rule: r.periodRule, aurum_window: r.aurumWindow,
    aurum_window_cycles: r.aurumWindowCycles, pool_base_bv: r.poolBaseBv, unattributed_bv: r.unattributedBv,
    units: { bv: "BV (int)", money: "satang (int)" }, bos,
  };
}
