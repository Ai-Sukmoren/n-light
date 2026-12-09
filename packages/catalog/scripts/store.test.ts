import { test } from "node:test";
import assert from "node:assert/strict";
import { PENDING, hasValue, orPending, store, validTaxId } from "../src/store.ts";

test("missing store details show the Thai placeholder, never a guess", () => {
  assert.equal(PENDING, "(รอข้อมูล)");
  assert.equal(orPending(null), PENDING);
  assert.equal(orPending(undefined), PENDING);
  assert.equal(orPending("   "), PENDING);
  assert.equal(orPending("  02-000-0000 "), "02-000-0000");
  assert.equal(hasValue(""), false);
  assert.equal(hasValue("x"), true);
});

test("tax ID is printed only when it is 13 digits", () => {
  assert.equal(validTaxId(null), null);
  assert.equal(validTaxId("123"), null);
  assert.equal(validTaxId("0000000000000"), "0000000000000");
  assert.equal(validTaxId("0 0000-00000-00 0"), "0000000000000");
});

test("the shipped config invents no real contact details", () => {
  assert.equal(store.address, null);
  assert.equal(store.phone, null);
  assert.equal(store.line, null);
  assert.equal(store.legalName, null);
  assert.equal(store.taxId, null);
});
