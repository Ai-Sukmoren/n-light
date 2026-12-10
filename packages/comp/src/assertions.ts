// Close-time assertions (kill switch, Handbook §3.7(3)): if any fails, the close is aborted. No silent scaling.
import { mulBp } from "./money.ts";
import { DEFAULT_PARAMS, type PlanParams } from "./params.ts";
import type { PeriodResult } from "./types.ts";

export function assertPeriod(r: PeriodResult, P: PlanParams = DEFAULT_PARAMS): string[] {
  const v: string[] = [];
  const doMax = mulBp(r.poolBaseBv, P.dPlusOMaxBp);
  if (r.totals.dSatang + r.totals.overrideSatang > doMax) v.push(`D+O ${r.totals.dSatang + r.totals.overrideSatang} > ${P.dPlusOMaxBp}bp of pool base (${doMax})`);
  const lMax = mulBp(r.poolBaseBv, P.lMaxBp);
  if (r.totals.lSatang > lMax) v.push(`L ${r.totals.lSatang} > ${P.lMaxBp}bp of pool base (${lMax})`);
  for (const [id, b] of Object.entries(r.bos)) {
    let capped = 0n, L = 0n;
    for (const l of b.lines) {
      if (l.type === "FORFEIT" && l.payable) v.push(`${id}: FORFEIT must not be payable`);
      if (l.type === "CAP_CUT" && (l.payable || l.satang >= 0n)) v.push(`${id}: CAP_CUT must be negative and not payable`);
      if (l.payable && l.satang < 0n) v.push(`${id}: negative payable ${l.type}`);
      if (["PVB", "DIFF", "OVERRIDE", "LEAD_STEWARD", "LEAD_GEN"].includes(l.type)) capped += l.satang;
      if (l.type === "LEAD_STEWARD" || l.type === "LEAD_GEN") L += l.satang;
    }
    if (capped > P.totalCapSatang) v.push(`${id}: D+O+L ${capped} > total cap`);
    if (L > P.lCapSatang) v.push(`${id}: L ${L} > L cap`);
  }
  return v;
}

/** Before persisting a close or issuing payouts, the P1 caller must invoke this with its plan parameters. */
export function requirePeriodWithinCaps(r: PeriodResult, P: PlanParams = DEFAULT_PARAMS): void {
  const violations = assertPeriod(r, P);
  if (violations.length !== 0) throw new Error(`Cannot close commission period: ${violations.join("; ")}`);
}

/** [D16 (ข)] Product-share band: enforce only from minActiveBo; below that, report only. Always report both views. */
export function psBandStatus(x: { activeBo: number; psBp: number; psBpExCompany: number }, P: PlanParams = DEFAULT_PARAMS) {
  const B = P.psBand;
  const inBand = (bp: number) => bp >= B.loBp && bp <= B.hiBp;
  const enforced = B.mode !== "report_only_below_n" || x.activeBo >= B.minActiveBo;
  const checked = B.mode === "exclude_company" ? x.psBpExCompany : x.psBp;
  return {
    enforced, inBandAll: inBand(x.psBp), inBandExCompany: inBand(x.psBpExCompany),
    blockClose: enforced && !inBand(checked),
  };
}
