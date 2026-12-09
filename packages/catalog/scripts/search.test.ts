import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, parseFilters, filtersToQuery, publicProducts, type Product } from "../src/index.ts";

const p = (sku: string, name: string, category: Product["category"], baht: number, extra: Partial<Product> = {}): Product => ({
  sku, name, category, size: "1 ชิ้น", description: "", priceSatang: baht * 100, images: [],
  public: true, cannabisFlower: false, sample: false, staffPick: false, staffNote: "",
  bv: 0, pvDeci: 0, memberCapPct: 0, boCapPct: 0, simulationOnly: false, ...extra,
});

const items = [
  p("H-1", "ชาตะไคร้ใบเตย", "herbal", 89),
  p("H-2", "ยาหม่องสมุนไพร", "herbal", 59),
  p("S-1", "สบู่ขมิ้น", "skincare", 65),
  p("S-2", "โลชั่นว่านหางจระเข้", "skincare", 189),
  p("E-1", "ทิชชูม้วน", "essentials", 95),
];
const skus = (f: string) => applyFilters(items, parseFilters(new URLSearchParams(f))).map((x) => x.sku);

test("Thai name search ignores spaces", () => assert.deepEqual(skus("q=ชา ตะไคร้"), ["H-1"]));
test("SKU search is case-insensitive", () => assert.deepEqual(skus("q=s-2"), ["S-2"]));
test("category name search", () => assert.deepEqual(skus("q=ดูแลผิว&sort=price-asc"), ["S-1", "S-2"]));
test("price range is inclusive and sortable", () => assert.deepEqual(skus("min=60&max=100&sort=price-desc"), ["E-1", "H-1", "S-1"]));
test("swapped min/max is corrected", () => assert.deepEqual(skus("min=100&max=60&sort=price-asc"), ["S-1", "H-1", "E-1"]));
test("category filter", () => assert.deepEqual(skus("cat=herbal&sort=price-asc"), ["H-2", "H-1"]));
test("no match returns empty", () => assert.deepEqual(skus("q=ไม่มีสินค้านี้"), []));
test("bad params fall back to defaults", () => {
  assert.deepEqual(parseFilters(new URLSearchParams("cat=xx&min=-5&max=abc&sort=evil")),
    { q: "", cat: "", min: null, max: null, sort: "recommended" });
});
test("filters round-trip through the URL", () => {
  const f = parseFilters(new URLSearchParams("q=สบู่&cat=skincare&min=50&max=200&sort=price-asc"));
  assert.deepEqual(parseFilters(new URLSearchParams(filtersToQuery(f))), f);
});
test("cannabis flowers and unapproved rows never go public", () => {
  const rows = [p("A", "a", "herbal", 1, { cannabisFlower: true }), p("B", "b", "herbal", 1, { public: false }),
    p("C", "c", "herbal", 1, { sample: true }), p("D", "d", "herbal", 1)];
  assert.deepEqual(publicProducts(rows, { includeSamples: false }).map((x) => x.sku), ["D"]);
  assert.deepEqual(publicProducts(rows, { includeSamples: true }).map((x) => x.sku), ["C", "D"]);
});
