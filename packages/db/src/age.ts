/**
 * Age check for member activation / sign-up: members must be at least 20 years old,
 * counted on the Asia/Bangkok calendar date (not the server's UTC date).
 */
export const MIN_MEMBER_AGE = 20;
export const BANGKOK_TZ = "Asia/Bangkok";

export type CalendarDate = { y: number; m: number; d: number };

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: BANGKOK_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export function bangkokDate(now: Date = new Date()): CalendarDate {
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}

export type DobError = "required" | "format" | "invalid" | "future";
export type DobResult = { ok: true; dob: CalendarDate; iso: string } | { ok: false; error: DobError };

/** Accepts the Gregorian ISO date (YYYY-MM-DD) sent by <input type="date">. */
export function parseDob(raw: string | null | undefined, now: Date = new Date()): DobResult {
  const s = (raw ?? "").trim();
  if (!s) return { ok: false, error: "required" };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return { ok: false, error: "format" };
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return { ok: false, error: "invalid" };
  const dob = { y, m: mo, d };
  if (compare(dob, bangkokDate(now)) > 0) return { ok: false, error: "future" };
  return { ok: true, dob, iso: s };
}

function compare(a: CalendarDate, b: CalendarDate) {
  return a.y - b.y || a.m - b.m || a.d - b.d;
}

/**
 * Completed years of age. Someone born on 29 February reaches the next age on 1 March in
 * non-leap years, because 28 February is still before the 29th.
 */
export function ageOn(dob: CalendarDate, today: CalendarDate): number {
  let age = today.y - dob.y;
  if (today.m < dob.m || (today.m === dob.m && today.d < dob.d)) age--;
  return age;
}

export function isOldEnough(dob: CalendarDate, now: Date = new Date(), min = MIN_MEMBER_AGE): boolean {
  return ageOn(dob, bangkokDate(now)) >= min;
}

export type AgeCheck = { ok: true; iso: string } | { ok: false; error: DobError | "underage" };

/** Parses and checks the minimum age in one step. */
export function checkMemberAge(raw: string | null | undefined, now: Date = new Date()): AgeCheck {
  const parsed = parseDob(raw, now);
  if (!parsed.ok) return parsed;
  if (!isOldEnough(parsed.dob, now)) return { ok: false, error: "underage" };
  return { ok: true, iso: parsed.iso };
}
