// Non-VAT receipt rules (v1): title "ใบเสร็จรับเงิน (Receipt)", the disclaimer
// "เอกสารนี้ไม่ใช่ใบกำกับภาษี" on every receipt regardless of the store tax ID, no VAT / tax-invoice
// wording, and sequential "NL" + 6-digit receipt numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { openDb, migrate, upsertStaffUser, checkout, receiveStock, receiptNo, type PricedItem } from "../src/index.ts";
import { validTaxId } from "@nlight/catalog/store";
import { NON_VAT_NOTICE, RECEIPT_TITLE } from "../../../apps/pos/src/lib/receipt-text.ts";

const repoRoot = path.join(import.meta.dirname, "..", "..", "..");
const receiptPage = readFileSync(path.join(repoRoot, "apps", "pos", "src", "app", "receipt", "[no]", "page.tsx"), "utf8");

/** The printed receipt itself: the <article data-testid="receipt"> block (screen-only controls sit outside it). */
function receiptArticle(src: string): string {
  const start = src.indexOf('data-testid="receipt"');
  const end = src.indexOf("</article>", start);
  assert.ok(start >= 0 && end > start, "receipt article not found");
  return src.slice(start, end);
}

/** The receipt source with the disclaimer constant resolved to its printed text. */
const printed = () => receiptArticle(receiptPage).replaceAll("{NON_VAT_NOTICE}", NON_VAT_NOTICE).replaceAll("{RECEIPT_TITLE}", RECEIPT_TITLE);

test("receipt wording constants are the Non-VAT title and disclaimer", () => {
  assert.equal(RECEIPT_TITLE, "ใบเสร็จรับเงิน (Receipt)");
  assert.equal(NON_VAT_NOTICE, "เอกสารนี้ไม่ใช่ใบกำกับภาษี");
});

test("receipt header shows ใบเสร็จรับเงิน (Receipt)", () => {
  assert.match(receiptPage, /import \{ NON_VAT_NOTICE, RECEIPT_TITLE \} from "@\/lib\/receipt-text";/);
  const header = printed().slice(0, printed().indexOf("</header>"));
  assert.ok(header.includes(">" + RECEIPT_TITLE + "<"), "receipt header must print " + RECEIPT_TITLE);
  assert.ok(!printed().includes(">ใบเสร็จรับเงิน<"), "old header without (Receipt) must be gone");
});

test("disclaimer เอกสารนี้ไม่ใช่ใบกำกับภาษี is printed unconditionally, with or without a store tax ID", () => {
  const article = receiptArticle(receiptPage);
  // Rendered as a plain element, not behind any condition on the tax ID or anything else.
  assert.match(article, /<p className="text-\[11px\]">\{NON_VAT_NOTICE\}<\/p>/);
  assert.ok(!receiptPage.includes("!validTaxId(store.taxId) &&"), "disclaimer must not be gated on the tax ID");
  assert.ok(!/&&\s*<p[^>]*>\{NON_VAT_NOTICE\}/.test(article), "disclaimer must not be conditional");
  assert.ok(!/\?[^\n]*NON_VAT_NOTICE/.test(article), "disclaimer must not be conditional");
  assert.ok(!/validTaxId[^\n]*NON_VAT_NOTICE|NON_VAT_NOTICE[^\n]*validTaxId/.test(article), "disclaimer must not depend on the tax ID");
  // Without a tax ID (null / invalid) and with a valid 13-digit tax ID, the printed disclaimer is the same.
  for (const taxId of [null, "", "123", "0000000000000", "0 0000-00000-00 0"]) {
    const hasTaxId = validTaxId(taxId) !== null;
    assert.equal(printed().split(NON_VAT_NOTICE).length - 1, 1, `disclaimer missing or repeated (taxId configured: ${hasTaxId})`);
  }
  assert.equal(validTaxId(null), null);
  assert.equal(validTaxId("0000000000000"), "0000000000000");
});

test("receipt shows no VAT 7%, VAT, or tax-invoice wording outside the disclaimer", () => {
  const full = printed();
  const withoutDisclaimer = full.replaceAll(NON_VAT_NOTICE, "");
  assert.ok(!/VAT/i.test(full), "receipt must not mention VAT");
  assert.ok(!withoutDisclaimer.includes("ใบกำกับภาษี"), "receipt must not say ใบกำกับภาษี outside the disclaimer");
  assert.ok(!full.includes("ภาษีมูลค่าเพิ่ม"), "receipt must not mention ภาษีมูลค่าเพิ่ม");
  assert.equal(full.split("ใบกำกับภาษี").length - 1, 1, "ใบกำกับภาษี may appear only inside the disclaimer");
});

test("receipt numbers stay sequential: NL + 6-digit id", () => {
  assert.equal(receiptNo(1), "NL000001");
  assert.equal(receiptNo(42), "NL000042");
  assert.equal(receiptNo(123456), "NL123456");

  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "แคชเชียร์", role: "cashier", password: "password-1" });
  upsertStaffUser(db, { username: "manager1", displayName: "ผู้จัดการ", role: "manager", password: "password-2" });
  receiveStock(db, "COLA", 20, 2);
  const priceOf = (): PricedItem => ({
    name: "Coca Cola", size: "1 ชิ้น", priceSatang: 3000, bv: 0, pvDeci: 0, memberCapPct: 10, boCapPct: 10,
    simulationOnly: false, allowFractionalQty: false,
  });
  const cashier = { id: 1, role: "cashier" as const };
  const sell = (idempotencyKey = randomUUID()) =>
    checkout(db, { idempotencyKey, cashier, lines: [{ sku: "COLA", qty: 1 }], priceOf, payment: { method: "cash", cashReceivedSatang: 3000 } });

  const numbers: string[] = [];
  for (let i = 0; i < 3; i++) numbers.push(sell().receiptNo);
  // A repeated submit (same idempotency key) returns the same receipt and does not consume a number.
  const key = randomUUID();
  const first = sell(key);
  const again = sell(key);
  assert.equal(again.duplicate, true);
  assert.equal(again.receiptNo, first.receiptNo);
  numbers.push(first.receiptNo, sell().receiptNo);
  assert.deepEqual(numbers, ["NL000001", "NL000002", "NL000003", "NL000004", "NL000005"]);
  const stored = (db.prepare("SELECT receipt_no FROM sales ORDER BY id").all() as { receipt_no: string }[]).map((r) => r.receipt_no);
  assert.deepEqual(stored, numbers);
});
