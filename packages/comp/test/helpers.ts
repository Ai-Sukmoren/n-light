import { readFileSync } from "node:fs";
import path from "node:path";
import { fromFixture, type PeriodInput, type SaleInput } from "../src/index.ts";

export function golden(name: string): { input: PeriodInput; expected: any; raw: any } {
  const raw = JSON.parse(readFileSync(path.join(import.meta.dirname, "golden", name + ".json"), "utf8"));
  return { input: fromFixture(raw.input), expected: raw.expected, raw };
}

export const S300 = 30_000n;
export function own(id: string, bo: string, bv: number): SaleInput {
  return { id, bv, paidSatang: S300, buyerTier: "BO", buyerId: bo };
}
export function cust(id: string, bo: string, bv: number, customerId: string | null = null, extra: Partial<SaleInput> = {}): SaleInput {
  return { id, bv, paidSatang: S300, buyerTier: "NONE", buyerId: null, sponsorBoId: bo, customerId, ...extra };
}
