// Periods [LOCKS §22, locked 10 Dec 2026]: one N-light cycle = 26th 00:00 -> 25th 23:59:59 Asia/Bangkok,
// closes on the 25th, paid by the 27th. Period key yyyymm = the month whose 25th closes it
// (202612 = 26 Nov - 25 Dec 2026). No "endsAt + 15 days" close guard: returns after close become CLAWBACK.
// Aurum window = store FY 26 Dec -> 25 Dec [LOCKS §31]. 'calendar' is kept only as an alternative rule.
import type { PeriodRule } from "./params.ts";

const BKK_OFFSET_MS = 7 * 3600_000;   // Asia/Bangkok, no DST
const DAY_MS = 86_400_000;

export interface YMD { y: number; m: number; d: number }
export interface Period {
  key: number;            // yyyymm
  rule: PeriodRule;
  startUtc: Date;         // inclusive
  endUtc: Date;           // exclusive
  closeOn: YMD;           // Bangkok date the period closes
  payBy: YMD;             // Bangkok date payout is due
}

export function bangkokDate(t: Date): YMD {
  const b = new Date(t.getTime() + BKK_OFFSET_MS);
  return { y: b.getUTCFullYear(), m: b.getUTCMonth() + 1, d: b.getUTCDate() };
}
function bkkMidnightUtc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d) - BKK_OFFSET_MS);
}
function addMonths(y: number, m: number, k: number): { y: number; m: number } {
  const z = y * 12 + (m - 1) + k;
  return { y: Math.floor(z / 12), m: (z % 12) + 1 };
}
const dayNumber = (x: YMD) => Date.UTC(x.y, x.m - 1, x.d) / DAY_MS;

export function periodByKey(key: number, rule: PeriodRule = "locks_26_25"): Period {
  const y = Math.floor(key / 100), m = key % 100;
  if (m < 1 || m > 12) throw new RangeError(`bad period key ${key}`);
  if (rule === "locks_26_25") {
    const prev = addMonths(y, m, -1);
    return {
      key, rule,
      startUtc: bkkMidnightUtc(prev.y, prev.m, 26),
      endUtc: bkkMidnightUtc(y, m, 26),
      closeOn: { y, m, d: 25 },
      payBy: { y, m, d: 27 },
    };
  }
  const next = addMonths(y, m, 1);
  return {
    key, rule,
    startUtc: bkkMidnightUtc(y, m, 1),
    endUtc: bkkMidnightUtc(next.y, next.m, 1),
    closeOn: { y, m, d: new Date(Date.UTC(next.y, next.m - 1, 0)).getUTCDate() },
    payBy: { y: next.y, m: next.m, d: 20 },
  };
}

/** Which period a paid instant belongs to (online: payment confirmation time; POS: payment time). */
export function periodOf(t: Date, rule: PeriodRule = "locks_26_25"): Period {
  const { y, m, d } = bangkokDate(t);
  if (rule === "locks_26_25" && d >= 26) { const n = addMonths(y, m, 1); return periodByKey(n.y * 100 + n.m, rule); }
  return periodByKey(y * 100 + m, rule);
}

/** Number of periods from a to b (b - a), e.g. 202612 -> 202702 = 2. */
export function periodsBetween(a: number, b: number): number {
  return (Math.floor(b / 100) * 12 + (b % 100)) - (Math.floor(a / 100) * 12 + (a % 100));
}

export function nextPeriodKey(key: number): number {
  const n = addMonths(Math.floor(key / 100), key % 100, 1); return n.y * 100 + n.m;
}

/** Store FY position: 0 = cycle 26 Dec - 25 Jan (key yyyy01) ... 11 = cycle closing 25 Dec (key yyyy12). */
export function fyCycleIndex(key: number): number {
  return (key % 100) - 1;
}

/** Store FY a period belongs to, named by the year whose 25 Dec closes it. */
export function storeFiscalYear(key: number): number {
  return Math.floor(key / 100);
}

/**
 * [D18] Is the bill's return window still open when the period closes? The window ends holdDays after
 * the Bangkok paid date; with 15 days and the 25th close, bills dated the 11th-25th carry their Retail.
 */
export function returnWindowOpenAtClose(paidAt: Date, period: Period, holdDays = 15): boolean {
  return dayNumber(bangkokDate(paidAt)) + holdDays > dayNumber(period.closeOn);
}

/** Bangkok date on which a hold placed at close is released (close + holdDays). */
export function holdUntil(period: Period, holdDays = 15): YMD {
  const t = new Date((dayNumber(period.closeOn) + holdDays) * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/**
 * [D11, Keita 10 Dec 2026] Team income of a new BO's cycle is released on the pay date (27th) of the
 * next cycle: the 15-day window after a close on the 25th ends on the 9th, which falls inside the next
 * cycle, and that cycle pays on the 27th. Example: cycle 202612 (close 25 Dec) -> window ends 9 Jan ->
 * released on the 27 Jan pay date of cycle 202701.
 */
export function newBoHoldReleaseDate(originKey: number, rule: PeriodRule = "locks_26_25"): YMD {
  return periodByKey(nextPeriodKey(originKey), rule).payBy;
}

const ymdCmp = (a: YMD, b: YMD) => (a.y - b.y) || (a.m - b.m) || (a.d - b.d);

/** Has the held team income of originKey been released as of the Bangkok date `asOf`? */
export function newBoHoldReleased(originKey: number, asOf: YMD, rule: PeriodRule = "locks_26_25"): boolean {
  return ymdCmp(asOf, newBoHoldReleaseDate(originKey, rule)) >= 0;
}
