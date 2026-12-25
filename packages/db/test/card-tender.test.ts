import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkout, createReturn, dailySummary, endShift, getSale, migrate, openDb, openShiftFor, receiveStock,
  SaleError, shiftTotals, startShift, todayInBangkok, upsertStaffUser, type CheckoutInput } from "../src/index.ts";
import { migrations } from "../src/migrations.ts";

test("upgrade preserves child rows and card pays exact satang without drawer/transfer attribution", () => {
  const db = openDb(":memory:");
  db.exec("CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT");
  for (const m of migrations) {
    if (m.id === "pos-card-tender-v1") break;
    db.exec("PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE");
    db.exec(m.sql);
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(m.id,new Date().toISOString());
    db.exec("COMMIT; PRAGMA foreign_keys=ON");
  }
  const at = new Date().toISOString();
  upsertStaffUser(db, { username: "cashier", displayName: "Cashier", role: "cashier", password: randomUUID() });
  const shift = startShift(db, 1, 1000);
  db.prepare(`INSERT INTO sales (id, receipt_no, idempotency_key, cashier_user_id, subtotal_satang, total_satang,
    payment_method, created_at, pos_shift_id, cash_received_satang, change_satang, split_transfer_satang)
    VALUES (1, 'NL000001', ?, 1, 333, 333, 'cash', ?, ?, 105, 4, 232)`).run(randomUUID(), at, shift);
  db.prepare(`INSERT INTO sale_lines (id, sale_id, line_no, sku, name, size, list_price_satang, unit_price_satang, qty,
    discount_pct, discount_satang, line_total_satang, bv, pv_deci, points, simulation)
    VALUES (1, 1, 1, 'TEST', 'Test', '1', 333, 333, 100, 0, 0, 333, 0, 0, 0, 0)`).run();
  assert(migrate(db).includes("pos-card-tender-v1"));
  assert.equal(getSale(db,"NL000001")?.payment_method,"split");
  assert.equal(getSale(db,"NL000001")?.lines[0].id,1);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);

  receiveStock(db,"TEST",3,1);
  const payment = { method:"card" as const, terminalConfirmed:true, terminalTotalSatang:333 };
  const request: CheckoutInput = { idempotencyKey:randomUUID(), cashier:{id:1,role:"cashier"},
    expectedTotalSatang:333, requireOpenShift:true, lines:[{sku:"TEST",qty:1}], costs:new Map(), payment,
    priceOf:()=>({ name:"Test",size:"1",priceSatang:333,bv:0,pvDeci:0,memberCapPct:0,boCapPct:0,
      simulationOnly:false,allowFractionalQty:false }) };
  const err = (code: string) => (e: unknown) => e instanceof SaleError && e.code === code;
  assert.throws(()=>checkout(db,{...request,payment:{...payment,terminalConfirmed:false}}),err("card_unconfirmed"));
  assert.throws(()=>checkout(db,{...request,payment:{...payment,terminalTotalSatang:334}}),err("card_amount"));
  assert.throws(()=>checkout(db,{...request,payment:{...payment,terminalTotalSatang:333.1}}),err("card_amount"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sales").get()?.n,1);
  const sale = checkout(db,request);
  assert.equal(checkout(db,request).duplicate,true);
  assert.equal(sale.receiptNo,"NL000002");
  const r = getSale(db,sale.receiptNo)!;
  assert.equal(r.payment_method,"card");
  assert.equal(r.cash_received_satang,null);
  assert.equal(r.change_satang,null);
  assert.equal(r.split_transfer_satang,null);
  assert.equal(db.prepare("SELECT qty FROM stock WHERE sku='TEST'").get()?.qty,200);
  // Card bills can now be returned through POS with refundMethod='card' (and do not touch cash drawer).
  const ret = createReturn(db,{
    idempotencyKey:randomUUID(),receiptNo:sale.receiptNo,userId:1,reason:"customer changed mind",
    refundMethod:"card",lines:[{saleLineId:r.lines[0].id,qty:1,restock:true}]
  });
  assert.match(ret.returnNo, /^RT\d{6}$/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM returns").get()?.n,1);
  assert.equal(db.prepare("SELECT qty FROM stock WHERE sku='TEST'").get()?.qty,300);
  const d=dailySummary(db,todayInBangkok());
  assert.equal(d.sales.card,333);
  assert.equal(d.sales.transfer,232);
  assert.equal(d.cashInDrawerSatang,101);
  assert.equal(d.returns.card,333);
  assert.equal(d.netSatang,333);
  const s=shiftTotals(db,openShiftFor(db,1)!);
  assert.equal(s.cardSales,333);
  assert.equal(s.transferSales,232);
  assert.equal(s.cardRefunds,333);
  assert.equal(s.expected,1101);
  assert.equal(endShift(db,1,shift,1101).expected_at_close_satang,1101);
  db.close();
});