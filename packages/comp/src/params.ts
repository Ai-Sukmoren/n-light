// Plan parameters for the N-light 70:30 plan (Spec v2.1). Defaults follow LOCKS; every value is
// overridable per comp_plan_version. Rank tables mirror comp7030/golden_engine.py exactly.

export const RANKS = ["BO", "N1", "N2", "N3", "A1", "A2", "A3", "C1", "C2", "C3", "R1", "R2", "R3"] as const;
export type RankCode = (typeof RANKS)[number];
export const R1 = 10;
export const R3 = 12;

export type PeriodRule = "locks_26_25" | "calendar";
export type AurumWindow = "store_fy" | "rolling12";
export type PsBandMode = "all" | "exclude_company" | "report_only_below_n";

export interface RankTable {
  /** Group BV threshold per rank (BV, int). */
  thr: readonly number[];
  /** Personal PV gate per rank (PV; PCV in BV must be >= 10 x gate). */
  gatePv: readonly number[];
  /** Retail ratio minimum per rank, percent. */
  rrMinPct: readonly number[];
  /** Active retail customers (ARC) minimum per rank. */
  arcMin: readonly number[];
  /** Max share of the threshold one leg may contribute, percent (0 = no leg cap). */
  legPct: readonly number[];
  /** Number of qualifying legs required, and the minimum rank index of such a leg. */
  legN: readonly number[];
  legRank: readonly number[];
  /** Differential percentage per rank, basis points (3%..15%). */
  dBp: readonly number[];
}

export const DEFAULT_RANKS: RankTable = {
  thr: [0, 1000, 3000, 9000, 21000, 45000, 93000, 189000, 381000, 600000, 900000, 1500000, 2400000],
  gatePv: [95, 145, 300, 300, 300, 300, 300, 300, 300, 300, 300, 300, 300],
  rrMinPct: [0, 30, 40, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50],
  arcMin: [1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10],
  legPct: [0, 0, 0, 0, 70, 70, 70, 60, 60, 60, 50, 50, 50],
  legN: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 3],
  legRank: [0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 6, 7, 7],
  dBp: [300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500],
};

export interface PlanParams {
  ranks: RankTable;
  /** Breakaway R3 path-max D, bp (14.5%). */
  breakawayDBp: number;
  /** Override to the first qualified R3 above, bp (0.5%). */
  overrideBp: number;
  /** Steward base share of the pool base, bp (0.40%). */
  stewardBp: number;
  /** GO-12 volB generation pay, bp of PGV (0.30%). */
  genBp: number;
  /** [D9] Gen unlock base X_k = genBaseBv x 2^k. Param, LOCKS default 1,200,000. */
  genBaseBv: number;
  /** [D9] Path A (Aurum weight +1) when GBV minus Aurum sub-legs >= pathABv. LOCKS default 120,000. */
  pathABv: number;
  /** Aurum month requires PCV >= this many BV (PV 400). */
  aurumMinPcv: number;
  lCapSatang: bigint;
  totalCapSatang: bigint;
  /** [D19] Per-customer cap, percent of PCV_raw (floored). */
  custCapPct: number;
  arcMinSpendSatang: bigint;
  /** Return window in days [D18 / Phoenix s.25]. */
  holdDays: number;
  /** [D11] Minimum payout; smaller nets carry forward. */
  minPayoutSatang: bigint;
  /** [D11] New BO: team income held for the first N months. */
  newBoTeamHoldMonths: number;
  fraudClawbackMonths: number;
  /** Returns older than this many periods are not recomputed; they become direct CLAWBACK. */
  recomputeMaxPeriods: number;
  /** [D18] Negative balance may carry this many periods, then goes to the core team. */
  negativeCarryMaxPeriods: number;
  /** Pool limits (kill switch, no silent scaling). */
  dPlusOMaxBp: number;
  lMaxBp: number;
  periodRule: PeriodRule;
  aurumWindow: AurumWindow;
  /** [D16 (ข)] Product-share band policy. */
  psBand: { mode: PsBandMode; minActiveBo: number; loBp: number; hiBp: number; windowMonths: number };
}

export const DEFAULT_PARAMS: PlanParams = {
  ranks: DEFAULT_RANKS,
  breakawayDBp: 1450,
  overrideBp: 50,
  stewardBp: 40,
  genBp: 30,
  genBaseBv: 1_200_000,
  pathABv: 120_000,
  aurumMinPcv: 4000,
  lCapSatang: 150_000_000n,
  totalCapSatang: 200_000_000n,
  custCapPct: 30,
  arcMinSpendSatang: 30_000n,
  holdDays: 15,
  minPayoutSatang: 50_000n,
  newBoTeamHoldMonths: 3,
  fraudClawbackMonths: 12,
  recomputeMaxPeriods: 3,
  negativeCarryMaxPeriods: 3,
  dPlusOMaxBp: 1500,
  lMaxBp: 400,
  periodRule: "locks_26_25",
  aurumWindow: "store_fy",
  psBand: { mode: "report_only_below_n", minActiveBo: 50_000, loBp: 6500, hiBp: 8500, windowMonths: 3 },
};

export function withParams(over: Partial<PlanParams> = {}): PlanParams {
  return { ...DEFAULT_PARAMS, ...over };
}
