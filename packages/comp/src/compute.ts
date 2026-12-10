// computePeriod: pure, deterministic close of one period. Input -> per-BO ledger rows. No DB, no clock, no float money.
import { attribute } from "./attribution.ts";
import { totalCap } from "./caps.ts";
import { differential } from "./differential.ts";
import { aurumL } from "./leadership.ts";
import { DEFAULT_PARAMS, RANKS, type PlanParams } from "./params.ts";
import { ranks } from "./rank.ts";
import type { LedgerLine, LedgerType, PeriodInput, PeriodResult } from "./types.ts";

/** Rank-table load check: every dBp is a whole percent (multiple of 100 bp) between 3% and 15%. */
export function validateParams(P: PlanParams) {
  const d = P.ranks.dBp;
  if (d.length !== RANKS.length) throw new RangeError(`rank table needs ${RANKS.length} dBp entries`);
  d.forEach((bp, i) => {
    if (!Number.isInteger(bp) || bp % 100 !== 0 || bp < 300 || bp > 1500)
      throw new RangeError(`dBp[${i}] (${RANKS[i]}) must be a multiple of 100 bp between 300 (3%) and 1500 (15%), got ${bp}`);
  });
}

export function computePeriod(fx: PeriodInput, P: PlanParams = DEFAULT_PARAMS): PeriodResult {
  validateParams(P);
  const A = attribute(fx, P);
  const R = ranks(A, P);
  const D = differential(A, R, P);
  const Lr = aurumL(fx, A, R, P);
  const n = A.ids.length;
  const Ltot = A.ids.map((_, i) => Lr.Ls[i] + Lr.Lg[i]);
  const capped = totalCap(D.pvb, D.td, D.ov, Ltot, P.totalCapSatang);
  const totals = { dSatang: 0n, overrideSatang: 0n, lSatang: 0n, forfeitSatang: 0n, capCutSatang: 0n, retailSatang: 0n };
  const bos: PeriodResult["bos"] = {};
  for (let i = 0; i < n; i++) {
    const lines: LedgerLine[] = [];
    const rows: [LedgerType, bigint, boolean][] = [
      ["RETAIL", A.retail[i], true], ["PVB", capped.pvb[i], true], ["DIFF", capped.td[i], true],
      ["OVERRIDE", capped.ov[i], true], ["LEAD_STEWARD", Lr.Ls[i], true], ["LEAD_GEN", Lr.Lg[i], true],
      ["FORFEIT", D.forfeit[i], false],                     // +F: to the company, never payable
    ];
    for (const [type, satang, payable] of rows) if (satang !== 0n) lines.push({ type, satang, payable });
    for (const c of capped.cuts[i]) lines.push({ type: "CAP_CUT", satang: c.satang, payable: false, src: c.src });
    totals.dSatang += capped.pvb[i] + capped.td[i];
    totals.overrideSatang += capped.ov[i];
    totals.lSatang += Ltot[i];
    totals.forfeitSatang += D.forfeit[i];
    totals.retailSatang += A.retail[i];
    for (const c of capped.cuts[i]) totals.capCutSatang += c.satang;
    bos[A.ids[i]] = {
      stats: {
        rank: R.rk[i] >= 0 ? RANKS[R.rk[i]] : null, teamOk: R.teamOk[i],
        ownBv: A.own[i], customerBv: A.cust[i], pcv: A.pcv[i], pcvRaw: A.pcvRaw[i], cappedBv: A.capped[i],
        gbv: R.gbv[i], arc: A.arc[i], ql: Lr.ql[i], aurum: Lr.aur[i], retailCarryNextCycleSatang: A.retailCarry[i],
      },
      lines,
      paidSatang: lines.reduce((s, l) => (l.payable ? s + l.satang : s), 0n),
    };
  }
  return {
    fixture: fx.id, rules: "spec v2.1", periodRule: fx.periodRule ?? P.periodRule, aurumWindow: Lr.aurumWindow,
    aurumWindowCycles: Lr.fyBits, poolBaseBv: Lr.poolBase, unattributedBv: A.unattributed, bos, totals,
  };
}
