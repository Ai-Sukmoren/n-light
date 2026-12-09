import { test } from "node:test";
import assert from "node:assert/strict";
import { memberProducts, publicProducts, type Product } from "../src/index.ts";

const p = (sku: string, extra: Partial<Product> = {}): Product => ({
  sku, name: `สินค้า ${sku}`, category: "herbal", size: "1 ชิ้น", description: "", priceSatang: 5000, images: [],
  public: true, cannabisFlower: false, sample: false, staffPick: false, staffNote: "",
  bv: 40, pvDeci: 40, memberCapPct: 10, boCapPct: 15, simulationOnly: false, ...extra,
});
const list = [
  p("A-1"),
  p("A-2", { bv: 15, pvDeci: 15 }),
  p("IN-STORE", { public: false }),
  p("FLOWER", { simulationOnly: true, cannabisFlower: true, bv: 550, pvDeci: 550 }),
  p("SIM", { simulationOnly: true, bv: 550, pvDeci: 550 }),
  p("SAMPLE", { sample: true }),
];
const opts = { includeSamples: false };

test("public products carry no BV/PV field at all (not even zero)", () => {
  const pub = publicProducts(list, opts);
  assert.deepEqual(pub.map((x) => x.sku), ["A-1", "A-2"]);
  for (const x of pub) {
    assert.ok(!("bv" in x) && !("pvDeci" in x), `${x.sku} must not have bv/pvDeci keys`);
  }
  const json = JSON.stringify(pub);
  assert.doesNotMatch(json, /"bv"|"pvDeci"|"pv"/);
});

test("member products keep BV/PV and apply the same visibility rules", () => {
  const mem = memberProducts(list, opts);
  assert.deepEqual(mem.map((x) => x.sku), ["A-1", "A-2"]);
  assert.deepEqual(mem.map((x) => [x.bv, x.pvDeci]), [[40, 40], [15, 15]]);
});

test("simulation flowers and in-store-only items stay off both web lists", () => {
  for (const sku of ["FLOWER", "SIM", "IN-STORE"]) {
    assert.ok(!publicProducts(list, opts).some((x) => x.sku === sku));
    assert.ok(!memberProducts(list, opts).some((x) => x.sku === sku));
  }
});

test("sample rows appear only when samples are allowed, in both lists", () => {
  assert.ok(publicProducts(list, { includeSamples: true }).some((x) => x.sku === "SAMPLE"));
  assert.ok(memberProducts(list, { includeSamples: true }).some((x) => x.sku === "SAMPLE"));
});

test("building public products does not mutate the source rows", () => {
  const src = [p("M-1")];
  publicProducts(src, opts);
  assert.equal(src[0].bv, 40);
  assert.equal(src[0].pvDeci, 40);
});

test("public category links come only from public products, so the flowers category is never linked", async () => {
  const { categoriesIn } = await import("../src/categories.ts");
  const withFlowers = [...list, p("F2", { category: "flowers", simulationOnly: true, cannabisFlower: true })];
  assert.deepEqual(categoriesIn(publicProducts(withFlowers, opts)).map((c) => c.slug), ["herbal"]);
  assert.ok(categoriesIn(withFlowers).some((c) => c.slug === "flowers"), "the full list still has it, for POS");
});
