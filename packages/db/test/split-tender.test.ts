import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { checkout, createReturn, dailySummary, endShift, getSale, migrate, openDb, openShiftFor, receiveStock,
  SaleError, shiftTotals, startShift, todayInBangkok, upsertStaffUser, type CheckoutInput } from "../src/index.ts";

test("mixed payment validates exact satang, debits one sale, and reconciles cash/transfer without overstating drawer", () => {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier", displayName: "Cashier", role: "cashier", password: "fake-pass-1" });
  receiveStock(db, "TEST", 5, 1);
  const shift = startShift(db, 1, 1000);
  const payment = { method: "split" as const, cashAmountSatang: 101, transferAmountSatang: 232,
    cashReceivedSatang: 105, transferConfirmed: true };
  const request: CheckoutInput = { idempotencyKey: randomUUID(), cashier: { id: 1, role: "cashier" }, requireOpenShift: true,
    expectedTotalSatang: 333, lines: [{ sku: "TEST", qty: 1 }], costs: new Map(), payment,
    priceOf: () => ({ name: "Test", size: "1", priceSatang: 333, bv: 0, pvDeci: 0, memberCapPct: 0, boCapPct: 0,
      simulationOnly: false, allowFractionalQty: false }) };
  const fault = (code: string) => (e: unknown) => e instanceof SaleError && e.code === code;
  for (const [p, code] of [
    [{ ...payment, cashAmountSatang: 101.25 }, "split_balance"],
    [{ ...payment, transferAmountSatang: 233 }, "split_balance"],
    [{ ...payment, cashAmountSatang: 0, transferAmountSatang: 333 }, "split_balance"],
    [{ ...payment, cashAmountSatang: -1, transferAmountSatang: 334 }, "split_balance"],
    [{ ...payment, transferConfirmed: false }, "split_transfer_unconfirmed"],
    [{ ...payment, cashReceivedSatang: 100 }, "short_cash"],
  ] as const) assert.throws(() => checkout(db, { ...request, payment: p }), fault(code));
  assert.throws(() => checkout(db, { ...request, expectedTotalSatang: 334 }), fault("price_changed"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sales").get()?.n, 0);
  const done = checkout(db, request);
  assert.equal(checkout(db, request).duplicate, true);
  const receipt = getSale(db, done.receiptNo)!;
  assert.equal(receipt.payment_method, "split");
  assert.equal(receipt.split_transfer_satang, 232);
  assert.equal(receipt.cash_received_satang, 105);
  assert.equal(receipt.change_satang, 4);
  assert.equal(db.prepare("SELECT qty FROM stock WHERE sku = 'TEST'").get()?.qty, 400);
  // Mixed-tender bills can now be returned through POS.
  const splitRet = createReturn(db, { idempotencyKey: randomUUID(), receiptNo: done.receiptNo, userId: 1,
    reason: "Split return test", refundMethod: "transfer", lines: [{ saleLineId: receipt.lines[0].id, qty: 1, restock: true }] });
  assert.match(splitRet.returnNo, /^RT\d{6}$/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM returns").get()?.n, 1);
  assert.equal(db.prepare("SELECT qty FROM stock WHERE sku = 'TEST'").get()?.qty, 500);
  assert.throws(() => db.prepare("UPDATE sales SET split_transfer_satang = 333 WHERE id = ?").run(receipt.id), /CHECK constraint failed/);
  checkout(db, { ...request, idempotencyKey: randomUUID(), payment: { method: "cash" } });
  checkout(db, { ...request, idempotencyKey: randomUUID(), payment: { method: "transfer" } });
  const today = dailySummary(db, todayInBangkok());
  assert.equal(today.sales.count, 3);
  assert.equal(today.sales.total, 999);
  assert.equal(today.sales.cash, 434);
  assert.equal(today.sales.transfer, 565);
  assert.equal(today.cashInDrawerSatang, 434);
  assert.equal(today.saleList[0].payment_method, "split");
  const totals = shiftTotals(db, openShiftFor(db, 1)!);
  assert.equal(totals.cashSales, 434);
  assert.equal(totals.transferSales, 565);
  assert.equal(totals.transferRefunds, 333);
  assert.equal(endShift(db, 1, shift, 1434).expected_at_close_satang, 1434);
  db.close();
});