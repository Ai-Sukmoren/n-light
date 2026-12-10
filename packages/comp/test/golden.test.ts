import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { computePeriod, fromFixture, toGolden } from "../src/index.ts";

const dir = path.join(import.meta.dirname, "golden");
const files = readdirSync(dir).filter((f) => /^g\d\d_.*\.json$/.test(f)).sort();

test("all 9 golden fixtures are present", () => {
  assert.equal(files.length, 9);
  assert.ok(files.includes("g09_d19_retail_over_cap.json"));
});

for (const f of files) {
  test(`golden ${f} matches to the satang`, () => {
    const g = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    assert.deepStrictEqual(toGolden(computePeriod(fromFixture(g.input))), g.expected);
  });
}
