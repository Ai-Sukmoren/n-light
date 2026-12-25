import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approveRule,
  checkout,
  createMember,
  createReturn,
  dailySummary,
  DEFAULT_OPENING_FLOAT_SATANG,
  endShift,
  getSale,
  getShiftById,
  grantFoundingWave1Coupons,
  listMemberCoupons,
  memberAttribution,
  migrate,
  openDb,
  openShiftFor,
  receiveStock,
  SaleError,
  SHIFT_SUMMARY_CSV_HEADERS,
  shiftSummaryCsv,
  shiftSummaryRow,
  shiftTotals,
  startShift,
  todayInBangkok,
  upsertStaffUser,
  voidSale,
  type CheckoutInput,
} from "../src/index.ts";
import { memberStatement } from "../src/public.ts";

const err = (code: string) => (e: unknown) => e instanceof SaleError && e.code === code;

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "Cashier One", role: "cashier", password: "password-cashier-1" });
  upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  const cashier = db.prepare("SELECT id, role FROM users WHERE username = 'cashier1'").get() as { id: number; role: "cashier" };
  const manager = db.prepare("SELECT id, role FROM users WHERE username = 'manager1'").get() as { id: number; role: "manager" };
  const buyer = createMember(db, { displayName: "Buyer Member", createdByUserId: manager.id, tier: "MEMBER" });
  const seller = createMember(db, { displayName: "Seller BO", createdByUserId: manager.id, tier: "BO" });
  approveRule(db, { label: "v1-test", rateBp: 1000, effectiveFrom: "2026-01-01", approvedBy: "owner" });
  receiveStock(db, "SKU-A", 20, manager.id);
  receiveStock(db, "SKU-B", 20, manager.id);

  const catalog: Record<string, NonNullable<ReturnType<CheckoutInput["priceOf"]>>> = {
    "SKU-A": {
      name: "Product A",
      size: "100ml",
      priceSatang: 100_000, // ฿1,000
      bv: 100,
      pvDeci: 100, // 10.0 PV
      memberCapPct: 0,
      boCapPct: 0,
      simulationOnly: false,
      allowFractionalQty: false,
    },
    "SKU-B": {
      name: "Product B",
      size: "50ml",
      priceSatang: 50_000, // ฿500
      bv: 50,
      pvDeci: 50, // 5.0 PV
      memberCapPct: 0,
      boCapPct: 0,
      simulationOnly: false,
      allowFractionalQty: false,
    },
  };
  const priceOf = (sku: string) => catalog[sku];
  const stockOf = (sku: string) =>
    (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(sku) as { qty: number }).qty;

  return { db, cashier, manager, buyer, seller, priceOf, stockOf };
}

test("sale + return across Cash, QR (transfer), and Card restores stock and claws back BV/PV", () => {
  const { db, manager, seller, priceOf, stockOf } = setup();
  const shiftId = startShift(db, manager.id); // default float = ฿2,000
  assert.equal(DEFAULT_OPENING_FLOAT_SATANG, 200_000);
  assert.equal(getShiftById(db, shiftId)?.opening_satang, 200_000);

  const tenders: {
    salePayment: CheckoutInput["payment"];
    refundMethod: "cash" | "transfer" | "card";
  }[] = [
    { salePayment: { method: "cash", cashReceivedSatang: 100_000 }, refundMethod: "cash" },
    { salePayment: { method: "transfer" }, refundMethod: "transfer" },
    { salePayment: { method: "card", terminalConfirmed: true, terminalTotalSatang: 100_000 }, refundMethod: "card" },
  ];

  for (const t of tenders) {
    const beforeStock = stockOf("SKU-A");
    const s = checkout(db, {
      idempotencyKey: randomUUID(),
      cashier: manager,
      requireOpenShift: true,
      expectedTotalSatang: 100_000,
      lines: [{ sku: "SKU-A", qty: 1 }],
      costs: new Map(),
      priceOf,
      payment: t.salePayment,
      sellingMemberCode: seller.code,
    });
    assert.equal(stockOf("SKU-A"), beforeStock - 100);
    const stmtAfterSale = memberStatement(db, seller.id);
    assert.equal(stmtAfterSale.bvTotal, 100);
    assert.equal(stmtAfterSale.pvDeciTotal, 100);

    const detail = getSale(db, s.receiptNo)!;
    const ret = createReturn(db, {
      idempotencyKey: randomUUID(),
      receiptNo: s.receiptNo,
      userId: manager.id,
      requireOpenShift: true,
      reason: `Return ${t.refundMethod}`,
      refundMethod: t.refundMethod,
      lines: [{ saleLineId: detail.lines[0].id, qty: 1, restock: true }],
    });
    assert.equal(ret.duplicate, false);
    assert.equal(stockOf("SKU-A"), beforeStock);

    const stmtAfterReturn = memberStatement(db, seller.id);
    assert.equal(stmtAfterReturn.bvTotal, 0);
    assert.equal(stmtAfterReturn.pvDeciTotal, 0);
    assert.equal(stmtAfterReturn.netSalesSatang, 0);
    assert.equal(stmtAfterReturn.creditSatang, 0);
  }

  const totals = shiftTotals(db, openShiftFor(db, manager.id)!);
  assert.equal(totals.cashSales, 100_000);
  assert.equal(totals.transferSales, 100_000);
  assert.equal(totals.cardSales, 100_000);
  assert.equal(totals.cashRefunds, 100_000);
  assert.equal(totals.transferRefunds, 100_000);
  assert.equal(totals.cardRefunds, 100_000);
  assert.equal(totals.totalRefunds, 300_000);
  assert.equal(totals.netSales, 0);
  assert.equal(totals.expected, 200_000); // cash +1000 -1000 = opening 2000
  db.close();
});

test("return on a Founding coupon bill refunds net paid after coupon (never over-refunds) and reverses scaled BV/PV", () => {
  const { db, manager, buyer, seller, priceOf, stockOf } = setup();
  grantFoundingWave1Coupons(db, buyer.code);

  // Bill: 1× SKU-A (฿1,000) + 1× SKU-B (฿500) = ฿1,500 gross; Founding coupon -฿250 → ฿1,250 netPaid
  const s = checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    expectedTotalSatang: 125_000,
    lines: [
      { sku: "SKU-A", qty: 1 },
      { sku: "SKU-B", qty: 1 },
    ],
    costs: new Map(),
    priceOf,
    payment: { method: "transfer" },
    customerMemberCode: buyer.code,
    sellingMemberCode: seller.code,
    foundingCoupon: true,
  });

  const detail = getSale(db, s.receiptNo)!;
  assert.equal(detail.total_satang, 125_000);
  assert.equal(detail.coupon_discount_satang, 25_000);
  assert.equal(
    detail.lines.reduce((a, l) => a + l.coupon_discount_satang, 0),
    25_000,
  );

  // Scaled BV & PV earned: 150 * 1250 / 1500 = 125 BV, 150 * 1250 / 1500 = 125 pvDeci
  const stmtBefore = memberStatement(db, seller.id);
  assert.equal(stmtBefore.bvTotal, 125);
  assert.equal(stmtBefore.pvDeciTotal, 125);

  // Return all items in two separate returns to verify cumulative rounding never exceeds netPaid
  const r1 = createReturn(db, {
    idempotencyKey: randomUUID(),
    receiptNo: s.receiptNo,
    userId: manager.id,
    reason: "Return line 1",
    refundMethod: "transfer",
    lines: [{ saleLineId: detail.lines[0].id, qty: 1, restock: true }],
  });
  const r2 = createReturn(db, {
    idempotencyKey: randomUUID(),
    receiptNo: s.receiptNo,
    userId: manager.id,
    reason: "Return line 2",
    refundMethod: "transfer",
    lines: [{ saleLineId: detail.lines[1].id, qty: 1, restock: true }],
  });

  const totalRefunded = (
    db.prepare("SELECT SUM(refund_total_satang) AS t FROM returns WHERE sale_id = ?").get(s.saleId) as { t: number }
  ).t;
  assert.equal(totalRefunded, 125_000, "Total refund must equal netPaid (฿1,250), never gross (฿1,500)");
  assert.notEqual(r1.returnNo, r2.returnNo);
  assert.equal(stockOf("SKU-A"), 2000);
  assert.equal(stockOf("SKU-B"), 2000);

  const stmtAfter = memberStatement(db, seller.id);
  assert.equal(stmtAfter.bvTotal, 0);
  assert.equal(stmtAfter.pvDeciTotal, 0);
  db.close();
});

test("full-bill void: manager succeeds (stock, BV/PV, credit, coupon restored); cashier/duplicate/post-return rejected", () => {
  const { db, cashier, manager, buyer, seller, priceOf, stockOf } = setup();
  grantFoundingWave1Coupons(db, buyer.code);

  const s = checkout(db, {
    idempotencyKey: randomUUID(),
    cashier,
    expectedTotalSatang: 75_000, // ฿1,000 - ฿250 coupon = ฿750
    lines: [{ sku: "SKU-A", qty: 1 }],
    costs: new Map(),
    priceOf,
    payment: { method: "cash", cashReceivedSatang: 100_000 },
    customerMemberCode: buyer.code,
    sellingMemberCode: seller.code,
    foundingCoupon: true,
  });
  assert.equal(stockOf("SKU-A"), 1900);
  assert.equal(memberStatement(db, seller.id).bvTotal, 75);
  assert.equal(memberStatement(db, seller.id).pvDeciTotal, 75);
  assert.equal(listMemberCoupons(db, buyer.id).filter((c) => c.status === "AVAILABLE").length, 3);

  // Cashier cannot void
  assert.throws(
    () => voidSale(db, { receiptNo: s.receiptNo, userId: cashier.id, reason: "cashier attempt" }),
    err("forbidden"),
  );
  // Missing reason rejected
  assert.throws(
    () => voidSale(db, { receiptNo: s.receiptNo, userId: manager.id, reason: "   " }),
    err("no_reason"),
  );

  // Manager void succeeds
  const v = voidSale(db, { receiptNo: s.receiptNo, userId: manager.id, reason: "Wrong bill entered" });
  assert.equal(v.receiptNo, s.receiptNo);
  assert.equal(v.restoredCouponCode, `FW1-${buyer.code}-1`);

  // Sale row is preserved with void metadata (never deleted)
  const voidedDetail = getSale(db, s.receiptNo)!;
  assert.ok(voidedDetail.voided_at);
  assert.equal(voidedDetail.voided_by_name, "Manager One");
  assert.equal(voidedDetail.void_reason, "Wrong bill entered");

  // Stock restored with reason='void'
  assert.equal(stockOf("SKU-A"), 2000);
  const voidMove = db.prepare("SELECT delta, reason, note FROM stock_movements WHERE reason = 'void'").get() as {
    delta: number; reason: string; note: string;
  };
  assert.equal(voidMove.delta, 100);
  assert.equal(voidMove.note, "Wrong bill entered");

  // BV/PV and member credit reversed to 0
  const stmtAfterVoid = memberStatement(db, seller.id);
  assert.equal(stmtAfterVoid.bvTotal, 0);
  assert.equal(stmtAfterVoid.pvDeciTotal, 0);
  assert.equal(stmtAfterVoid.netSalesSatang, 0);
  assert.equal(stmtAfterVoid.creditSatang, 0);
  const attr = memberAttribution(db).find((a) => a.member_code === seller.code)!;
  assert.equal(attr.net_basis, 0);
  assert.equal(attr.credit, 0);

  // Founding coupon restored back to AVAILABLE
  const coupons = listMemberCoupons(db, buyer.id);
  assert.equal(coupons.filter((c) => c.status === "AVAILABLE").length, 4);
  assert.equal(coupons[0].sale_id, null);
  assert.equal(coupons[0].redeemed_at, null);

  // Duplicate void rejected
  assert.throws(
    () => voidSale(db, { receiptNo: s.receiptNo, userId: manager.id, reason: "second void" }),
    err("already_voided"),
  );
  // Returning a voided bill rejected
  assert.throws(
    () =>
      createReturn(db, {
        idempotencyKey: randomUUID(),
        receiptNo: s.receiptNo,
        userId: manager.id,
        reason: "late return",
        refundMethod: "cash",
        lines: [{ saleLineId: voidedDetail.lines[0].id, qty: 1, restock: true }],
      }),
    err("already_voided"),
  );

  // Voiding a bill that already has returns is rejected
  const s2 = checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    expectedTotalSatang: 50_000,
    lines: [{ sku: "SKU-B", qty: 1 }],
    costs: new Map(),
    priceOf,
    payment: { method: "cash", cashReceivedSatang: 50_000 },
  });
  const d2 = getSale(db, s2.receiptNo)!;
  createReturn(db, {
    idempotencyKey: randomUUID(),
    receiptNo: s2.receiptNo,
    userId: manager.id,
    reason: "partial",
    refundMethod: "cash",
    lines: [{ saleLineId: d2.lines[0].id, qty: 1, restock: true }],
  });
  assert.throws(
    () => voidSale(db, { receiptNo: s2.receiptNo, userId: manager.id, reason: "void after return" }),
    err("has_returns"),
  );

  db.close();
});

test("shift-close summary and CSV export match Cash/QR/Card, Founding coupon baht & count, refunds, voids, and net", () => {
  const { db, manager, buyer, priceOf } = setup();
  grantFoundingWave1Coupons(db, buyer.code);

  const shiftId = startShift(db, manager.id); // ฿2,000 default float

  // 1. Cash sale with Founding coupon: ฿1,000 - ฿250 = ฿750
  checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    requireOpenShift: true,
    expectedTotalSatang: 75_000,
    lines: [{ sku: "SKU-A", qty: 1 }],
    costs: new Map(),
    priceOf,
    payment: { method: "cash", cashReceivedSatang: 100_000 },
    customerMemberCode: buyer.code,
    foundingCoupon: true,
  });

  // 2. QR (transfer) sale: ฿500
  checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    requireOpenShift: true,
    expectedTotalSatang: 50_000,
    lines: [{ sku: "SKU-B", qty: 1 }],
    costs: new Map(),
    priceOf,
    payment: { method: "transfer" },
  });

  // 3. Card sale: ฿1,000, then return ฿500 (1× SKU-B from a 2× SKU-B card sale)
  const cardSale = checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    requireOpenShift: true,
    expectedTotalSatang: 100_000,
    lines: [{ sku: "SKU-B", qty: 2 }],
    costs: new Map(),
    priceOf,
    payment: { method: "card", terminalConfirmed: true, terminalTotalSatang: 100_000 },
  });
  const cardDetail = getSale(db, cardSale.receiptNo)!;
  createReturn(db, {
    idempotencyKey: randomUUID(),
    receiptNo: cardSale.receiptNo,
    userId: manager.id,
    requireOpenShift: true,
    reason: "1 item returned",
    refundMethod: "card",
    lines: [{ saleLineId: cardDetail.lines[0].id, qty: 1, restock: true }],
  });

  // 4. Voided cash sale with Founding coupon: ฿750 — should count in Void, NOT in Cash or active coupon count!
  const toVoid = checkout(db, {
    idempotencyKey: randomUUID(),
    cashier: manager,
    requireOpenShift: true,
    expectedTotalSatang: 75_000,
    lines: [{ sku: "SKU-A", qty: 1 }],
    costs: new Map(),
    priceOf,
    payment: { method: "cash", cashReceivedSatang: 100_000 },
    customerMemberCode: buyer.code,
    foundingCoupon: true,
  });
  voidSale(db, { receiptNo: toVoid.receiptNo, userId: manager.id, reason: "mistake" });

  // Close shift: expected cash = ฿2,000 + ฿750 = ฿2,750
  const closed = endShift(db, manager.id, shiftId, 275_000);
  assert.equal(closed.expected_at_close_satang, 275_000);

  const shiftWithStaff = getShiftById(db, shiftId)!;
  const row = shiftSummaryRow(db, shiftWithStaff);
  assert.equal(row.date, todayInBangkok());
  assert.equal(row.shiftLabel, `กะ #${shiftId}`);
  assert.equal(row.status, "ปิดกะแล้ว");
  assert.equal(row.cashSalesSatang, 75_000);
  assert.equal(row.qrSalesSatang, 50_000);
  assert.equal(row.cardSalesSatang, 100_000);
  assert.equal(row.foundingCouponSatang, 25_000);
  assert.equal(row.foundingCouponCount, 1);
  assert.equal(row.refundsSatang, 50_000);
  assert.equal(row.voidsSatang, 75_000);
  assert.equal(row.netSatang, 175_000); // 750 + 500 + 1000 - 500 = 1750

  // Daily summary also excludes voided sale from active totals
  const daily = dailySummary(db, todayInBangkok());
  assert.equal(daily.sales.count, 3);
  assert.equal(daily.sales.total, 225_000);
  assert.equal(daily.voids.count, 1);
  assert.equal(daily.voids.total, 75_000);
  assert.equal(daily.netSatang, 175_000);

  // CSV export: UTF-8 BOM + exact headers + exact values
  const csv = shiftSummaryCsv(db, [shiftWithStaff]);
  assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
  const lines = csv.slice(1).trim().split("\r\n");
  assert.equal(lines.length, 2);
  assert.equal(lines[0], SHIFT_SUMMARY_CSV_HEADERS.join(","));
  assert.equal(
    lines[1],
    `${todayInBangkok()},กะ #${shiftId},Manager One,ปิดกะแล้ว,750.00,500.00,1000.00,250.00,1,500.00,750.00,1750.00`,
  );

  db.close();
});
