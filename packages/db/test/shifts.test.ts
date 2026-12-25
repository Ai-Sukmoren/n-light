import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { checkout, createReturn, endShift, getSale, migrate, openDb, openShiftFor, parseCashAmount, receiveStock,
  recordShiftCash, SaleError, ShiftError, shiftCashHistory, shiftHistory, shiftTotals, startShift, upsertStaffUser } from "../src/index.ts";

test("cash parser is exact, rejects malformed, negative and sub-satang entries", () => {
  assert.equal(parseCashAmount(" 0.10 "), 10);
  assert.equal(parseCashAmount("17"), 1700);
  for (const s of ["", "1.001", "abc", "-1", "1e3"]) assert.throws(() => parseCashAmount(s), ShiftError);
});

test("own shift guard, cash and transfer separation, durable reconciliation, and no duplicate changes", () => {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "first", displayName: "First", role: "cashier", password: "test-pass-1" });
  upsertStaffUser(db, { username: "second", displayName: "Second", role: "manager", password: "test-pass-2" });
  receiveStock(db, "SOAP", 5, 2);
  const purchase = {
    idempotencyKey: randomUUID(), cashier: { id: 1, role: "cashier" as const }, requireOpenShift: true,
    lines: [{ sku: "SOAP", qty: 1 }],
    priceOf: () => ({ name: "Soap", size: "1", priceSatang: 333, bv: 0, pvDeci: 0,
      memberCapPct: 0, boCapPct: 0, simulationOnly: false, allowFractionalQty: false }),
    costs: new Map<string, number>(), payment: { method: "cash" as const, cashReceivedSatang: 400 },
  };
  const guard = (e: unknown) => e instanceof SaleError && e.code === "shift_required";
  assert.throws(() => checkout(db, purchase), guard);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sales").get()?.n, 0);
  const first = startShift(db, 1, 1000);
  assert.throws(() => startShift(db, 1, 1000), ShiftError);
  assert.throws(() => endShift(db, 2, first, 0), ShiftError);

  const sale = checkout(db, purchase);
  const transferSale = checkout(db, { ...purchase, idempotencyKey: randomUUID(), payment: { method: "transfer" } });
  assert.equal(db.prepare("SELECT pos_shift_id FROM sales WHERE id = ?").get(sale.saleId)?.pos_shift_id, first);
  const refund = {
    idempotencyKey: randomUUID(), receiptNo: getSale(db, sale.receiptNo)!.receipt_no, userId: 2,
    reason: "Test refund", requireOpenShift: true, refundMethod: "cash" as const,
    lines: [{ saleLineId: getSale(db, sale.receiptNo)!.lines[0].id, qty: 1, restock: true }],
  };
  assert.throws(() => createReturn(db, refund), guard);
  const second = startShift(db, 2, 500);
  const r = createReturn(db, refund);
  assert.equal(db.prepare("SELECT pos_shift_id FROM returns WHERE id = ?").get(r.returnId)?.pos_shift_id, second);
  createReturn(db, { ...refund, idempotencyKey: randomUUID(), receiptNo: transferSale.receiptNo, refundMethod: "transfer",
    lines: [{ ...refund.lines[0], saleLineId: getSale(db, transferSale.receiptNo)!.lines[0].id }] });
  const key = randomUUID();
  assert.throws(() => recordShiftCash(db, 2, first, "paid_in", 100, "not mine", key), ShiftError);
  assert.throws(() => recordShiftCash(db, 1, first, "paid_out", 10000, "too large", key), ShiftError);
  recordShiftCash(db, 1, first, "paid_in", 200, "test addition", key);
  recordShiftCash(db, 1, first, "paid_in", 200, "test addition", key);
  assert.equal(shiftCashHistory(db, first).length, 1);
  assert.throws(() => recordShiftCash(db, 1, first, "paid_in", 300, "retry mismatch", key), ShiftError);
  recordShiftCash(db, 1, first, "paid_out", 100, "test withdrawal", randomUUID());
  assert.deepEqual(shiftTotals(db, openShiftFor(db, 1)!), { cashSales: 333, transferSales: 333, cardSales: 0,
    cashRefunds: 0, transferRefunds: 0, cardRefunds: 0, totalRefunds: 0, foundingCouponSatang: 0, foundingCouponCount: 0,
    voidTotal: 0, voidCount: 0, netSales: 666, paidIn: 200, paidOut: 100, expected: 1433, difference: null });
  assert.equal(shiftTotals(db, openShiftFor(db, 2)!).expected, 167);
  assert.equal(shiftTotals(db, openShiftFor(db, 2)!).transferRefunds, 333);
  const closed = endShift(db, 1, first, 1400);
  assert.equal(closed.expected_at_close_satang, 1433);
  assert.equal(shiftTotals(db, closed).difference, -33);
  assert.equal(shiftHistory(db, 1).length, 1);
  assert.equal(shiftHistory(db).length, 2);
  assert.equal(checkout(db, purchase).duplicate, true);
  assert.throws(() => checkout(db, { ...purchase, idempotencyKey: randomUUID() }), guard);
  startShift(db, 1, 0);
  assert.throws(() => endShift(db, 1, first, 0), ShiftError);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  db.close();
});