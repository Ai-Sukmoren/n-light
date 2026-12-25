import { memberRankReference } from "@nlight/comp/rank-reference";

/**
 * Display-only Comp Plan v2.1.6 figures for the member website (locked 20 Dec 2026).
 * The calculation engine in @nlight/comp still runs the previous rates until Comp P0, so these
 * numbers live here and never feed any calculation.
 */
export const COMP_DISPLAY_VERSION = "v2.1.6";

/** Differential rate (D%) per rank, Nigredo 0 .. Rubedo 3: 5% to 17% in 1% steps. */
export const COMP_V216_DIFFERENTIAL_PCT = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] as const;
export const COMP_V216_BREAKAWAY_PCT = 16.5;
export const COMP_V216_D_PLUS_O_MAX_PCT = 17;
export const COMP_V216_LEADERSHIP_MAX_PCT = 4;
export const COMP_V216_POOL_MAX_PCT = 21;

/** Rank reference rows with the gates unchanged and D% replaced by the v2.1.6 display rates. */
export function compV216RankReference() {
  if (memberRankReference.length !== COMP_V216_DIFFERENTIAL_PCT.length) {
    throw new Error("Comp v2.1.6 display rates do not match the rank reference");
  }
  return memberRankReference.map((r, i) => ({ ...r, differentialPct: COMP_V216_DIFFERENTIAL_PCT[i] }));
}

export const compV216Summary = {
  th: `แผนค่าตอบแทน ${COMP_DISPLAY_VERSION}: อัตรา Differential 13 ขั้น 5%–17% · Rubedo 3 แบบ breakaway 16.5% · D+O ไม่เกิน 17% · Leadership ไม่เกิน 4% · pool รวมไม่เกิน 21% ของ BV`,
  en: `Compensation Plan ${COMP_DISPLAY_VERSION}: 13 differential rates from 5% to 17% · Rubedo 3 breakaway 16.5% · D+O up to 17% · Leadership up to 4% · total pool up to 21% of BV`,
} as const;
