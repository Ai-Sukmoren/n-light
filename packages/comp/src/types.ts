import type { AurumWindow, PeriodRule, RankCode } from "./params.ts";

export type BuyerTier = "BO" | "MEMBER" | "NONE";
/** Per-bill customer check (sale_signal.customer_check). Anything other than OK -> Own BV, no Retail, no ARC. */
export type CustomerCheck = "OK" | "OWN_MATCH" | "UNVERIFIED" | "HOLD" | string;

export interface NodeInput { id: string; sponsorId: string | null }

/** One paid sale line (bill) of the period. Returns before close are simply absent. */
export interface SaleInput {
  id: string;
  bv: number;
  paidSatang: bigint;
  buyerTier: BuyerTier;
  /** Buyer member id; null for walk-ins without an account [D17]. */
  buyerId: string | null;
  posTagBoId?: string | null;
  otpVerified?: boolean;
  myShopBoId?: string | null;
  referralBoId?: string | null;
  sponsorBoId?: string | null;
  customerId?: string | null;
  check?: CustomerCheck;
  retailSatang?: bigint;
  /** True when the bill's 15-day return window is still open at period close -> Retail carries. */
  returnWindowOpenAtClose?: boolean;
}

export interface MemberHistory {
  /** Newest-first 0/1 bits for previous cycles: Aurum month (R3 + teamOk + PV >= 400). */
  aurumPrev?: number[];
  /** Newest-first 0/1 bits for previous cycles: QL month (R1+ and teamOk). */
  qlPrev?: number[];
}

export interface PeriodInput {
  id: string;
  nodes: NodeInput[];
  /** Non-BO members -> their sponsor (member or BO), used for nearestBoUpline [D2]. */
  members?: Record<string, string>;
  sales: SaleInput[];
  history?: Record<string, MemberHistory>;
  /** 0 = first cycle of the store FY (26 Dec - 25 Jan) ... 11 = cycle closing 25 Dec. */
  fyCycleIndex?: number;
  aurumWindow?: AurumWindow;
  periodRule?: PeriodRule;
}

export type LedgerType = "RETAIL" | "PVB" | "DIFF" | "OVERRIDE" | "LEAD_STEWARD" | "LEAD_GEN" | "FORFEIT" | "CAP_CUT" | "CLAWBACK" | "ADJUSTMENT";

export interface LedgerLine { type: LedgerType; satang: bigint; payable: boolean; src?: string }

export interface MemberStats {
  rank: RankCode | null;
  teamOk: boolean;
  ownBv: number;
  customerBv: number;
  pcv: number;
  pcvRaw: number;
  cappedBv: number;
  gbv: number;
  arc: number;
  ql: number;
  aurum: boolean;
  retailCarryNextCycleSatang: bigint;
}

export interface MemberResult { stats: MemberStats; lines: LedgerLine[]; paidSatang: bigint }

export interface PeriodResult {
  fixture: string;
  rules: "spec v2.1";
  periodRule: PeriodRule;
  aurumWindow: AurumWindow;
  aurumWindowCycles: number;
  poolBaseBv: number;
  unattributedBv: number;
  bos: Record<string, MemberResult>;
  /** Totals for the pool assertions (not part of the golden JSON). */
  totals: { dSatang: bigint; overrideSatang: bigint; lSatang: bigint; forfeitSatang: bigint; capCutSatang: bigint; retailSatang: bigint };
}
