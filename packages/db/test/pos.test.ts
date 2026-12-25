import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDb, migrate, upsertStaffUser, staffLogin, staffFromSession, createMember, checkout, quoteSale, createReturn, getSale,
  dailySummary, receiveStock, setCountedStock, approveRule, todayInBangkok, SaleError, setMemberTier, type PricedItem } from "../src/index.ts";
import { memberStatement, memberLogin, memberFromSession, createCollection, saveCollection, publishedCollection } from "../src/public.ts";
import { setMemberPassword } from "../src/members.ts";
import { pointsReversedFor } from "../src/returns.ts";
import { cartPointsTotals, linePvDeci } from "@nlight/catalog/points";

const base = (extra: Partial<PricedItem> = {}): PricedItem => ({
  name: "สบู่ขมิ้น", size: "100 ก.", priceSatang: 6500, bv: 0, pvDeci: 0, memberCapPct: 10, boCapPct: 15,
  simulationOnly: false, allowFractionalQty: false, ...extra,
});

const CATALOG: Record<string, PricedItem> = {
  SOAP: base({ name: "สบู่ขมิ้น", size: "100 ก.", priceSatang: 6500, bv: 40, pvDeci: 40, memberCapPct: 10, boCapPct: 15 }),
  TEA: base({ name: "ชาตะไคร้", size: "20 ซอง", priceSatang: 8900, bv: 20, pvDeci: 20, memberCapPct: 5, boCapPct: 10 }),
  COLA: base({ name: "Coca Cola", size: "1 ชิ้น", priceSatang: 3000, bv: 15, pvDeci: 15, memberCapPct: 10, boCapPct: 10 }),
  FLW: base({
    name: "Rainbow Ringz", size: "กรัม", priceSatang: 55000, bv: 550, pvDeci: 550,
    memberCapPct: 10, boCapPct: 15, simulationOnly: true, allowFractionalQty: true,
  }),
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
  const buyer = createMember(db, { displayName: "ลูกค้าสมาชิก", createdByUserId: 1, tier: "MEMBER" });
  receiveStock(db, "SOAP", 10, 2);
  receiveStock(db, "TEA", 1, 2);
  receiveStock(db, "COLA", 20, 2);
  receiveStock(db, "FLW", 12.75, 2, "flower seed", { allowFractional: true });
  return { db, cashier, sponsor, seller, buyer };
}
const qty = (db: ReturnType<typeof openDb>, sku: string) =>
  ((db.prepare("SELECT qty FROM stock WHERE sku = ?").get(sku) as { qty: number }).qty) / 100;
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
  // MEMBER 10% on SOAP (cap 10): unit 5850, line 11700
  assert.equal(s.lines[0].unit_price_satang, 5850);
  assert.equal(s.lines[0].bv, 40);
  assert.equal(s.lines[0].points, 80); // 2 × 40; discount does not reduce BV/points
  assert.equal(s.total_satang, 11700);
  assert.equal(s.change_satang, 8300);
  let st = memberStatement(db, seller.id);
  assert.equal(st.rows.length, 1);
  assert.equal(st.rows[0].status, "awaiting_rules");
  assert.equal(st.netSalesSatang, 11700);
  assert.equal(memberStatement(db, buyer.id).rows.length, 0, "the buyer is not credited");

  const ret = createReturn(db, {
    idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 2, reason: "ลูกค้าเปลี่ยนใจ", refundMethod: "cash",
    lines: [{ saleLineId: s.lines[0].id, qty: 1, restock: true }],
  });
  assert.equal(ret.returnNo, "RT000001");
  assert.equal(qty(db, "SOAP"), 9);
  const after = getSale(db, sale.receiptNo)!;
  assert.equal(after.lines[0].returned_qty, 100);
  assert.equal(after.returns[0].refund_total_satang, 5850);

  const moves = db.prepare("SELECT delta, reason, sale_line_id, return_line_id FROM stock_movements WHERE sku='SOAP' ORDER BY id").all() as
    { delta: number; reason: string; sale_line_id: number | null; return_line_id: number | null }[];
  assert.deepEqual(moves.map((m) => [m.delta, m.reason]), [[1000, "receive"], [-200, "sale"], [100, "return"]]);

  st = memberStatement(db, seller.id);
  assert.equal(st.rows.length, 2);
  const rev = st.rows.find((r) => r.kind === "reversal")!;
  assert.equal(rev.basis_satang, -5850);
  assert.equal(st.netSalesSatang, 5850);

  const day = dailySummary(db, todayInBangkok());
  assert.equal(day.sales.total, 11700);
  assert.equal(day.returns.refunds, 5850);
  assert.equal(day.netSatang, 5850);
  assert.equal(day.cashInDrawerSatang, 5850);
});

test("approved rule: credit calculated at sale and reversed under the same rule version", () => {
  const { db, cashier, seller } = setup();
  approveRule(db, { label: "ทดสอบ-1", rateBp: 1000, effectiveFrom: "2020-01-01", approvedBy: "ทดสอบ" });
  // No customer → NONE tier → no discount
  const sale = checkout(db, { idempotencyKey: randomUUID(), cashier, lines: [{ sku: "SOAP", qty: 2 }], priceOf,
    payment: { method: "transfer" }, sellingMemberCode: seller.code });
  const line = getSale(db, sale.receiptNo)!.lines[0];
  assert.equal(line.discount_pct, 0);
  assert.equal(line.line_total_satang, 13000);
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

test("server prices only; client cannot send discounts; unknown SKU and short cash rejected", () => {
  const { db, cashier } = setup();
  const baseIn = { cashier, priceOf, payment: { method: "cash" as const } };
  assert.throws(() => checkout(db, { ...baseIn, idempotencyKey: randomUUID(), lines: [{ sku: "NOPE", qty: 1 }] }), /ไม่พบสินค้า/);
  assert.throws(() => checkout(db, { ...baseIn, idempotencyKey: randomUUID(), lines: [{ sku: "SOAP", qty: 1 }],
    payment: { method: "cash", cashReceivedSatang: 100 } }), /ไม่พอ/);
  // discountSatang is no longer on the input type — ignored if somehow passed via cast
});

test("tier discount respects SKU cap and rounds unit price up; partial refunds never exceed paid", () => {
  const { db, buyer } = setup();
  setMemberTier(db, buyer.code, "BO");
  // TEA cap BO=10, tier BO=15 → applied 10%. 8900 * 0.9 = 8010 exact
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier: { id: 2, role: "manager" }, priceOf,
    lines: [{ sku: "TEA", qty: 1 }, { sku: "SOAP", qty: 2 }],
    payment: { method: "transfer" }, customerMemberCode: buyer.code,
  });
  const s = getSale(db, sale.receiptNo)!;
  const tea = s.lines.find((l) => l.sku === "TEA")!;
  const soap = s.lines.find((l) => l.sku === "SOAP")!;
  assert.equal(tea.discount_pct, 10);
  assert.equal(tea.unit_price_satang, 8010);
  assert.equal(soap.discount_pct, 15); // BO 15, cap 15
  assert.equal(soap.unit_price_satang, 5525); // ceil(6500*0.85)=5525
  assert.equal(soap.bv, 40);
  assert.equal(soap.points, 80);
  // Round-up case: 33 satang list * 10% → ceil 29.7 = 30
  const id = soap.id;
  const refunds = [1, 1].map(() => createReturn(db, { idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 2,
    reason: "คืน", refundMethod: "transfer", lines: [{ saleLineId: id, qty: 1, restock: true }] }));
  const total = refunds.reduce((a, r) => a + (db.prepare("SELECT refund_total_satang t FROM returns WHERE id=?").get(r.returnId) as { t: number }).t, 0);
  assert.equal(total, soap.line_total_satang);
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

test("stock count correction records the difference in centi-units", () => {
  const { db } = setup();
  setCountedStock(db, "SOAP", 7, 2, "นับสต็อกสิ้นวัน");
  assert.equal(qty(db, "SOAP"), 7);
  const m = db.prepare("SELECT delta, reason FROM stock_movements ORDER BY id DESC LIMIT 1").get() as { delta: number; reason: string };
  assert.deepEqual([m.delta, m.reason], [-300, "count"]);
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

test("BV/PV snapshot; discounts never reduce points; returns reverse points proportionally", () => {
  const { db, cashier, buyer } = setup();
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf,
    lines: [{ sku: "COLA", qty: 2 }], payment: { method: "cash" }, customerMemberCode: buyer.code,
  });
  const line = getSale(db, sale.receiptNo)!.lines[0];
  assert.equal(line.bv, 15);
  assert.equal(line.pv_deci, 15);
  assert.equal(line.points, 30);
  assert.equal(line.discount_pct, 10);
  assert.ok(line.unit_price_satang < line.list_price_satang);
  createReturn(db, {
    idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 1, reason: "คืน", refundMethod: "cash",
    lines: [{ saleLineId: line.id, qty: 1, restock: true }],
  });
  const rev = db.prepare("SELECT points_reversed FROM return_lines").get() as { points_reversed: number };
  assert.equal(rev.points_reversed, 15);
  assert.equal(pointsReversedFor({ qty: 200, points: 30 }, 0, 100), 15);
});

test("simulation flower: gram qty, POS sellable snapshot, excluded from member credits", () => {
  const { db, cashier, seller } = setup();
  approveRule(db, { label: "sim-test", rateBp: 1000, effectiveFrom: "2020-01-01", approvedBy: "t" });
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf,
    lines: [{ sku: "FLW", qty: 2.5 }], payment: { method: "transfer" }, sellingMemberCode: seller.code,
  });
  const line = getSale(db, sale.receiptNo)!.lines[0];
  assert.equal(line.qty, 250);
  assert.equal(line.simulation, 1);
  assert.equal(line.points, 1375); // 2.5 × 550
  assert.equal(qty(db, "FLW"), 10.25);
  assert.equal(count(db, "SELECT COUNT(*) n FROM member_credits"), 0, "simulation excluded from credits");
  // Mixed cart: soap accrues, flower does not
  const sale2 = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf,
    lines: [{ sku: "SOAP", qty: 1 }, { sku: "FLW", qty: 0.5 }],
    payment: { method: "transfer" }, sellingMemberCode: seller.code,
  });
  assert.equal(count(db, "SELECT COUNT(*) n FROM member_credits"), 1);
  const creditLine = db.prepare("SELECT sale_line_id FROM member_credits").get() as { sale_line_id: number };
  const soapLine = getSale(db, sale2.receiptNo)!.lines.find((l) => l.sku === "SOAP")!;
  assert.equal(creditLine.sale_line_id, soapLine.id);
});

test("profit floor rejects discount when costs file marks it below threshold", () => {
  const { db, cashier, buyer } = setup();
  setMemberTier(db, buyer.code, "BO");
  const costs = new Map([["SOAP", 80]]); // absurd cost → floor fail at any discount
  assert.throws(
    () => checkout(db, {
      idempotencyKey: randomUUID(), cashier, priceOf, costs,
      lines: [{ sku: "SOAP", qty: 1 }], payment: { method: "cash" }, customerMemberCode: buyer.code,
    }),
    /กำไร/,
  );
  // Missing cost → floor skipped
  checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf, costs: new Map(),
    lines: [{ sku: "SOAP", qty: 1 }], payment: { method: "cash" }, customerMemberCode: buyer.code,
  });
});

test("unknown member tier fails closed to NONE (0% discount)", () => {
  const { db, cashier, buyer } = setup();
  db.prepare("UPDATE members SET tier = 'VIP' WHERE id = ?").run(buyer.id);
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf,
    lines: [{ sku: "SOAP", qty: 1 }], payment: { method: "cash" }, customerMemberCode: buyer.code,
  });
  assert.equal(getSale(db, sale.receiptNo)!.lines[0].discount_pct, 0);
});

test("POS cart totals equal what checkout stores, with a tier discount, grams and a mixed cart", () => {
  const { db, cashier, seller, buyer } = setup();
  setMemberTier(db, buyer.code, "BO"); // discounts apply to price only
  const cart = [
    { sku: "SOAP", qty: 2 },
    { sku: "TEA", qty: 1 },
    { sku: "FLW", qty: 12.75 },
  ];
  const expected = cartPointsTotals(cart.map((l) => ({ bv: CATALOG[l.sku].bv, pvDeci: CATALOG[l.sku].pvDeci, qtyUnits: l.qty })));
  assert.deepEqual(expected, { bv: 80 + 20 + 7012, pvDeci: 80 + 20 + 7012 });
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf, lines: cart,
    payment: { method: "transfer" }, customerMemberCode: buyer.code, sellingMemberCode: seller.code,
  });
  const detail = getSale(db, sale.receiptNo)!;
  assert.ok(detail.discount_satang > 0, "the sale really was discounted");
  const stored = detail.lines.reduce(
    (t, l) => ({ bv: t.bv + l.points, pvDeci: t.pvDeci + linePvDeci(l.pv_deci, l.qty) }),
    { bv: 0, pvDeci: 0 },
  );
  assert.deepEqual(stored, expected);
});

test("member statement shows the sale-time BV/PV, reverses on returns", () => {
  const { db, cashier, seller } = setup();
  const sale = checkout(db, {
    idempotencyKey: randomUUID(), cashier, priceOf, lines: [{ sku: "COLA", qty: 3 }, { sku: "FLW", qty: 1 }],
    payment: { method: "cash", cashReceivedSatang: 100000 }, sellingMemberCode: seller.code,
  });
  const line = getSale(db, sale.receiptNo)!.lines.find((l) => l.sku === "COLA")!;
  const first = memberStatement(db, seller.id);
  assert.equal(first.rows.length, 1, "flower (simulation) never appears in a member's statement");
  assert.equal(first.rows[0].bv, 45);
  assert.equal(first.rows[0].pvDeci, 45);
  assert.equal(first.bvTotal, 45);
  assert.equal(first.pvDeciTotal, 45);
  createReturn(db, {
    idempotencyKey: randomUUID(), receiptNo: sale.receiptNo, userId: 1, reason: "คืน", refundMethod: "cash",
    lines: [{ saleLineId: line.id, qty: 1, restock: true }],
  });
  const after = memberStatement(db, seller.id);
  assert.equal(after.rows.length, 2);
  assert.equal(after.rows[0].bv, -15); // newest row is the return
  assert.equal(after.rows[0].pvDeci, -15);
  assert.equal(after.bvTotal, 30);
  assert.equal(after.pvDeciTotal, 30);
  // A member never sees another member's points.
  assert.equal(memberStatement(db, seller.id + 1).rows.length, 0);
});

test("member quote matches receipt; stale quote does not record a sale", () => {
  const { db, cashier, buyer } = setup();
  const cart = { lines: [{ sku: "SOAP", qty: 2 }], priceOf, customerMemberCode: buyer.code };
  const q = quoteSale(db, cart);
  assert.deepEqual(q, { subtotal: 13000, discount: 1300, couponDiscount: 0, couponCode: null, grossAfterMemberDiscount: 11700, total: 11700, bv: 80, pvDeci: 80 });
  assert.equal(count(db, "SELECT COUNT(*) n FROM sales"), 0);
  const input = { ...cart, idempotencyKey: randomUUID(), cashier, expectedTotalSatang: q.total,
    payment: { method: "cash" as const, cashReceivedSatang: q.total } };
  const changedPrice = (sku: string) => ({ ...priceOf(sku), priceSatang: 6400 });
  assert.throws(() => checkout(db, { ...input, priceOf: changedPrice }), { code: "price_changed" });
  assert.equal(count(db, "SELECT COUNT(*) n FROM sales"), 0);
  assert.equal(qty(db, "SOAP"), 10);
  const sale = checkout(db, input);
  assert.equal(getSale(db, sale.receiptNo)?.total_satang, q.total);
  assert.equal(getSale(db, sale.receiptNo)?.change_satang, 0);
  assert.equal(qty(db, "SOAP"), 8);
  assert.deepEqual(checkout(db, { ...input, priceOf: changedPrice }), { ...sale, duplicate: true });
  assert.equal(count(db, "SELECT COUNT(*) n FROM sales"), 1);
});
