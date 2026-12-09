import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appliedDiscountPct,
  discountedUnitSatang,
  normalizeTier,
  profitFloorOk,
} from "../src/discounts.ts";

test("applied discount is min of tier and SKU cap", () => {
  assert.equal(appliedDiscountPct("NONE", 10, 15), 0);
  assert.equal(appliedDiscountPct("MEMBER", 10, 15), 10);
  assert.equal(appliedDiscountPct("MEMBER", 0, 15), 0);
  assert.equal(appliedDiscountPct("MEMBER", 5, 15), 5);
  assert.equal(appliedDiscountPct("BO", 10, 15), 15);
  assert.equal(appliedDiscountPct("BO", 10, 10), 10);
  assert.equal(appliedDiscountPct("BO", 10, 0), 0);
});

test("unknown tier fails closed to NONE", () => {
  assert.equal(normalizeTier("BO"), "BO");
  assert.equal(normalizeTier("member"), "MEMBER");
  assert.equal(normalizeTier(""), "NONE");
  assert.equal(normalizeTier("VIP"), "NONE");
  assert.equal(normalizeTier(null), "NONE");
});

test("discounted unit price rounds UP to 0.01 baht", () => {
  assert.equal(discountedUnitSatang(3000, 10), 2700); // 30 → 27
  assert.equal(discountedUnitSatang(100, 10), 90);
  // 1 satang * 10% would be 0.9 → round up to 1
  assert.equal(discountedUnitSatang(1, 10), 1);
  // 33 satang * 10% = 29.7 → ceil 30
  assert.equal(discountedUnitSatang(33, 10), 30);
  assert.equal(discountedUnitSatang(6500, 0), 6500);
});

test("profit floor uses D10 formula when cost is known", () => {
  // Made-up example: list 30, d=10%, cost 14, BV 15
  // 0.86·30·0.9 − 14 − 0.19·15 − 0.10·30 = 3.37 ≥ 0.10·30 = 3 → pass
  assert.equal(profitFloorOk(30, 10, 14, 15), true);
  // Force a fail with absurd cost
  assert.equal(profitFloorOk(30, 15, 40, 15), false);
});
