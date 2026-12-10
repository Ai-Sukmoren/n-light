import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computePeriod, attribute, totalCap, mulBp, DEFAULT_PARAMS, assertPeriod, requirePeriodWithinCaps, aurumWindowCycles, toGolden,
  type PeriodInput, type LedgerLine,
} from "../src/index.ts";
import { golden, own, cust } from "./helpers.ts";

const line = (r: ReturnType<typeof computePeriod>, id: string, type: string) => r.bos[id].lines.filter((l) => l.type === type);

test("money: mulBp floors to satang and stays bigint", () => {
  assert.equal(mulBp(333, 1450), 4828n);           // 333 x 14.5% = 48.285 THB = 4,828.5 satang -> 4,828
  assert.equal(mulBp(1, 50), 0n);                   // 0.5 satang -> floored, remainder stays with the company
  assert.equal(typeof mulBp(10, 300), "bigint");
  assert.throws(() => mulBp(1.5, 100), RangeError);
});

test("D19: lim = floor(30% x PCV_raw), single pass, excess -> Own BV (PCV_raw 999 -> lim 299)", () => {
  const fx: PeriodInput = { id: "d19", nodes: [{ id: "A", sponsorId: null }], sales: [own("o", "A", 699), cust("c", "A", 300, "k")] };
  const A = attribute(fx, DEFAULT_PARAMS);
  assert.equal(A.pcvRaw[0], 999);
  assert.equal(A.cust[0], 299);
  assert.equal(A.capped[0], 1);
  assert.equal(A.own[0], 700);
  assert.equal(A.pcv[0], 999);                      // PV unchanged, only RR changes
  assert.equal(A.arc[0], 1);                        // capped customer still counts for ARC
});

test("D19 golden g02: PCV_raw 3,833 -> lim 1,149", () => {
  const r = computePeriod(golden("g02_customer_cap_floor").input);
  assert.equal(r.bos.B.stats.pcvRaw, 3833);
  assert.equal(r.bos.B.stats.customerBv, 1149 + 333);
  assert.equal(r.bos.B.stats.cappedBv, 2500 - 1149);
});

test("D2/D17: walk-in tag+OTP -> customer BV + retail; tag no OTP -> own BV; untagged -> nobody; memberId null", () => {
  const fx: PeriodInput = {
    id: "walkin", nodes: [{ id: "A", sponsorId: null }, { id: "B", sponsorId: "A" }],
    members: { M1: "B", M2: "M3", M3: "A" },
    sales: [
      { id: "w1", bv: 400, paidSatang: 30_000n, buyerTier: "NONE", buyerId: null, posTagBoId: "B", otpVerified: true, retailSatang: 6000n },
      { id: "w2", bv: 500, paidSatang: 30_000n, buyerTier: "NONE", buyerId: null, posTagBoId: "B", otpVerified: false, retailSatang: 7500n },
      { id: "w3", bv: 700, paidSatang: 30_000n, buyerTier: "NONE", buyerId: null },
      { id: "m1", bv: 300, paidSatang: 30_000n, buyerTier: "MEMBER", buyerId: "M1" },
      { id: "m2", bv: 200, paidSatang: 30_000n, buyerTier: "MEMBER", buyerId: "M2" },
      { id: "o1", bv: 600, paidSatang: 30_000n, buyerTier: "NONE", buyerId: null, myShopBoId: "A", posTagBoId: "B", otpVerified: true, customerId: "k1" },
      { id: "x1", bv: 350, paidSatang: 30_000n, buyerTier: "NONE", buyerId: null, sponsorBoId: "B", check: "OWN_MATCH", retailSatang: 5000n },
    ],
  };
  const A = attribute(fx, DEFAULT_PARAMS);
  const b = A.ix.get("B")!, a = A.ix.get("A")!;
  assert.equal(A.unattributed, 700);                         // untagged walk-in: nobody, not in pool base
  assert.equal(A.retail[b], 6000n);                          // only the OTP walk-in earns Retail
  assert.equal(A.pcvRaw[a], 200);                            // MEMBER -> member -> nearest BO upline A (as customer BV)
  assert.equal(A.cust[a], 60);                               // ...then capped at floor(30% x 200)
  // B: customers w1 400, m1 300 (nearest BO upline), o1 600 (POS tag beats My Shop); own: w2 500 + x1 350
  assert.equal(A.pcvRaw[b], 400 + 300 + 600 + 500 + 350);
  assert.equal(A.arc[b], 3);                                 // no-OTP walk-in and failed check never count for ARC
  const r = computePeriod(fx);
  assert.equal(r.poolBaseBv, 2150 + 200);                  // attributed PCV only [D12]
  assert.equal(r.unattributedBv, 700);
});

test("D2: NONE without any link goes to nobody; unknown BO tag is rejected", () => {
  const base: PeriodInput = { id: "x", nodes: [{ id: "A", sponsorId: null }], sales: [{ id: "n", bv: 900, paidSatang: 0n, buyerTier: "NONE", buyerId: null }] };
  assert.equal(computePeriod(base).unattributedBv, 900);
  assert.throws(() => computePeriod({ ...base, sales: [{ id: "n", bv: 1, paidSatang: 0n, buyerTier: "NONE", buyerId: null, posTagBoId: "Z", otpVerified: true }] }));
});

test("+F: active but failing RR/ARC -> team D is FORFEIT (payable=false), upline only gets the gap above", () => {
  const r = computePeriod(golden("g04_forfeit_gate").input);
  const f = line(r, "B", "FORFEIT");
  assert.deepEqual(f, [{ type: "FORFEIT", satang: 5000n, payable: false }]);
  assert.equal(line(r, "B", "DIFF").length, 0);
  assert.equal(line(r, "A", "DIFF").length, 0);              // A has the same D% as B: nothing left above
  assert.equal(r.bos.B.paidSatang, 30000n);                  // FORFEIT never in the paid amount
});

test("breakaway: B R3 under qualified R3 A -> 14.5% path-max, A gets 0.5% override, no D on that volume", () => {
  const r = computePeriod(golden("g01_diff_breakaway").input);
  // B PVB 14.5% x 34,500 = 500,250 satang
  assert.equal(line(r, "B", "PVB")[0].satang, mulBp(34_500, 1450));
  // override base = B's PCV + all D volume B collected = 34,500 + 2,400,000
  assert.equal(line(r, "A", "OVERRIDE")[0].satang, mulBp(34_500 + 2_400_000, 50));
});

test("D3: QL counted for L must be teamOk (g07: Q3 is R2 but fails teamOk -> A has QL 2, not 3)", () => {
  const r = computePeriod(golden("g07_aurum_store_fy_late").input);
  assert.equal(r.bos.Q3.stats.rank, "R2");
  assert.equal(r.bos.Q3.stats.teamOk, false);
  assert.equal(r.bos.A.stats.ql, 2);
  assert.equal(r.bos.A.stats.aurum, true);
});

test("Aurum window: store FY (default) counts only cycles since 26 Dec; rolling12 is comparison only", () => {
  assert.equal(aurumWindowCycles("store_fy", 0), 1);
  assert.equal(aurumWindowCycles("store_fy", 11), 12);
  assert.equal(aurumWindowCycles("rolling12", 2), 12);
  assert.throws(() => aurumWindowCycles("store_fy", 12));
  assert.equal(computePeriod(golden("g05_aurum_store_fy_early").input).bos.A.stats.aurum, false);
  assert.equal(computePeriod(golden("g06_aurum_rolling12_same_input").input).bos.A.stats.aurum, true);
  const d = { ...golden("g07_aurum_store_fy_late").input }; delete d.aurumWindow;
  assert.equal(computePeriod(d).aurumWindow, "store_fy");
});

test("D12: an Aurum month needs R3 + teamOk now (history alone is not enough)", () => {
  const g = golden("g07_aurum_store_fy_late").input;
  // drop A's customers: A stays R3 by volume but fails RR -> not teamOk -> not Aurum, no L
  const fx: PeriodInput = { ...g, sales: g.sales.filter((s) => !s.id.startsWith("a-c")).concat([own("a-own2", "A", 30_000)]) };
  const r = computePeriod(fx);
  assert.equal(r.bos.A.stats.rank, "R3");
  assert.equal(r.bos.A.stats.teamOk, false);
  assert.equal(r.bos.A.stats.aurum, false);
  assert.equal(line(r, "A", "LEAD_STEWARD").length, 0);
});

test("total cap ฿2M: cut order team D -> PVB -> Override, L never cut, CAP_CUT = negative actual cut", () => {
  const M = 100_000_000n; // ฿1M
  const a = totalCap([50n * M / 100n], [180n * M / 100n], [10n * M / 100n], [30n * M / 100n], DEFAULT_PARAMS.totalCapSatang);
  assert.deepEqual(a.cuts[0], [{ src: "DIFF", satang: -70_000_000n }]);
  const b = totalCap([150_000_000n], [10_000_000n], [60_000_000n], [100_000_000n], DEFAULT_PARAMS.totalCapSatang);
  assert.deepEqual(b.cuts[0], [{ src: "DIFF", satang: -10_000_000n }, { src: "PVB", satang: -110_000_000n }]);
  assert.equal(b.td[0] + b.pvb[0] + b.ov[0] + 100_000_000n, 200_000_000n);
  const c = totalCap([0n], [0n], [70_000_000n], [150_000_000n], DEFAULT_PARAMS.totalCapSatang);
  assert.deepEqual(c.cuts[0], [{ src: "OVERRIDE", satang: -20_000_000n }]);   // L (1.5M) untouched
});

test("total cap end to end: CAP_CUT rows negative, not payable, paid never above ฿2M", () => {
  const fx: PeriodInput = { id: "cap", nodes: [{ id: "A", sponsorId: null }], sales: [own("a", "A", 4500)] };
  for (let k = 0; k < 10; k++) fx.sales.push(cust(`c${k}`, "A", 3000, `k${k}`));
  for (const j of [1, 2, 3]) { fx.nodes.push({ id: `L${j}`, sponsorId: "A" }); fx.sales.push(own(`l${j}`, `L${j}`, 600_000_000)); }
  const r = computePeriod(fx);
  assert.equal(r.bos.A.stats.rank, "R3");
  // A: PVB 15% x 34,500 = 517,500; team D 4% x 1.8B BV = 7.2e9 satang -> cut DIFF only
  assert.deepEqual(line(r, "A", "CAP_CUT"), [{ type: "CAP_CUT", satang: -(7_200_000_000n + 517_500n - 200_000_000n), payable: false, src: "DIFF" }]);
  assert.equal(r.bos.A.paidSatang, 200_000_000n);
  // leaf C2 (11%): PVB 6.6e9 satang -> DIFF is 0 so PVB is cut
  assert.deepEqual(line(r, "L1", "CAP_CUT"), [{ type: "CAP_CUT", satang: -6_400_000_000n, payable: false, src: "PVB" }]);
  for (const b of Object.values(r.bos)) assert.ok(b.paidSatang <= 200_000_000n);
  assert.equal(toGolden(r).bos.A.lines.at(-1).satang, -7_000_517_500);
});

test("retail on bills with the return window open at close carries (g08)", () => {
  const r = computePeriod(golden("g08_retail_carry_returns").input);
  assert.equal(r.bos.B.stats.retailCarryNextCycleSatang, 800n);
  assert.deepEqual(line(r, "B", "RETAIL"), [{ type: "RETAIL", satang: 9000n, payable: true }]);
});

test("result does not depend on node order (parents may be listed after children)", () => {
  for (const name of ["g01_diff_breakaway", "g04_forfeit_gate", "g07_aurum_store_fy_late"]) {
    const g = golden(name);
    const shuffled: PeriodInput = { ...g.input, nodes: [...g.input.nodes].reverse() };
    const a = toGolden(computePeriod(shuffled)), b = toGolden(computePeriod(g.input));
    for (const k of Object.keys(b.bos)) assert.deepEqual(a.bos[k], b.bos[k], `${name}/${k}`);
  }
});

test("pool assertions hold on every golden fixture; violations are reported (no silent scaling)", () => {
  for (const n of ["g01_diff_breakaway", "g02_customer_cap_floor", "g03_attribution_walkin", "g04_forfeit_gate",
    "g05_aurum_store_fy_early", "g06_aurum_rolling12_same_input", "g07_aurum_store_fy_late", "g08_retail_carry_returns"]) {
    assert.deepEqual(assertPeriod(computePeriod(golden(n).input)), [], n);
  }
  const r = computePeriod(golden("g01_diff_breakaway").input);
  const bad = { ...r, poolBaseBv: 1000 };
  assert.ok(assertPeriod(bad).some((v) => v.startsWith("D+O")));
  const forged: LedgerLine = { type: "FORFEIT", satang: 1n, payable: true };
  assert.ok(assertPeriod({ ...r, bos: { X: { ...r.bos.A, lines: [forged] } } }).some((v) => v.includes("FORFEIT")));
});

test("rejects float BV and float satang", () => {
  assert.throws(() => computePeriod({ id: "f", nodes: [{ id: "A", sponsorId: null }], sales: [own("o", "A", 10.5)] }), RangeError);
  assert.throws(() => computePeriod({ id: "c", nodes: [{ id: "A", sponsorId: "B" }, { id: "B", sponsorId: "A" }], sales: [] }));
});

test("period close gate allows the valid result and blocks a D+O cap breach", () => {
  const result = computePeriod(golden("g01_diff_breakaway").input);
  assert.doesNotThrow(() => requirePeriodWithinCaps(result));
  assert.throws(
    () => requirePeriodWithinCaps(result, { ...DEFAULT_PARAMS, dPlusOMaxBp: 0 }),
    /Cannot close commission period: D\+O/,
  );
});
