import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDb, migrate, upsertStaffUser, staffLogin, staffFromSession, createMember, checkout, createReturn, getSale,
  dailySummary, receiveStock, setCountedStock, approveRule, todayInBangkok, SaleError, type PricedItem } from "../src/index.ts";
import { memberStatement, memberLogin, memberFromSession, createCollection, saveCollection, publishedCollection } from "../src/public.ts";
import { setMemberPassword } from "../src/members.ts";

const CATALOG: Record<string, PricedItem> = {
  SOAP: { name: "สบู่ขมิ้น", size: "100 ก.", priceSatang: 6500 },
  TEA: { name: "ชาตะไคร้", size: "20 ซอง", priceSatang: 8900 },
};
const priceOf = (sku: string) => CATALOG[sku];

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "แคชเชียร์", role: "cashier", password: "password-1" });
  upsertStaffUser(db, { username: "manager1", displayName: "ผู้จัดการ", role: "manager", password: "password-2" });
  const cashier = { id: 1, role: "cashier" as const };
  const sponsor = createMember(db, { displayName: "ผู้แนะนำ", createdByUserId: 1 });
  const seller = createMember(db, { displayName: "สมาชิกผู้ขาย", sponsorCode: sponsor.code, createdByUserId: 1 });
  const buyer = createMember(db, { displayName: "ลูกค้าสมาชิก", createdByUserId: 1 });
  receiveStock(db, "SOAP", 10, 2);
  receiveStock(db, "TEA", 1, 2);
  return { db, cashier, sponsor, seller, buyer };
}
const qty = (db: ReturnType<typeof openDb>, sku: string) => (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(sku) as { qty: number }).qty;
const count = (db: ReturnType<typeof openDb>, sql: string) => (db.prepare(sql).get() as { n: number }).n;

test("signup alone creates no credit; sponsor is recorded separately from the seller", () => {
  const { db, seller, sponsor } = setup();
  assert.equal(count(db, "SELECT COUNT(*) n FROM member_credits"), 0);
  const row = db.prepare("SELECT sponsor_member_id FROM members WHERE id = ?").get(seller.id) as { sponsor_member_id: number };
  assert.equal(row.sponsor_member_id, sponsor.id);
});

test("acceptance: sell 2, return 1 — refund, stock, net sales and member adjustment all match the receipt", () => {
  const { db, cashier, seller, buyer } = setup();
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, lines: [{ sku: "SOAP", qty: 2 }], priceOf,
    payment: { method: "cash", cashReceivedSatang: 20000 }, customerMemberCode: buyer.code, sellingMemberCode: seller.code,
  });
  assert.equal(sale.receiptNo, "NL000001");
  assert.equal(qty(db, "SOAP"), 8);
  const s = getSale(db, sale.receiptNo)!;
  assert.equal(s.total_satang, 13000);
  assert.equal(s.change_satang, 7000);
  assert.equal(s.lines[0].unit_price_satang, 6500);
  // Without approved rules: attributed, amount not calculated.
  let st = memberStatement(db, seller.id);
  assert.equal(st.rows.length, 1);
  assert.equal(st.rows[0].status, "awaiting_rules");
  assert.equal(st.rows[0].amount_satang, null);
  assert.equal(st.netSalesSatang, 13000);
  assert.equal(memberStatement(db, buyer.id).rows.length, 0, "the buyer is not credited");

  const ret = createReturn(db, {
    idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 2, reason: "ลูกค้าเปลี่ยนใจ", refundMethod: "cash",
    lines: [{ saleLineId: s.lines[0].id, qty: 1, restock: true }],
  });
  assert.equal(ret.returnNo, "RT000001");
  assert.equal(qty(db, "SOAP"), 9);
  const after = getSale(db, sale.receiptNo)!;
  assert.equal(after.lines[0].returned_qty, 1);
  assert.equal(after.returns[0].refund_total_satang, 6500);
  assert.equal(after.returns[0].handled_by, "ผู้จัดการ");

  const moves = db.prepare("SELECT delta, reason, sale_line_id, return_line_id FROM stock_movements WHERE sku='SOAP' ORDER BY id").all() as
    { delta: number; reason: string; sale_line_id: number | null; return_line_id: number | null }[];
  assert.deepEqual(moves.map((m) => [m.delta, m.reason]), [[10, "receive"], [-2, "sale"], [1, "return"]]);
  assert.equal(moves[1].sale_line_id, s.lines[0].id);

  st = memberStatement(db, seller.id);
  assert.equal(st.rows.length, 2);
  const rev = st.rows.find((r) => r.kind === "reversal")!;
  assert.equal(rev.basis_satang, -6500);
  assert.equal(rev.receipt_no, sale.receiptNo);
  assert.equal(rev.return_no, ret.returnNo);
  assert.equal(st.netSalesSatang, 6500);

  const day = dailySummary(db, todayInBangkok());
  assert.equal(day.sales.total, 13000);
  assert.equal(day.returns.refunds, 6500);
  assert.equal(day.netSatang, 6500);
  assert.equal(day.cashInDrawerSatang, 6500);
});

test("approved rule: credit calculated at sale and reversed under the same rule version", () => {
  const { db, cashier, seller } = setup();
  approveRule(db, { label: "ทดสอบ-1", rateBp: 1000, effectiveFrom: "2020-01-01", approvedBy: "ทดสอบ" });
  const sale = checkout(db, { idempotencyKey: randomUUID(), cashier, lines: [{ sku: "SOAP", qty: 2 }], priceOf,
    payment: { method: "transfer" }, sellingMemberCode: seller.code });
  const line = getSale(db, sale.receiptNo)!.lines[0];
  createReturn(db, { idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 1, reason: "ชำรุด", refundMethod: "transfer",
    lines: [{ saleLineId: line.id, qty: 1, restock: false }] });
  const st = memberStatement(db, seller.id);
  assert.deepEqual(st.rows.map((r) => [r.kind, r.amount_satang, r.rule_label]).sort(),
    [["accrual", 1300, "ทดสอบ-1"], ["reversal", -650, "ทดสอบ-1"]]);
  assert.equal(st.creditSatang, 650);
  assert.equal(qty(db, "SOAP"), 8, "not restocked when unfit");
});

test("duplicate checkout submission returns the first sale and deducts stock once", () => {
  const { db, cashier } = setup();
  const key = randomUUID();
  const input = { idempotencyKey: key, cashier, lines: [{ sku: "SOAP", qty: 3 }], priceOf, payment: { method: "cash" as const } };
  const a = checkout(db, input);
  const b = checkout(db, input);
  assert.equal(b.duplicate, true);
  assert.equal(b.receiptNo, a.receiptNo);
  assert.equal(count(db, "SELECT COUNT(*) n FROM sales"), 1);
  assert.equal(qty(db, "SOAP"), 7);
});

test("two tills on separate connections cannot both sell the last unit", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nlight-"));
  const file = path.join(dir, "race.db");
  const a = openDb(file);
  migrate(a);
  upsertStaffUser(a, { username: "c", displayName: "c", role: "cashier", password: "password-1" });
  receiveStock(a, "TEA", 1, 1);
  const b = openDb(file);
  const sell = (conn: typeof a) => {
    try {
      return checkout(conn, { idempotencyKey: randomUUID(), cashier: { id: 1, role: "cashier" }, lines: [{ sku: "TEA", qty: 1 }], priceOf,
        payment: { method: "cash" } }).receiptNo;
    } catch (e) {
      return (e as SaleError).code;
    }
  };
  const results = [sell(a), sell(b)];
  assert.deepEqual(results.sort(), ["NL000001", "out_of_stock"]);
  assert.equal(qty(a, "TEA"), 0);
  a.close();
  b.close();
});

test("a failed checkout leaves no partial sale, lines or stock change", () => {
  const { db, cashier } = setup();
  assert.throws(() => checkout(db, { idempotencyKey: randomUUID(), cashier,
    lines: [{ sku: "SOAP", qty: 1 }, { sku: "TEA", qty: 5 }], priceOf, payment: { method: "cash" } }), /ไม่พอ/);
  assert.equal(count(db, "SELECT COUNT(*) n FROM sales"), 0);
  assert.equal(count(db, "SELECT COUNT(*) n FROM sale_lines"), 0);
  assert.equal(qty(db, "SOAP"), 10);
  assert.equal(qty(db, "TEA"), 1);
});

test("server prices only; cashiers cannot discount; unknown SKU and short cash rejected", () => {
  const { db, cashier } = setup();
  const base = { cashier, priceOf, payment: { method: "cash" as const } };
  assert.throws(() => checkout(db, { ...base, idempotencyKey: randomUUID(), lines: [{ sku: "NOPE", qty: 1 }] }), /ไม่พบสินค้า/);
  assert.throws(() => checkout(db, { ...base, idempotencyKey: randomUUID(), lines: [{ sku: "SOAP", qty: 1 }], discountSatang: 100 }), /ผู้จัดการ/);
  assert.throws(() => checkout(db, { ...base, idempotencyKey: randomUUID(), lines: [{ sku: "SOAP", qty: 1 }],
    payment: { method: "cash", cashReceivedSatang: 100 } }), /ไม่พอ/);
});

test("manager discount is allocated to lines and partial refunds never exceed what was paid", () => {
  const { db } = setup();
  const sale = checkout(db, { idempotencyKey: randomUUID(), cashier: { id: 2, role: "manager" }, priceOf,
    lines: [{ sku: "SOAP", qty: 3 }], discountSatang: 1000, payment: { method: "transfer" } });
  const s = getSale(db, sale.receiptNo)!;
  assert.equal(s.total_satang, 18500);
  const id = s.lines[0].id;
  const refunds = [1, 1, 1].map(() => createReturn(db, { idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 2,
    reason: "คืน", refundMethod: "transfer", lines: [{ saleLineId: id, qty: 1, restock: true }] }));
  const total = refunds.reduce((a, r) => a + (db.prepare("SELECT refund_total_satang t FROM returns WHERE id=?").get(r.returnId) as { t: number }).t, 0);
  assert.equal(total, 18500);
  assert.throws(() => createReturn(db, { idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 2, reason: "x",
    refundMethod: "cash", lines: [{ saleLineId: id, qty: 1, restock: true }] }), /ไม่เกิน 0/);
});

test("duplicate return submission is recorded once", () => {
  const { db, cashier } = setup();
  const sale = checkout(db, { idempotencyKey: randomUUID(), cashier, lines: [{ sku: "SOAP", qty: 2 }], priceOf, payment: { method: "cash" } });
  const line = getSale(db, sale.receiptNo)!.lines[0];
  const input = { idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 1, reason: "x", refundMethod: "cash" as const,
    lines: [{ saleLineId: line.id, qty: 1, restock: true }] };
  createReturn(db, input);
  assert.equal(createReturn(db, input).duplicate, true);
  assert.equal(count(db, "SELECT COUNT(*) n FROM returns"), 1);
  assert.equal(qty(db, "SOAP"), 9);
});

test("stock count correction records the difference", () => {
  const { db } = setup();
  setCountedStock(db, "SOAP", 7, 2, "นับสต็อกสิ้นวัน");
  assert.equal(qty(db, "SOAP"), 7);
  const m = db.prepare("SELECT delta, reason FROM stock_movements ORDER BY id DESC LIMIT 1").get() as { delta: number; reason: string };
  assert.deepEqual([m.delta, m.reason], [-3, "count"]);
});

test("staff and member sign-in, lockout after repeated failures", () => {
  const { db, seller } = setup();
  assert.equal(staffLogin(db, "cashier1", "wrong-pass").ok, false);
  const ok = staffLogin(db, "CASHIER1", "password-1");
  assert.ok(ok.ok && staffFromSession(db, ok.token)?.role === "cashier");
  for (let i = 0; i < 5; i++) staffLogin(db, "manager1", "bad-password");
  const locked = staffLogin(db, "manager1", "password-2");
  assert.deepEqual(locked, { ok: false, reason: "locked" });

  setMemberPassword(db, seller.code, "member-pass");
  const m = memberLogin(db, seller.code.toLowerCase(), "member-pass");
  assert.ok(m.ok && memberFromSession(db, m.token)?.id === seller.id);
  assert.equal(memberFromSession(db, "forged-token"), null);
});

test("collections share only allowed public SKUs and only owner can edit", () => {
  const { db, seller, buyer } = setup();
  const id = createCollection(db, seller.id, "ของใช้ที่ฉันใช้จริง");
  saveCollection(db, seller.id, id, { title: "ของใช้ที่ฉันใช้จริง", intro: "", skus: ["SOAP", "SECRET", "SOAP"], status: "published" }, new Set(["SOAP", "TEA"]));
  const slug = (db.prepare("SELECT slug FROM collections WHERE id=?").get(id) as { slug: string }).slug;
  const pub = publishedCollection(db, slug)!;
  assert.deepEqual(pub.skus, ["SOAP"]);
  assert.equal(pub.member_code, seller.code);
  assert.throws(() => saveCollection(db, buyer.id, id, { title: "x", intro: "", skus: [], status: "draft" }, new Set()), /ไม่พบ/);
  assert.equal(count(db, "SELECT COUNT(*) n FROM member_credits"), 0, "sharing creates no credit");
});
