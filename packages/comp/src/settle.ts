// Settlement after close [spec §2.9 / §2.10, D11 / D18]: payout netting, new-BO team hold, minimum payout,
// clawback carry (max 3 periods, never a negative payout), retail carry release, recompute policy.
import { assertSatang } from "./money.ts";
import { DEFAULT_PARAMS, type PlanParams } from "./params.ts";
import { newBoHoldReleaseDate, periodsBetween, holdUntil, periodByKey, type YMD } from "./period.ts";
import type { PeriodRule } from "./params.ts";
import type { LedgerLine, LedgerType, PeriodResult } from "./types.ts";

export const TEAM_TYPES: ReadonlySet<LedgerType> = new Set(["DIFF", "OVERRIDE", "LEAD_STEWARD", "LEAD_GEN"]);

export type HoldReason = "NEW_BO_TEAM_HOLD" | "RETURN_WINDOW" | "FRAUD_REVIEW" | "BANK_UNVERIFIED";

/** [D11] A BO is "new" for its first N periods, counting the period it became a BO as the first. */
export function isNewBo(boSinceKey: number, periodKey: number, months = DEFAULT_PARAMS.newBoTeamHoldMonths): boolean {
  const k = periodsBetween(boSinceKey, periodKey);
  return k >= 0 && k < months;
}

export interface SettleInput {
  /** This period's ledger lines for the member (from computePeriod plus any released carry). */
  lines: LedgerLine[];
  /** Positive balance carried in (below minimum) or negative clawback debt carried in. */
  carryInSatang: bigint;
  /** New clawbacks due this period, as a positive amount (Σ|CLAWBACK|). */
  clawbackDueSatang: bigint;
  /** Consecutive periods already ending with a negative carry. */
  negativeCarryPeriods: number;
  /** [D11] Hold team income (new BO within its first months). */
  newBoTeamHold: boolean;
  /** Team income held in an earlier period whose hold has now been released. */
  heldReleasedSatang?: bigint;
  /** Withholding tax, computed outside P0 (Phoenix tax brief). */
  whtSatang?: bigint;
  /** Cycle being settled; needed to date the new-BO team hold release. */
  periodKey?: number;
}

export interface SettleResult {
  grossSatang: bigint;
  heldSatang: bigint;
  holdReason: HoldReason | null;
  netSatang: bigint;
  carryOutSatang: bigint;
  negativeCarryPeriods: number;
  /** Negative balance has carried negativeCarryMaxPeriods periods: send to the core team. */
  escalateToCoreTeam: boolean;
  status: "ACCRUED" | "HELD" | "CARRIED";
  /** [D11] New-BO team income held this period, with its release date (27th of the next cycle) for the dashboard. */
  teamHold: TeamHoldView | null;
}

export function settleMember(x: SettleInput, P: PlanParams = DEFAULT_PARAMS): SettleResult {
  let gross = 0n, team = 0n;
  for (const l of x.lines) {
    if (!l.payable) continue;                         // FORFEIT, CAP_CUT, CLAWBACK are never payable
    if (l.satang < 0n) throw new RangeError(`payable line with negative amount: ${l.type}`);
    gross += l.satang;
    if (TEAM_TYPES.has(l.type)) team += l.satang;
  }
  const held = x.newBoTeamHold ? team : 0n;
  const teamHold: TeamHoldView | null = held > 0n && x.periodKey !== undefined
    ? { originPeriod: x.periodKey, satang: held, releaseOn: newBoHoldReleaseDate(x.periodKey), status: "HELD" }
    : null;
  const due = assertSatang(x.clawbackDueSatang);
  if (due < 0n) throw new RangeError("clawbackDueSatang must be >= 0");
  const avail = gross - held + (x.heldReleasedSatang ?? 0n) + x.carryInSatang;
  const bal = avail - due;
  const wht = assertSatang(x.whtSatang ?? 0n, "whtSatang");
  const payableBeforeWht = bal > 0n && bal >= P.minPayoutSatang ? bal : 0n;
  if (wht < 0n || wht > payableBeforeWht) {
    throw new RangeError("whtSatang must be between zero and the payable balance before withholding");
  }
  const base = { grossSatang: gross, heldSatang: held, holdReason: held > 0n ? "NEW_BO_TEAM_HOLD" as const : null,
    teamHold };
  if (bal < 0n) {
    const neg = x.negativeCarryPeriods + 1;
    return { ...base, netSatang: 0n, carryOutSatang: bal, negativeCarryPeriods: neg,
      escalateToCoreTeam: neg >= P.negativeCarryMaxPeriods, status: "CARRIED" };
  }
  if (bal < P.minPayoutSatang) {
    return { ...base, netSatang: 0n, carryOutSatang: bal, negativeCarryPeriods: 0, escalateToCoreTeam: false,
      status: held > 0n ? "HELD" : "CARRIED" };
  }
  return { ...base, netSatang: bal - wht, carryOutSatang: 0n, negativeCarryPeriods: 0, escalateToCoreTeam: false,
    status: held > 0n ? "HELD" : "ACCRUED" };
}

/** Post-close return: recompute the original period if it is at most recomputeMaxPeriods back, else direct CLAWBACK. */
export function returnPolicy(originKey: number, currentKey: number, P: PlanParams = DEFAULT_PARAMS): "recompute" | "direct_clawback" {
  const k = periodsBetween(originKey, currentKey);
  if (k < 0) throw new RangeError("origin period after current period");
  return k <= P.recomputeMaxPeriods ? "recompute" : "direct_clawback";
}

export interface RecomputeDiff {
  /** Net CLAWBACK rows (negative, payable=false) for members whose payable total went down. */
  clawbacks: Map<string, LedgerLine>;
  /** Increases found by the recompute: not paid to the member, they stay with the company. */
  companyRetained: Map<string, bigint>;
}

/**
 * Recompute diff -> net CLAWBACK only [spec §2.9, Keita 10 Dec 2026].
 * A member whose payable total went down gets a CLAWBACK for the difference; a member whose total went
 * up gets nothing extra ("ไม่จ่ายเพิ่มย้อนหลังให้ใคร"), and the increase is recorded as company-retained.
 */
export function recomputeDiff(before: PeriodResult, after: PeriodResult, srcPeriod: number): RecomputeDiff {
  const clawbacks = new Map<string, LedgerLine>(); const companyRetained = new Map<string, bigint>();
  const ids = new Set([...Object.keys(before.bos), ...Object.keys(after.bos)]);
  for (const id of ids) {
    const b = before.bos[id]?.paidSatang ?? 0n;
    const a = after.bos[id]?.paidSatang ?? 0n;
    if (a < b) clawbacks.set(id, { type: "CLAWBACK", satang: a - b, payable: false, src: `recompute:${srcPeriod}` });
    else if (a > b) companyRetained.set(id, a - b);
  }
  return { clawbacks, companyRetained };
}

/** Back-compat wrapper: the CLAWBACK side of recomputeDiff. */
export function clawbackFromRecompute(before: PeriodResult, after: PeriodResult, srcPeriod: number): Map<string, LedgerLine> {
  return recomputeDiff(before, after, srcPeriod).clawbacks;
}

/** Old return (beyond the recompute window): claw back the bonus and Retail that line generated. */
export function directClawback(amounts: { memberId: string; satang: bigint }[], src: string): Map<string, LedgerLine> {
  const out = new Map<string, LedgerLine>();
  for (const { memberId, satang } of amounts) {
    if (satang <= 0n) continue;
    const cur = out.get(memberId)?.satang ?? 0n;
    out.set(memberId, { type: "CLAWBACK", satang: cur - satang, payable: false, src });
  }
  return out;
}

export interface CarriedRetail { boId: string; saleId: string; satang: bigint; returned: boolean; holdUnreleased: boolean }

/** [D18] Release Retail carried from the previous close once the 15-day window cleared; returned/held bills reverse. */
export function releaseRetailCarry(items: CarriedRetail[]): { lines: Map<string, LedgerLine>; reversed: CarriedRetail[] } {
  const lines = new Map<string, LedgerLine>(); const reversed: CarriedRetail[] = [];
  for (const it of items) {
    if (it.returned || it.holdUnreleased) { reversed.push(it); continue; }
    const cur = lines.get(it.boId)?.satang ?? 0n;
    lines.set(it.boId, { type: "RETAIL", satang: cur + it.satang, payable: true, src: "retail_carry" });
  }
  return { lines, reversed };
}

// ------------------------------------------------------------------ new-BO team hold schedule [D11]
export type TeamHoldStatus = "HELD" | "PENDING_RELEASE" | "RELEASED";

export interface TeamHoldItem {
  /** Cycle whose team income was held. */
  originPeriod: number;
  satang: bigint;
}

export interface TeamHoldView extends TeamHoldItem {
  /** Pay date (27th) of the cycle after originPeriod. */
  releaseOn: YMD;
  /**
   * HELD: still inside the 15-day window after originPeriod's close.
   * PENDING_RELEASE: window cleared, waiting for releaseOn (dashboard "pending release").
   * RELEASED: releaseOn reached.
   */
  status: TeamHoldStatus;
}

/** Dashboard view of a new BO's held team income as of a Bangkok date. */
export function newBoHoldStatus(item: TeamHoldItem, asOf: YMD, holdDays = DEFAULT_PARAMS.holdDays, rule: PeriodRule = "locks_26_25"): TeamHoldView {
  const releaseOn = newBoHoldReleaseDate(item.originPeriod, rule);
  let status: TeamHoldStatus;
  if (ymdLe(releaseOn, asOf)) status = "RELEASED";
  else {
    const win = holdUntil(periodByKey(item.originPeriod, rule), holdDays);
    status = ymdLe(win, asOf) ? "PENDING_RELEASE" : "HELD";
  }
  return { ...item, releaseOn, status };
}

function ymdLe(a: YMD, b: YMD): boolean { return ((a.y - b.y) || (a.m - b.m) || (a.d - b.d)) <= 0; }

// ------------------------------------------------------------------ write-off hook [Keita 10 Dec 2026]
export interface WriteOffApproval {
  /** Person recording the write-off decision. */
  decidedBy: string;
  /** Second approver (4-eyes): must differ from decidedBy. */
  approvedBy: string;
  reason: string;
}

/**
 * P0 hook: a negative clawback carry is written off only with 4-eyes approval, recorded as a positive
 * ADJUSTMENT that offsets the debt. Persisting it and the approval audit trail are P1.
 */
export function writeOffNegativeCarry(carryOutSatang: bigint, approval: WriteOffApproval): { adjustment: LedgerLine; carryAfterSatang: 0n } {
  if (carryOutSatang >= 0n) throw new RangeError("nothing to write off: carry is not negative");
  const a = approval.decidedBy.trim(), b = approval.approvedBy.trim();
  if (!a || !b || a === b) throw new Error("write-off needs 4-eyes approval by two different people");
  return {
    adjustment: { type: "ADJUSTMENT", satang: -carryOutSatang, payable: false, src: `write_off:${approval.reason}` },
    carryAfterSatang: 0n,
  };
}
