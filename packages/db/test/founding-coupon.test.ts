import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  openDb, migrate, upsertStaffUser, createMember, checkout, quoteSale, getSale, receiveStock, setMemberTier,
  grantFoundingWave1Coupons, availableFoundingCoupons, listMemberCoupons, foundingCouponSummaryForCode,
  allocateProportional, scalePointsProportionally, type PricedItem,
} from "../src/index.ts";
import { memberStatement } from "../src/public.ts";

const item = (priceSatang: number, bv: number, pvDeci: number, extra: Partial<PricedItem> = {}): PricedItem => ({
  name: "สินค้าทดสอบ", size: "1 ชิ้น", priceSatang, bv, pvDeci, memberCapPct: 10, boCapPct: 15,
  simulationOnly: false, allowFractionalQty: false, ...extra,
});
// LIST1000: ฿1,000 list. MEMBER pays 10% less = ฿900.
// M1000: ฿1,111.11 list; MEMBER unit = ceil(111111 × 90 / 100) = ฿1,000.00 exactly.
const CATALOG: Record<string, PricedItem> = {
  LIST1000: item(100_000, 100, 100),
  M1000: item(111_111, 100, 100),
  P999: item(99_900, 90, 90),
  P99999: item(99_999, 90, 90),
  A: item(60_000, 7, 7),
  B: item(40_000, 3, 5),
};
const priceOf = (sku: string) => CATALOG[sku];

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "แคชเชียร์", role: "cashier", password: "password-1" });
  const cashier = { id: 1, role: "cashier" as const };
  const buyer = createMember(db, { displayName: "ผู้ซื้อ", createdByUserId: 1, tier: "NONE" });
  const member = createMember(db, { displayName: "สมาชิก", createdByUserId: 1, tier: "MEMBER" });
  const seller = createMember(db, { displayName: "ผู้ขาย", createdByUserId: 1 });
  for (const sku of Object.keys(CATALOG)) receiveStock(db, sku, 100, 1);
  return { db, cashier, buyer, member, seller };
}

const sale = (db: ReturnType<typeof openDb>, cashier: { id: number; role: "cashier" }, lines: { sku: string; qty: number }[], extra: Record<string, unknown> = {}) =>
  checkout(db, {
    idempotencyKey: randomUUID(), cashier, lines, priceOf, payment: { method: "cash" }, ...extra,
  } as Parameters<typeof checkout>[1]);

const codeOf = (e: unknown) => (e as { code?: string }).code;
const avail = (db: ReturnType<typeof openDb>, id: number) => availableFoundingCoupons(db, id).length;

test("granting Wave 1 gives exactly 4 coupons and is idempotent", () => {
  const { db, buyer } = setup();
  const first = grantFoundingWave1Coupons(db, buyer.code);
  assert.equal(first.granted, 4);
  assert.equal(first.coupons.length, 4);
  assert.deepEqual(first.coupons.map((c) => c.status), ["AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE"]);
  assert.equal(first.coupons[0].discount_amount, 25_000);
  assert.equal(first.coupons[0].min_spend, 100_000);
  assert.equal(first.coupons[0].campaign, "FOUNDING_WAVE_1");
  const again = grantFoundingWave1Coupons(db, buyer.code);
  assert.equal(again.granted, 0);
  assert.equal(listMemberCoupons(db, buyer.id).length, 4);
  assert.equal(foundingCouponSummaryForCode(db, buyer.code)?.available, 4);
  assert.throws(() => db.prepare(
    "INSERT INTO member_coupons (code, campaign, member_id, slot, discount_amount, min_spend, status, created_at) VALUES ('X5', 'FOUNDING_WAVE_1', ?, 5, 25000, 100000, 'AVAILABLE', 'now')",
  ).run(buyer.id), /CHECK/);
});

test("coupon needs at least ฿1,000 after member discount (฿999 and ฿999.99 are rejected)", () => {
  const { db, cashier, buyer, member } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  grantFoundingWave1Coupons(db, member.code);
  for (const sku of ["P999", "P99999"]) {
    assert.throws(() => sale(db, cashier, [{ sku, qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true }),
      (e: unknown) => codeOf(e) === "coupon_min_spend");
  }
  // MEMBER price of LIST1000 is ฿900, below the minimum even though list is ฿1,000.
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: member.code, foundingCoupon: true }),
    (e: unknown) => codeOf(e) === "coupon_min_spend");
  assert.equal(avail(db, buyer.id), 4);
  assert.equal(avail(db, member.id), 4);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM sales").get() as { n: number }).n, 0);
});

test("coupon is rejected with no buyer member, or when the member has no coupons left", () => {
  const { db, cashier, buyer } = setup();
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { foundingCoupon: true }),
    (e: unknown) => codeOf(e) === "coupon_no_member");
  // Member exists but was never granted coupons.
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true }),
    (e: unknown) => codeOf(e) === "coupon_none_left");
  // Quote applies the same rules.
  assert.throws(() => quoteSale(db, { lines: [{ sku: "LIST1000", qty: 1 }], priceOf, foundingCoupon: true }),
    (e: unknown) => codeOf(e) === "coupon_no_member");
});

test("more than one coupon per bill, and reusing a redeemed coupon, are rejected", () => {
  const { db, cashier, buyer, member } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  grantFoundingWave1Coupons(db, member.code);
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true, foundingCouponCount: 2 }),
    (e: unknown) => codeOf(e) === "coupon_limit");
  const s = sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true });
  const used = db.prepare("SELECT code FROM member_coupons WHERE sale_id = ?").get(s.saleId) as { code: string };
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCouponCode: used.code }),
    (e: unknown) => codeOf(e) === "coupon_used");
  // Another member cannot use someone else's coupon code.
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: member.code, foundingCouponCode: used.code }),
    (e: unknown) => codeOf(e) === "coupon_not_found");
  assert.equal(avail(db, buyer.id), 3);
});

test("฿1,000 bill with coupon pays ฿750; BV/PV scale by 0.75; coupon redeemed and linked to the sale", () => {
  const { db, cashier, buyer, seller } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  const q = quoteSale(db, { lines: [{ sku: "LIST1000", qty: 1 }], priceOf, customerMemberCode: buyer.code, foundingCoupon: true });
  assert.equal(q.total, 75_000);
  assert.equal(q.couponDiscount, 25_000);
  assert.equal(q.grossAfterMemberDiscount, 100_000);
  assert.equal(q.bv, 75);
  assert.equal(q.pvDeci, 75);
  assert.equal(avail(db, buyer.id), 4, "quote does not redeem");

  const s = sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], {
    customerMemberCode: buyer.code, sellingMemberCode: seller.code, foundingCoupon: true, expectedTotalSatang: 75_000,
  });
  const d = getSale(db, s.receiptNo)!;
  assert.equal(d.total_satang, 75_000);
  assert.equal(d.subtotal_satang, 100_000);
  assert.equal(d.discount_satang, 25_000);
  assert.equal(d.coupon_discount_satang, 25_000);
  assert.equal(d.lines[0].points, 75);
  const line = db.prepare("SELECT pv_earned_deci, coupon_discount_satang, line_total_satang FROM sale_lines WHERE sale_id = ?").get(s.saleId) as
    { pv_earned_deci: number; coupon_discount_satang: number; line_total_satang: number };
  assert.equal(line.pv_earned_deci, 75);
  assert.equal(line.coupon_discount_satang, 25_000);
  assert.equal(line.line_total_satang, 100_000, "line money stays before the coupon");
  const c = db.prepare("SELECT status, sale_id, redeemed_at, code FROM member_coupons WHERE sale_id = ?").get(s.saleId) as
    { status: string; sale_id: number; redeemed_at: string | null; code: string };
  assert.equal(c.status, "REDEEMED");
  assert.equal(c.sale_id, s.saleId);
  assert.ok(c.redeemed_at);
  assert.equal(d.coupon_code, c.code);
  assert.equal(avail(db, buyer.id), 3);
  const st = memberStatement(db, seller.id);
  assert.equal(st.bvTotal, 75);
  assert.equal(st.pvDeciTotal, 75);
});

test("coupon stacks with member pricing; minimum counts after member discount", () => {
  const { db, cashier, member } = setup();
  grantFoundingWave1Coupons(db, member.code);
  const s = sale(db, cashier, [{ sku: "M1000", qty: 1 }], { customerMemberCode: member.code, foundingCoupon: true });
  const d = getSale(db, s.receiptNo)!;
  assert.equal(d.subtotal_satang, 111_111);
  assert.equal(d.discount_satang, 11_111 + 25_000);
  assert.equal(d.coupon_discount_satang, 25_000);
  assert.equal(d.total_satang, 75_000);
  assert.equal(d.lines[0].discount_pct, 10);
});

test("multi-line bill: scaled BV/PV add up to the rounded bill total and coupon shares add up to ฿250", () => {
  const { db, cashier, buyer } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  const s = sale(db, cashier, [{ sku: "A", qty: 1 }, { sku: "B", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true });
  const rows = db.prepare("SELECT points, pv_earned_deci, coupon_discount_satang FROM sale_lines WHERE sale_id = ? ORDER BY line_no").all(s.saleId) as
    { points: number; pv_earned_deci: number; coupon_discount_satang: number }[];
  // gross 100000, net 75000. BV 7+3=10 → 7.5 → half-up 8. PV 7+5=12 → 9.
  assert.equal(rows.reduce((a, r) => a + r.points, 0), 8);
  assert.equal(rows.reduce((a, r) => a + r.pv_earned_deci, 0), 9);
  assert.equal(rows.reduce((a, r) => a + r.coupon_discount_satang, 0), 25_000);
  assert.deepEqual(rows.map((r) => r.coupon_discount_satang), [15_000, 10_000]);
  assert.equal(getSale(db, s.receiptNo)!.total_satang, 75_000);
});

test("retrying the same checkout key does not redeem a second coupon", () => {
  const { db, cashier, buyer } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  const input = { idempotencyKey: randomUUID(), cashier, lines: [{ sku: "LIST1000", qty: 1 }], priceOf,
    payment: { method: "cash" as const }, customerMemberCode: buyer.code, foundingCoupon: true };
  const a = checkout(db, input);
  const b = checkout(db, input);
  assert.equal(b.duplicate, true);
  assert.equal(b.saleId, a.saleId);
  assert.equal(avail(db, buyer.id), 3);
});

test("a failed sale does not consume the coupon", () => {
  const { db, cashier, buyer } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true, expectedTotalSatang: 100_000 }),
    (e: unknown) => codeOf(e) === "price_changed");
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true, payment: { method: "cash", cashReceivedSatang: 100 } }),
    (e: unknown) => codeOf(e) === "short_cash");
  assert.equal(avail(db, buyer.id), 4);
});

test("4 coupons work across 4 bills; the 5th bill cannot use one", () => {
  const { db, cashier, buyer } = setup();
  grantFoundingWave1Coupons(db, buyer.code);
  for (let i = 4; i > 0; i--) {
    const s = sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true });
    assert.equal(getSale(db, s.receiptNo)!.total_satang, 75_000);
    assert.equal(avail(db, buyer.id), i - 1);
  }
  assert.throws(() => sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code, foundingCoupon: true }),
    (e: unknown) => codeOf(e) === "coupon_none_left");
  // Without the coupon the same bill still sells at full price.
  const plain = sale(db, cashier, [{ sku: "LIST1000", qty: 1 }], { customerMemberCode: buyer.code });
  assert.equal(getSale(db, plain.receiptNo)!.total_satang, 100_000);
  assert.equal(getSale(db, plain.receiptNo)!.coupon_discount_satang, 0);
});

test("integer allocation helpers are deterministic and sum exactly", () => {
  assert.deepEqual(scalePointsProportionally([7, 3], 75_000, 100_000), [6, 2]);
  assert.deepEqual(scalePointsProportionally([100], 75_000, 100_000), [75]);
  assert.deepEqual(scalePointsProportionally([5, 5], 100_000, 100_000), [5, 5]);
  assert.deepEqual(allocateProportional([60_000, 40_000], 25_000), [15_000, 10_000]);
  assert.equal(allocateProportional([1, 1, 1], 25_000).reduce((a, b) => a + b, 0), 25_000);
  void setMemberTier;
});
