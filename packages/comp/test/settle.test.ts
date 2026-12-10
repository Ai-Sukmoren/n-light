import { test } from "node:test";
import assert from "node:assert/strict";
import {
  periodOf, periodByKey, periodsBetween, fyCycleIndex, returnWindowOpenAtClose, holdUntil, nextPeriodKey,
  settleMember, isNewBo, returnPolicy, clawbackFromRecompute, directClawback, releaseRetailCarry, psBandStatus,
  computePeriod, DEFAULT_PARAMS, type LedgerLine,
} from "../src/index.ts";
import { golden } from "./helpers.ts";

const bkk = (s: string) => new Date(s + "+07:00");
const L = (type: LedgerLine["type"], satang: bigint, payable = true): LedgerLine => ({ type, satang, payable });

test("period locks_26_25 (default): 26 Nov - 25 Dec = 202612, closes 25th, pay by 27th", () => {
  assert.equal(DEFAULT_PARAMS.periodRule, "locks_26_25");
  assert.equal(periodOf(bkk("2026-11-26T00:00:00")).key, 202612);
  assert.equal(periodOf(bkk("2026-11-25T23:59:59")).key, 202611);
  assert.equal(periodOf(bkk("2026-12-25T23:59:59")).key, 202612);
  assert.equal(periodOf(bkk("2026-12-26T00:00:00")).key, 202701);       // year rollover
  const p = periodByKey(202612);
  assert.equal(p.startUtc.toISOString(), "2026-11-25T17:00:00.000Z");
  assert.equal(p.endUtc.toISOString(), "2026-12-25T17:00:00.000Z");
  assert.deepEqual(p.closeOn, { y: 2026, m: 12, d: 25 });
  assert.deepEqual(p.payBy, { y: 2026, m: 12, d: 27 });
  assert.equal(nextPeriodKey(202612), 202701);
  assert.equal(periodsBetween(202611, 202702), 3);
});

test("period 'calendar' stays available as a non-default rule", () => {
  const p = periodByKey(202602, "calendar");
  assert.deepEqual(p.closeOn, { y: 2026, m: 2, d: 28 });
  assert.equal(periodOf(bkk("2026-02-26T10:00:00"), "calendar").key, 202602);
});

test("store FY index: cycle 26 Dec - 25 Jan = 0 ... cycle closing 25 Dec = 11", () => {
  assert.equal(fyCycleIndex(202701), 0);
  assert.equal(fyCycleIndex(202612), 11);
  assert.equal(fyCycleIndex(periodOf(bkk("2026-12-26T09:00:00")).key), 0);
});

test("D18 retail carry: bills dated the 11th-25th have their 15-day window open at close", () => {
  const p = periodByKey(202612);
  assert.equal(returnWindowOpenAtClose(bkk("2026-12-10T23:00:00"), p), false);
  assert.equal(returnWindowOpenAtClose(bkk("2026-12-11T00:30:00"), p), true);
  assert.equal(returnWindowOpenAtClose(bkk("2026-12-25T20:00:00"), p), true);
  assert.equal(returnWindowOpenAtClose(bkk("2026-11-26T08:00:00"), p), false);
  assert.deepEqual(holdUntil(p), { y: 2027, m: 1, d: 9 });
});

test("retail carry release: cleared bills pay as RETAIL next cycle; returned or held bills reverse", () => {
  const r = computePeriod(golden("g08_retail_carry_returns").input);
  const carried = r.bos.B.stats.retailCarryNextCycleSatang;
  const ok = releaseRetailCarry([{ boId: "B", saleId: "r2", satang: carried, returned: false, holdUnreleased: false }]);
  assert.deepEqual(ok.lines.get("B"), { type: "RETAIL", satang: 800n, payable: true, src: "retail_carry" });
  const back = releaseRetailCarry([{ boId: "B", saleId: "r2", satang: carried, returned: true, holdUnreleased: false },
    { boId: "B", saleId: "r3", satang: 50n, returned: false, holdUnreleased: true }]);
  assert.equal(back.lines.size, 0);
  assert.equal(back.reversed.length, 2);
});

test("D11 minimum payout ฿500: smaller balances carry forward, then pay once reached", () => {
  const s1 = settleMember({ lines: [L("PVB", 30_000n)], carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: false });
  assert.equal(s1.netSatang, 0n); assert.equal(s1.carryOutSatang, 30_000n);
  const s2 = settleMember({ lines: [L("PVB", 20_000n)], carryInSatang: s1.carryOutSatang, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: false });
  assert.equal(s2.netSatang, 50_000n); assert.equal(s2.carryOutSatang, 0n);
});

test("FORFEIT and CAP_CUT never reach gross", () => {
  const s = settleMember({ lines: [L("PVB", 60_000n), L("FORFEIT", 9_999n, false), L("CAP_CUT", -5n, false)],
    carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: false });
  assert.equal(s.grossSatang, 60_000n);
  assert.throws(() => settleMember({ lines: [L("PVB", -1n)], carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: false }));
});

test("D18 clawback: debt carries, payout never negative, escalates to core team after 3 periods", () => {
  let carry = 0n, neg = 0;
  const due = [100_000n, 0n, 0n];
  const out = due.map((d) => {
    const s = settleMember({ lines: [L("PVB", 10_000n)], carryInSatang: carry, clawbackDueSatang: d, negativeCarryPeriods: neg, newBoTeamHold: false });
    carry = s.carryOutSatang; neg = s.negativeCarryPeriods;
    return s;
  });
  assert.deepEqual(out.map((s) => s.netSatang), [0n, 0n, 0n]);
  assert.deepEqual(out.map((s) => s.carryOutSatang), [-90_000n, -80_000n, -70_000n]);
  assert.deepEqual(out.map((s) => s.escalateToCoreTeam), [false, false, true]);
  // debt repaid -> counter resets, net >= 0
  const ok = settleMember({ lines: [L("PVB", 200_000n)], carryInSatang: carry, clawbackDueSatang: 0n, negativeCarryPeriods: neg, newBoTeamHold: false });
  assert.equal(ok.netSatang, 130_000n); assert.equal(ok.negativeCarryPeriods, 0);
});

test("D11 new BO: team income (DIFF/OVERRIDE/LEAD_*) held for the first 3 periods; Retail and PVB pay", () => {
  assert.deepEqual([202610, 202611, 202612, 202701].map((k) => isNewBo(202610, k)), [true, true, true, false]);
  const s = settleMember({ lines: [L("RETAIL", 20_000n), L("PVB", 40_000n), L("DIFF", 70_000n), L("LEAD_GEN", 5n)],
    carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: true });
  assert.equal(s.heldSatang, 70_005n); assert.equal(s.holdReason, "NEW_BO_TEAM_HOLD");
  assert.equal(s.netSatang, 60_000n); assert.equal(s.status, "HELD");
  const later = settleMember({ lines: [], carryInSatang: 0n, clawbackDueSatang: 0n, negativeCarryPeriods: 0, newBoTeamHold: false, heldReleasedSatang: s.heldSatang });
  assert.equal(later.netSatang, 70_005n);
});

test("returns after close: recompute up to 3 periods back, older -> direct CLAWBACK; no retroactive top-ups", () => {
  assert.equal(returnPolicy(202612, 202703), "recompute");
  assert.equal(returnPolicy(202612, 202704), "direct_clawback");
  const g = golden("g04_forfeit_gate").input;
  const before = computePeriod(g);
  const after = computePeriod({ ...g, sales: g.sales.filter((s) => s.id !== "s3") });     // A's own bill returned
  const cb = clawbackFromRecompute(before, after, 202612);
  for (const [id, l] of cb) {
    assert.equal(l.type, "CLAWBACK"); assert.equal(l.payable, false);
    assert.equal(l.satang, after.bos[id].paidSatang - before.bos[id].paidSatang);
    assert.ok(l.satang < 0n);
  }
  assert.ok(cb.has("A"));
  const d = directClawback([{ memberId: "A", satang: 500n }, { memberId: "A", satang: 250n }], "return:R1");
  assert.equal(d.get("A")!.satang, -750n);
});

test("D16 (ข): band enforced only from 50,000 active BO; both views always reported", () => {
  const lo = psBandStatus({ activeBo: 20_000, psBp: 9000, psBpExCompany: 8000 });
  assert.equal(lo.enforced, false); assert.equal(lo.blockClose, false); assert.equal(lo.inBandAll, false); assert.equal(lo.inBandExCompany, true);
  const hi = psBandStatus({ activeBo: 50_000, psBp: 9000, psBpExCompany: 8000 });
  assert.equal(hi.enforced, true); assert.equal(hi.blockClose, true);
});

const withholdingInput = {
  lines: [L("PVB", 60_000n)], carryInSatang: 0n, clawbackDueSatang: 0n,
  negativeCarryPeriods: 0, newBoTeamHold: false,
};

test("settlement rejects negative withholding before payout or carry", () => {
  assert.throws(() => settleMember({ ...withholdingInput, whtSatang: -1n }), /whtSatang/);
  assert.throws(() => settleMember({ ...withholdingInput, lines: [], whtSatang: -1n }), /whtSatang/);
});

test("settlement rejects withholding above the payable balance", () => {
  assert.throws(() => settleMember({ ...withholdingInput, whtSatang: 60_001n }), /whtSatang/);
  assert.throws(() => settleMember({ ...withholdingInput, clawbackDueSatang: 20_000n, whtSatang: 1n }), /whtSatang/);
});

test("settlement accepts valid withholding including the exact payable balance", () => {
  assert.equal(settleMember({ ...withholdingInput, whtSatang: 10_000n }).netSatang, 50_000n);
  const fullyWithheld = settleMember({ ...withholdingInput, whtSatang: 60_000n });
  assert.equal(fullyWithheld.netSatang, 0n);
  assert.equal(fullyWithheld.carryOutSatang, 0n);
});
