import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computePeriod, attribute, DEFAULT_PARAMS, withParams, DEFAULT_RANKS, settleMember, recomputeDiff,
  newBoHoldStatus, writeOffNegativeCarry, isNewBo, type PeriodInput,
} from "../src/index.ts";
import { golden, own, cust } from "./helpers.ts";

const retail = (r: ReturnType<typeof computePeriod>, id: string) =>
  r.bos[id].lines.filter((l) => l.type === "RETAIL").reduce((s, l) => s + l.satang, 0n);

test("D19 retail (spec §2.1): the capped excess earns no Retail, pro-rata per bill of that customer, floored", () => {
  // g02 B: own 1000 + big 2500 + small 333 -> PCV_raw 3833, lim = floor(0.3 x 3833) = 1149, big capped by 1351
  const fx = golden("g02_customer_cap_floor").input;
  const withRetail: PeriodInput = { ...fx, sales: fx.sales.map((s) =>
    s.id === "c1" ? { ...s, retailSatang: 25_000n } : s.id === "c2" ? { ...s, retailSatang: 3_330n } : s) };
  const A = attribute(withRetail, DEFAULT_PARAMS);
  const b = A.ix.get("B")!;
  // big: kept = floor(25000 x 1149 / 2500) = 11490; small: untouched 3330
  assert.equal(A.capped[b], 1351);
  assert.equal(A.retail[b], 11_490n + 3_330n);
  assert.equal(A.retailD19Excluded[b], 25_000n - 11_490n);
  assert.equal(retail(computePeriod(withRetail), "B"), 14_820n);
});

test("D19 retail: capped retail whose 15-day window is open is removed from the carry too", () => {
  const fx = golden("g02_customer_cap_floor").input;
  const f: PeriodInput = { ...fx, sales: fx.sales.map((s) => s.id === "c1" ? { ...s, retailSatang: 25_000n, returnWindowOpenAtClose: true } : s) };
  const A = attribute(f, DEFAULT_PARAMS); const b = A.ix.get("B")!;
  assert.equal(A.retailCarry[b], 11_490n);
  assert.equal(A.retail[b], 0n);
});

test("D19 retail: several bills of the same capped customer each lose their share", () => {
  const fx: PeriodInput = { id: "d19m", nodes: [{ id: "A", sponsorId: null }], sales: [
    own("o", "A", 1000),
    cust("c1", "A", 1500, "big", { retailSatang: 10_000n }),
    cust("c2", "A", 1000, "big", { retailSatang: 10_000n }),
  ] };
  // PCV_raw 3500, lim 1050, customer 2500 -> counted 1050
  const A = attribute(fx, DEFAULT_PARAMS);
  assert.equal(A.cust[0], 1050);
  assert.equal(A.retail[0], (10_000n * 1050n) / 2500n * 2n);   // 4200 + 4200
  assert.equal(A.retailD19Excluded[0], 20_000n - 8_400n);
});

test("g09 D19 retail (spec v2.1.1): retail kept = floor(retail x lim / customer BV), now and carry buckets", () => {
  const g = golden("g09_d19_retail_over_cap");
  const r = computePeriod(g.input);
  const A = attribute(g.input, DEFAULT_PARAMS); const b = A.ix.get("B")!;
  const lim = Math.floor(g.expected.bos.B.stats.pcv_raw * 30 / 100);
  assert.equal(lim, 1149);
  // big: now 22500 -> floor(22500 x 1149 / 2500) = 10341 ; carry 1000 -> floor(1000 x 1149 / 2500) = 459
  // small: 333 < lim -> 5000 kept
  const lines = Object.fromEntries(r.bos.B.lines.map((l) => [l.type, l.satang]));
  assert.equal(lines.RETAIL, 10_341n + 5_000n);
  assert.equal(r.bos.B.stats.retailCarryNextCycleSatang, 459n);
  assert.equal(A.retailD19Excluded[b], (22_500n - 10_341n) + (1_000n - 459n));
  assert.equal(lines.PVB, 19_165n);
  assert.equal(r.bos.B.paidSatang, 34_506n);
  assert.equal(r.bos.A.paidSatang, 8_000n);
});

test("D19 retail: pro rata is applied per (BO, customer) bucket, not per bill (floor once per bucket)", () => {
  // one customer, two "now" bills retail 3 + 3 satang; bv 1 + 1 = 2, PCV_raw = own 1 + 2 -> lim = floor(0.9) = 0?
  // use g02 shape: PCV_raw 3833, lim 1149, big = 2500 -> counted 1149
  const fx: PeriodInput = { id: "bucket", nodes: [{ id: "A", sponsorId: null }, { id: "B", sponsorId: "A" }], sales: [
    own("s1", "B", 1000), own("s2", "A", 2000), cust("c2", "B", 333, "small"),
    cust("b1", "B", 1250, "big", { retailSatang: 3n }),
    cust("b2", "B", 1250, "big", { retailSatang: 3n }),
  ] };
  const A = attribute(fx, DEFAULT_PARAMS); const b = A.ix.get("B")!;
  // bucket 6 satang x 1149 / 2500 = 2.7576 -> 2 (per bill: 1 + 1)
  assert.equal(A.cust[b], 1149 + 333);
  assert.equal(A.retail[b], 2n);
});

test("recompute after returns: net CLAWBACK only; increases are company-retained, never paid to the member", () => {
  const g = golden("g04_forfeit_gate").input;
  const before = computePeriod(g);
  // C's customer bill is returned; A adds own sales
  const after = computePeriod({ ...g, sales: g.sales.filter((s) => s.id !== "c1").concat([own("a-extra", "A", 3000)]) });
  const d = recomputeDiff(before, after, 202612);
  for (const l of d.clawbacks.values()) { assert.equal(l.type, "CLAWBACK"); assert.ok(l.satang < 0n); assert.equal(l.payable, false); }
  for (const [id, inc] of d.companyRetained) {
    assert.ok(inc > 0n);
    assert.ok(!d.clawbacks.has(id));
    assert.ok(after.bos[id].paidSatang - before.bos[id].paidSatang === inc);
  }
  assert.deepEqual([...d.clawbacks.keys()].sort(), ["B", "C"]);
  assert.deepEqual([...d.companyRetained], [["A", 18000n]]);
  // explicit: a new BO appearing only "after" is an increase -> company, not a payable line
  const empty = computePeriod({ id: "e", nodes: [{ id: "A", sponsorId: null }], sales: [] });
  const some = computePeriod({ id: "e", nodes: [{ id: "A", sponsorId: null }], sales: [own("a", "A", 5000)] });
  const d2 = recomputeDiff(empty, some, 202612);
  assert.equal(d2.clawbacks.size, 0);
  assert.equal(d2.companyRetained.get("A"), some.bos.A.paidSatang);
});

test("D11 new BO: first cycle = month 1; held team income released on the 27th of the next cycle; PENDING_RELEASE in between", () => {
  assert.deepEqual([202612, 202701, 202702, 202703].map((k) => isNewBo(202612, k)), [true, true, true, false]);
  const item = { originPeriod: 202612, satang: 70_000n };
  const st = (y: number, m: number, d: number) => newBoHoldStatus(item, { y, m, d }).status;
  assert.equal(st(2026, 12, 27), "HELD");             // close-day pay date: still inside the 15-day window (ends 9 Jan)
  assert.equal(st(2027, 1, 8), "HELD");
  assert.equal(st(2027, 1, 9), "PENDING_RELEASE");    // window cleared
  assert.equal(st(2027, 1, 26), "PENDING_RELEASE");
  assert.equal(st(2027, 1, 27), "RELEASED");          // pay date of cycle 202701
  assert.deepEqual(newBoHoldStatus(item, { y: 2027, m: 1, d: 9 }).releaseOn, { y: 2027, m: 1, d: 27 });
});

test("settleMember exposes the new-BO team hold with its release date", () => {
  const s = settleMember({ lines: [{ type: "PVB", satang: 60_000n, payable: true }, { type: "DIFF", satang: 70_000n, payable: true }],
    carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: true, periodKey: 202612 });
  assert.deepEqual(s.teamHold, { originPeriod: 202612, satang: 70_000n, releaseOn: { y: 2027, m: 1, d: 27 }, status: "HELD" });
});

test("negative carry: after 3 cycles flag to core team and keep carrying; write-off needs 4-eyes and is an ADJUSTMENT", () => {
  let carry = -10_000n, neg = 0;
  for (let i = 0; i < 4; i++) {
    const s = settleMember({ lines: [], carryInSatang: carry, clawbackDueSatang: 0n, negativeCarryPeriods: neg, newBoTeamHold: false });
    carry = s.carryOutSatang; neg = s.negativeCarryPeriods;
    assert.equal(carry, -10_000n);                  // debt keeps carrying, never auto written off
    assert.equal(s.escalateToCoreTeam, i + 1 >= 3);
  }
  assert.throws(() => writeOffNegativeCarry(carry, { decidedBy: "petyr", approvedBy: "petyr", reason: "x" }));
  assert.throws(() => writeOffNegativeCarry(5n, { decidedBy: "petyr", approvedBy: "keita", reason: "x" }));
  const w = writeOffNegativeCarry(carry, { decidedBy: "petyr", approvedBy: "keita", reason: "uncollectable" });
  assert.deepEqual(w.adjustment, { type: "ADJUSTMENT", satang: 10_000n, payable: false, src: "write_off:uncollectable" });
  assert.equal(w.carryAfterSatang, 0n);
});

test("dBp rank-table load: multiple of 100 bp, between 3% and 15%", () => {
  const fx: PeriodInput = { id: "p", nodes: [{ id: "A", sponsorId: null }], sales: [] };
  const bad = (dBp: number[]) => withParams({ ranks: { ...DEFAULT_RANKS, dBp } });
  assert.throws(() => computePeriod(fx, bad([350, ...DEFAULT_RANKS.dBp.slice(1)])), /multiple of 100 bp/);
  assert.throws(() => computePeriod(fx, bad([200, ...DEFAULT_RANKS.dBp.slice(1)])), /3%/);
  assert.throws(() => computePeriod(fx, bad([...DEFAULT_RANKS.dBp.slice(0, 12), 1600])), /15%/);
  assert.throws(() => computePeriod(fx, bad(DEFAULT_RANKS.dBp.slice(1))), /13 dBp/);
  assert.doesNotThrow(() => computePeriod(fx, bad([...DEFAULT_RANKS.dBp])));
});
