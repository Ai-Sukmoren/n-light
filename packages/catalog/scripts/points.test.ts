import { test } from "node:test";
import assert from "node:assert/strict";
import { cartLinePoints, cartPointsTotals, formatBv, formatPv, linePoints, linePvDeci, reversedShare } from "../src/points.ts";

// Made-up numbers only.
const SOAP = { bv: 40, pvDeci: 40 }; // PV 4.0 per piece
const TEA = { bv: 15, pvDeci: 15 }; // PV 1.5 per piece
const FLOWER = { bv: 550, pvDeci: 550 }; // per gram, simulation stock

test("line points = unit points × quantity, truncated", () => {
  assert.equal(linePoints(40, 200), 80);
  assert.equal(linePvDeci(15, 300), 45);
  assert.equal(linePoints(550, 1275), 7012); // 12.75 g × 550 = 7012.5 → 7012
  assert.equal(linePvDeci(550, 1275), 7012);
});

test("POS cart totals: pieces and grams, summed line by line", () => {
  const cart = [
    { ...SOAP, qtyUnits: 2 },
    { ...TEA, qtyUnits: 3 },
    { ...FLOWER, qtyUnits: 12.75 },
  ];
  assert.deepEqual(cartLinePoints(cart[2]), { bv: 7012, pvDeci: 7012 });
  assert.deepEqual(cartPointsTotals(cart), { bv: 80 + 45 + 7012, pvDeci: 80 + 45 + 7012 });
  assert.deepEqual(cartPointsTotals([]), { bv: 0, pvDeci: 0 });
});

test("gram quantities typed as floats in the cart still match centi-unit maths", () => {
  // 0.1 + 0.2 style float noise: 0.29 g must be exactly 29 centi-units.
  assert.deepEqual(cartLinePoints({ ...FLOWER, qtyUnits: 0.29 }), { bv: 159, pvDeci: 159 }); // 550 × 0.29 = 159.5
  assert.deepEqual(cartLinePoints({ ...FLOWER, qtyUnits: 0.01 }), { bv: 5, pvDeci: 5 });
});

test("the cart function takes no price or discount, so discounts cannot change points", () => {
  assert.equal(cartLinePoints.length, 1);
  const a = cartPointsTotals([{ ...SOAP, qtyUnits: 1 }]);
  assert.deepEqual(a, { bv: 40, pvDeci: 40 });
});

test("returns reverse points proportionally and never more than earned", () => {
  // line of 3 pieces worth 45 points; return 1, then 1, then 1
  const parts = [0, 100, 200].map((already) => reversedShare(45, 300, already, 100));
  assert.deepEqual(parts, [15, 15, 15]);
  // odd split: 10 points over 3 pieces → 3,3,4 (cumulative floor), total exactly 10
  const odd = [0, 100, 200].map((already) => reversedShare(10, 300, already, 100));
  assert.equal(odd.reduce((a, b) => a + b, 0), 10);
});

test("display formats: PV one decimal, BV whole", () => {
  assert.equal(formatPv(15), "1.5");
  assert.equal(formatPv(550), "55.0");
  assert.equal(formatPv(7012), "701.2");
  assert.equal(formatBv(1234), "1,234");
  assert.equal(formatBv(0), "0");
});
