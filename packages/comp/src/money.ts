// Integer money helpers. Money is bigint satang everywhere; BV is a safe integer number.
// No float ever touches a money path.

export function assertBv(v: number, what = "bv"): number {
  if (!Number.isSafeInteger(v) || v < 0) throw new RangeError(`${what} must be a non-negative safe integer, got ${v}`);
  return v;
}

export function assertSatang(v: bigint | number, what = "satang"): bigint {
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new RangeError(`${what} must be an integer, got ${v}`);
    return BigInt(v);
  }
  return v;
}

/** BV (baht-denominated, int) x basis points -> satang, floored (spec section 4 mulBp). */
export function mulBp(bv: number | bigint, bp: number | bigint): bigint {
  const b = typeof bv === "bigint" ? bv : BigInt(assertBv(bv));
  return (b * BigInt(bp) * 100n) / 10_000n;
}

/** Floor division for bigint (BigInt "/" truncates toward zero). */
export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q;
}

export function minBig(a: bigint, b: bigint): bigint { return a < b ? a : b; }
export function maxBig(a: bigint, b: bigint): bigint { return a > b ? a : b; }

/** Convert satang to a JSON number, refusing anything outside the safe-integer range. */
export function satangToNumber(v: bigint): number {
  if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError(`satang out of safe range: ${v}`);
  return Number(v);
}
