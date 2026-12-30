import { nowIso, tx, type Db } from "./connection.ts";

export class ShiftError extends Error {}
export type CashMovement = "paid_in" | "paid_out";
export type PosShift = {
  id: number;
  user_id: number;
  opened_at: string;
  opening_satang: number;
  closed_at: string | null;
  counted_satang: number | null;
  expected_at_close_satang: number | null;
};

/** Default opening float for POS shifts: ฿2,000 (200,000 satang), editable when opening a shift. */
export const DEFAULT_OPENING_FLOAT_SATANG = 200_000;

const getShift = (db: Db, id: number) => db.prepare("SELECT * FROM pos_shifts WHERE id = ?").get(id) as PosShift | undefined;
export const openShiftFor = (db: Db, userId: number) =>
  db.prepare("SELECT * FROM pos_shifts WHERE user_id = ? AND closed_at IS NULL").get(userId) as PosShift | undefined;

export function getShiftById(db: Db, id: number): (PosShift & { display_name: string }) | null {
  return (
    (db
      .prepare("SELECT s.*, u.display_name FROM pos_shifts s JOIN users u ON u.id = s.user_id WHERE s.id = ?")
      .get(id) as (PosShift & { display_name: string }) | undefined) ?? null
  );
}

const MAX_AMOUNT = 100_000_000_00;
function validateSatang(amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT) throw new ShiftError("จำนวนเงินไม่ถูกต้อง");
}
export function parseCashAmount(input: string) {
  const parts = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!parts) throw new ShiftError("กรุณาใส่จำนวนเงินบาท ทศนิยมไม่เกิน 2 ตำแหน่ง");
  const amount = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  validateSatang(amount);
  return amount;
}

export function startShift(db: Db, userId: number, opening = DEFAULT_OPENING_FLOAT_SATANG) {
  validateSatang(opening);
  return tx(db, () => {
    if (openShiftFor(db, userId)) throw new ShiftError("คุณเปิดกะอยู่แล้ว");
    return Number(db.prepare("INSERT INTO pos_shifts (user_id, opened_at, opening_satang) VALUES (?, ?, ?)")
      .run(userId, nowIso(), opening).lastInsertRowid);
  });
}

function ownOpenShift(db: Db, userId: number, id: number) {
  const row = openShiftFor(db, userId);
  if (row?.id !== id) throw new ShiftError("กะนี้ไม่เปิดแล้ว กรุณาโหลดหน้าใหม่");
  return row;
}

export function shiftTotals(db: Db, shift: PosShift) {
  const money = (table: "returns" | "pos_shift_cash", amount: string, filter: string, value: string) =>
    (db.prepare(`SELECT COALESCE(SUM(${amount}), 0) AS total FROM ${table} WHERE pos_shift_id = ? AND ${filter} = ?`)
      .get(shift.id, value) as { total: number }).total;
  const { cashSales, transferSales, cardSales, foundingCouponSatang, foundingCouponCount } = db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN payment_method='cash' THEN total_satang - COALESCE(split_transfer_satang, 0) END),0) AS cashSales,
    COALESCE(SUM(CASE WHEN payment_method='transfer' THEN total_satang ELSE COALESCE(split_transfer_satang, 0) END),0) AS transferSales,
    COALESCE(SUM(CASE WHEN payment_method='card' THEN total_satang END),0) AS cardSales,
    COALESCE(SUM(CASE WHEN coupon_code IS NOT NULL THEN coupon_discount_satang END),0) AS foundingCouponSatang,
    COALESCE(SUM(CASE WHEN coupon_code IS NOT NULL THEN 1 ELSE 0 END),0) AS foundingCouponCount
    FROM sales WHERE pos_shift_id = ? AND voided_at IS NULL`).get(shift.id) as {
      cashSales: number;
      transferSales: number;
      cardSales: number;
      foundingCouponSatang: number;
      foundingCouponCount: number;
    };
  const { voidTotal, voidCount } = db.prepare(`SELECT
    COALESCE(SUM(total_satang), 0) AS voidTotal,
    COUNT(*) AS voidCount
    FROM sales WHERE pos_shift_id = ? AND voided_at IS NOT NULL`).get(shift.id) as { voidTotal: number; voidCount: number };
  const cashRefunds = money("returns", "refund_total_satang", "refund_method", "cash");
  const transferRefunds = money("returns", "refund_total_satang", "refund_method", "transfer");
  const cardRefunds = money("returns", "refund_total_satang", "refund_method", "card");
  const totalRefunds = cashRefunds + transferRefunds + cardRefunds;
  const netSales = cashSales + transferSales + cardSales - totalRefunds;
  const paidIn = money("pos_shift_cash", "amount_satang", "kind", "paid_in");
  const paidOut = money("pos_shift_cash", "amount_satang", "kind", "paid_out");
  const expected = shift.expected_at_close_satang ?? shift.opening_satang + cashSales - cashRefunds + paidIn - paidOut;
  return {
    cashSales,
    transferSales,
    cardSales,
    cashRefunds,
    transferRefunds,
    cardRefunds,
    totalRefunds,
    foundingCouponSatang,
    foundingCouponCount,
    voidTotal,
    voidCount,
    netSales,
    paidIn,
    paidOut,
    expected,
    difference: shift.counted_satang === null ? null : shift.counted_satang - expected,
  };
}

export function recordShiftCash(db: Db, userId: number, id: number, kind: CashMovement, amount: number, reason: string, key: string) {
  validateSatang(amount);
  reason = reason.trim();
  if (amount === 0 || !reason || reason.length > 250) throw new ShiftError("กรุณาใส่จำนวนเงินและเหตุผล (ไม่เกิน 250 ตัวอักษร)");
  if (kind !== "paid_in" && kind !== "paid_out") throw new ShiftError("ประเภทรายการไม่ถูกต้อง");
  if (!/^[0-9a-f-]{36}$/i.test(key)) throw new ShiftError("กรุณาโหลดหน้าใหม่");
  return tx(db, () => {
    const shift = ownOpenShift(db, userId, id);
    const previous = db.prepare("SELECT kind, amount_satang, reason FROM pos_shift_cash WHERE pos_shift_id = ? AND request_key = ?")
      .get(id, key) as { kind: CashMovement; amount_satang: number; reason: string } | undefined;
    if (previous) {
      if (previous.kind !== kind || previous.amount_satang !== amount || previous.reason !== reason) throw new ShiftError("กรุณาโหลดหน้าใหม่ก่อนบันทึกรายการใหม่");
      return;
    }
    if (kind === "paid_out" && amount > shiftTotals(db, shift).expected) throw new ShiftError("เงินออกมากกว่าเงินสดที่ระบบคาดไว้");
    db.prepare("INSERT INTO pos_shift_cash (pos_shift_id, actor_user_id, kind, amount_satang, reason, created_at, request_key) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, userId, kind, amount, reason, nowIso(), key);
  });
}

export function endShift(db: Db, userId: number, id: number, counted: number) {
  validateSatang(counted);
  return tx(db, () => {
    const shift = ownOpenShift(db, userId, id);
    const { expected } = shiftTotals(db, shift);
    db.prepare("UPDATE pos_shifts SET closed_at = ?, counted_satang = ?, expected_at_close_satang = ? WHERE id = ?")
      .run(nowIso(), counted, expected, id);
    return getShift(db, id)!;
  });
}

export function shiftCashHistory(db: Db, id: number) {
  return db.prepare("SELECT id, kind, amount_satang, reason, created_at FROM pos_shift_cash WHERE pos_shift_id = ? ORDER BY id DESC")
    .all(id) as { id: number; kind: CashMovement; amount_satang: number; reason: string; created_at: string }[];
}

export function shiftHistory(db: Db, userId?: number) {
  return db.prepare(`SELECT s.*, u.display_name FROM pos_shifts s JOIN users u ON u.id = s.user_id
    ${userId === undefined ? "" : "WHERE s.user_id = ?"} ORDER BY s.id DESC LIMIT 50`).all(...(userId === undefined ? [] : [userId])) as
    (PosShift & { display_name: string })[];
}

/** Converts an ISO timestamp to YYYY-MM-DD in Asia/Bangkok (UTC+7). */
export function bangkokDateOf(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

const satangToDecimal = (satang: number) => (satang / 100).toFixed(2);

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export const SHIFT_SUMMARY_CSV_HEADERS = [
  "วันที่",
  "กะ",
  "พนักงาน",
  "สถานะ",
  "Cash (บาท)",
  "QR (บาท)",
  "Card (บาท)",
  "คูปอง Founding (บาท)",
  "คูปอง Founding (ใบ)",
  "คืนเงิน (บาท)",
  "Void (บาท)",
  "ยอดสุทธิ (บาท)",
] as const;

export type ShiftSummaryRow = {
  date: string;
  shiftLabel: string;
  staffName: string;
  status: string;
  cashSalesSatang: number;
  qrSalesSatang: number;
  cardSalesSatang: number;
  foundingCouponSatang: number;
  foundingCouponCount: number;
  refundsSatang: number;
  voidsSatang: number;
  netSatang: number;
};

export function shiftSummaryRow(db: Db, shift: PosShift & { display_name: string }): ShiftSummaryRow {
  const t = shiftTotals(db, shift);
  return {
    date: bangkokDateOf(shift.opened_at),
    shiftLabel: `กะ #${shift.id}`,
    staffName: shift.display_name,
    status: shift.closed_at ? "ปิดกะแล้ว" : "เปิดอยู่",
    cashSalesSatang: t.cashSales,
    qrSalesSatang: t.transferSales,
    cardSalesSatang: t.cardSales,
    foundingCouponSatang: t.foundingCouponSatang,
    foundingCouponCount: t.foundingCouponCount,
    refundsSatang: t.totalRefunds,
    voidsSatang: t.voidTotal,
    netSatang: t.netSales,
  };
}

/**
 * Generates a UTF-8 BOM CSV for shift-close accounting (Walter).
 * Columns: วันที่, กะ, พนักงาน, สถานะ, Cash, QR, Card, คูปอง Founding (บาท & ใบ), คืนเงิน, Void, ยอดสุทธิ.
 */
export function shiftSummaryCsv(db: Db, shifts: (PosShift & { display_name: string })[]): string {
  const lines = [SHIFT_SUMMARY_CSV_HEADERS.map(escapeCsvCell).join(",")];
  for (const s of shifts) {
    const r = shiftSummaryRow(db, s);
    // Blind count: withhold cash figures, and aggregates that reveal them, until the shift is closed.
    const hidden = !s.closed_at;
    const cashCell = (satang: number) => (hidden ? "" : satangToDecimal(satang));
    lines.push(
      [
        r.date,
        r.shiftLabel,
        r.staffName,
        hidden ? "รอปิดกะ" : r.status,
        cashCell(r.cashSalesSatang),
        satangToDecimal(r.qrSalesSatang),
        satangToDecimal(r.cardSalesSatang),
        satangToDecimal(r.foundingCouponSatang),
        String(r.foundingCouponCount),
        cashCell(r.refundsSatang),
        cashCell(r.voidsSatang),
        cashCell(r.netSatang),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
