import { type Db, nowIso, tx } from "./connection.ts";
import { reverseForReturnLine } from "./credits.ts";
import { SaleError } from "./sales.ts";
import { openShiftFor } from "./shifts.ts";

export type ReturnInput = {
  idempotencyKey: string;
  receiptNo: string;
  userId: number;
  requireOpenShift?: boolean;
  reason: string;
  refundMethod: "cash" | "transfer";
  /** qty is in display units (pieces or grams); converted to centi-units internally. */
  lines: { saleLineId: number; qty: number; restock: boolean }[];
};

export const returnNo = (id: number) => `RT${String(id).padStart(6, "0")}`;

/**
 * Refund for returning `qtyCenti` more units of a line after `alreadyReturnedCenti` units.
 * Computed cumulatively, so partial returns of a discounted line never total more than the line was paid.
 */
export function refundFor(line: { qty: number; line_total_satang: number }, alreadyReturnedCenti: number, qtyCenti: number) {
  const upTo = (n: number) => Math.floor((line.line_total_satang * n) / line.qty);
  return upTo(alreadyReturnedCenti + qtyCenti) - upTo(alreadyReturnedCenti);
}

/** Reverse points proportionally to qty returned (same cumulative pattern as refunds). */
export function pointsReversedFor(line: { qty: number; points: number }, alreadyReturnedCenti: number, qtyCenti: number) {
  const upTo = (n: number) => Math.floor((line.points * n) / line.qty);
  return upTo(alreadyReturnedCenti + qtyCenti) - upTo(alreadyReturnedCenti);
}

/**
 * Records a (partial) return against original receipt lines in one transaction:
 * refund amounts, optional restock with a stock movement, proportional points reversal,
 * and reversal of the selling member's credit (skipped for simulation lines).
 */
export function createReturn(db: Db, input: ReturnInput): { returnId: number; returnNo: string; duplicate: boolean } {
  if (!/^[0-9a-f-]{16,64}$/i.test(input.idempotencyKey)) throw new SaleError("คำขอไม่ถูกต้อง", "bad_key");
  if (!input.reason.trim()) throw new SaleError("กรุณาระบุเหตุผลการคืนสินค้า", "no_reason");
  if (input.refundMethod !== "cash" && input.refundMethod !== "transfer") throw new SaleError("วิธีคืนเงินไม่ถูกต้อง", "bad_payment");
  const wanted = input.lines.filter((l) => l.qty > 0);
  if (wanted.length === 0) throw new SaleError("ยังไม่ได้เลือกสินค้าที่คืน", "empty");

  const found = (key: string) =>
    db.prepare("SELECT id, return_no FROM returns WHERE idempotency_key = ?").get(key) as { id: number; return_no: string } | undefined;
  const prior = found(input.idempotencyKey);
  if (prior) return { returnId: prior.id, returnNo: prior.return_no, duplicate: true };

  return tx(db, () => {
    const again = found(input.idempotencyKey);
    if (again) return { returnId: again.id, returnNo: again.return_no, duplicate: true };

    const sale = db.prepare("SELECT id, payment_method, split_transfer_satang FROM sales WHERE receipt_no = ?").get(input.receiptNo.trim().toUpperCase()) as { id: number; payment_method: string; split_transfer_satang: number | null } | undefined;
    if (!sale) throw new SaleError("ไม่พบใบเสร็จนี้", "no_sale");

    if (sale.payment_method === "card") throw new SaleError("บิลบัตรเครดิตยังคืนผ่าน POS ไม่ได้ กรุณาติดต่อผู้จัดการและอย่าคืนเป็นเงินสดหรือเงินโอน", "card_refund_unsupported");
    if (sale.split_transfer_satang !== null) throw new SaleError("บิลเงินสดร่วมกับเงินโอนยังคืนผ่าน POS ไม่ได้ กรุณาติดต่อผู้จัดการก่อนคืนเงิน", "split_refund_unsupported");

    const shift = openShiftFor(db, input.userId);
    if (!shift && input.requireOpenShift) throw new SaleError("กรุณาเปิดกะก่อนคืนเงิน", "shift_required");
    const at = nowIso();
    const lines = wanted.map((w) => {
      const l = db
        .prepare(
          `SELECT l.id, l.sku, l.name, l.qty, l.line_total_satang, l.points, l.simulation,
                  COALESCE((SELECT SUM(qty) FROM return_lines r WHERE r.sale_line_id = l.id), 0) AS returned
           FROM sale_lines l WHERE l.id = ? AND l.sale_id = ?`,
        )
        .get(w.saleLineId, sale.id) as
        | {
            id: number;
            sku: string;
            name: string;
            qty: number;
            line_total_satang: number;
            points: number;
            simulation: number;
            returned: number;
          }
        | undefined;
      if (!l) throw new SaleError("รายการไม่อยู่ในใบเสร็จนี้", "bad_line");
      // Accept display units; convert to centi to match stored qty.
      const qtyCenti = Math.round(w.qty * 100);
      if (qtyCenti <= 0 || Math.abs(qtyCenti / 100 - w.qty) > 1e-9) throw new SaleError("จำนวนไม่ถูกต้อง", "bad_qty");
      if (qtyCenti > l.qty - l.returned) {
        throw new SaleError(`"${l.name}" คืนได้อีกไม่เกิน ${(l.qty - l.returned) / 100}`, "over_return");
      }
      return {
        ...w,
        qtyCenti,
        line: l,
        refund: refundFor(l, l.returned, qtyCenti),
        pointsRev: pointsReversedFor(l, l.returned, qtyCenti),
      };
    });
    const total = lines.reduce((a, l) => a + l.refund, 0);

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO returns (idempotency_key, sale_id, handled_by_user_id, reason, refund_method, refund_total_satang, created_at, pos_shift_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(input.idempotencyKey, sale.id, input.userId, input.reason.trim(), input.refundMethod, total, at, shift?.id ?? null);
    const returnId = Number(lastInsertRowid);
    const no = returnNo(returnId);
    db.prepare("UPDATE returns SET return_no = ? WHERE id = ?").run(no, returnId);

    for (const l of lines) {
      const rl = db
        .prepare(
          "INSERT INTO return_lines (return_id, sale_line_id, qty, restock, refund_satang, points_reversed) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(returnId, l.line.id, l.qtyCenti, l.restock ? 1 : 0, l.refund, l.pointsRev);
      const returnLineId = Number(rl.lastInsertRowid);
      if (l.restock) {
        db.prepare("INSERT INTO stock (sku, qty) VALUES (?, ?) ON CONFLICT (sku) DO UPDATE SET qty = qty + excluded.qty").run(
          l.line.sku,
          l.qtyCenti,
        );
        db.prepare(
          "INSERT INTO stock_movements (sku, delta, reason, return_line_id, user_id, created_at) VALUES (?, ?, 'return', ?, ?, ?)",
        ).run(l.line.sku, l.qtyCenti, returnLineId, input.userId, at);
      }
      reverseForReturnLine(db, l.line.id, returnLineId, l.refund);
    }
    return { returnId, returnNo: no, duplicate: false };
  });
}

export function getReturn(db: Db, no: string) {
  const r = db
    .prepare(
      `SELECT r.*, s.receipt_no, u.display_name AS handled_by FROM returns r
       JOIN sales s ON s.id = r.sale_id JOIN users u ON u.id = r.handled_by_user_id WHERE r.return_no = ?`,
    )
    .get(no.trim().toUpperCase()) as
    | {
        id: number;
        return_no: string;
        receipt_no: string;
        reason: string;
        refund_method: string;
        refund_total_satang: number;
        created_at: string;
        handled_by: string;
      }
    | undefined;
  if (!r) return null;
  const lines = db
    .prepare(
      `SELECT rl.qty, rl.restock, rl.refund_satang, rl.points_reversed, l.sku, l.name, l.size, l.line_no
       FROM return_lines rl JOIN sale_lines l ON l.id = rl.sale_line_id WHERE rl.return_id = ? ORDER BY l.line_no`,
    )
    .all(r.id) as {
      qty: number;
      restock: number;
      refund_satang: number;
      points_reversed: number;
      sku: string;
      name: string;
      size: string;
      line_no: number;
    }[];
  return { ...r, lines };
}
