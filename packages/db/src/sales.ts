import { type Db, nowIso, tx } from "./connection.ts";
import { accrueForSale } from "./credits.ts";
import { findMember } from "./members.ts";
import type { Role } from "./staff.ts";

/** What the POS knows about a SKU from the product list at checkout time. */
export type PricedItem = { name: string; size: string; priceSatang: number };

export type CheckoutInput = {
  idempotencyKey: string;
  cashier: { id: number; role: Role };
  lines: { sku: string; qty: number }[];
  /** Authoritative price lookup (the shared product list). Client-sent prices are never used. */
  priceOf: (sku: string) => PricedItem | undefined;
  discountSatang?: number;
  payment: { method: "cash" | "transfer"; cashReceivedSatang?: number | null };
  customerMemberCode?: string | null;
  sellingMemberCode?: string | null;
};

export class SaleError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

const KEY_RE = /^[0-9a-f-]{16,64}$/i;
const MAX_QTY = 999;

export const receiptNo = (id: number) => `NL${String(id).padStart(6, "0")}`;

/** Splits a sale-level discount across lines in proportion to their gross; remainder goes to the last line. */
export function allocateDiscount(gross: number[], discount: number) {
  const subtotal = gross.reduce((a, b) => a + b, 0);
  if (discount === 0 || subtotal === 0) return gross.map(() => 0);
  const shares = gross.map((g) => Math.floor((discount * g) / subtotal));
  shares[shares.length - 1] += discount - shares.reduce((a, b) => a + b, 0);
  return shares;
}

/**
 * Records a sale: validates, then in ONE transaction checks the idempotency key, deducts stock
 * (only if enough remains), writes the sale, its lines and stock movements, and credits the selling member.
 * Any failure rolls everything back, so the cart can simply be submitted again.
 * Re-submitting the same key returns the original sale instead of creating another.
 */
export function checkout(db: Db, input: CheckoutInput): { saleId: number; receiptNo: string; duplicate: boolean } {
  if (!KEY_RE.test(input.idempotencyKey)) throw new SaleError("คำขอไม่ถูกต้อง", "bad_key");

  const existing = db.prepare("SELECT id, receipt_no FROM sales WHERE idempotency_key = ?").get(input.idempotencyKey) as
    | { id: number; receipt_no: string }
    | undefined;
  if (existing) return { saleId: existing.id, receiptNo: existing.receipt_no, duplicate: true };

  // Merge repeated SKUs and validate quantities.
  const qtyBySku = new Map<string, number>();
  for (const l of input.lines) {
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY) throw new SaleError("จำนวนสินค้าไม่ถูกต้อง", "bad_qty");
    qtyBySku.set(l.sku, (qtyBySku.get(l.sku) ?? 0) + l.qty);
  }
  if (qtyBySku.size === 0) throw new SaleError("ยังไม่มีสินค้าในตะกร้า", "empty");
  const priced = [...qtyBySku].map(([sku, qty]) => {
    const item = input.priceOf(sku);
    if (!item) throw new SaleError(`ไม่พบสินค้า ${sku} ในรายการขาย`, "unknown_sku");
    return { sku, qty, ...item, gross: item.priceSatang * qty };
  });
  const subtotal = priced.reduce((a, l) => a + l.gross, 0);
  const discount = input.discountSatang ?? 0;
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) throw new SaleError("ส่วนลดไม่ถูกต้อง", "bad_discount");
  if (discount > 0 && input.cashier.role !== "manager") throw new SaleError("ส่วนลดต้องให้ผู้จัดการเป็นผู้บันทึก", "discount_forbidden");
  const total = subtotal - discount;

  const { method } = input.payment;
  if (method !== "cash" && method !== "transfer") throw new SaleError("วิธีชำระเงินไม่ถูกต้อง", "bad_payment");
  let cashReceived: number | null = null;
  if (method === "cash") {
    cashReceived = input.payment.cashReceivedSatang ?? total;
    if (!Number.isInteger(cashReceived) || cashReceived < total) throw new SaleError("รับเงินสดไม่พอกับยอดชำระ", "short_cash");
  }

  const shares = allocateDiscount(priced.map((l) => l.gross), discount);

  try {
    return tx(db, () => {
      // Checked again inside the lock: two identical submissions racing each other.
      const again = db.prepare("SELECT id, receipt_no FROM sales WHERE idempotency_key = ?").get(input.idempotencyKey) as
        | { id: number; receipt_no: string }
        | undefined;
      if (again) return { saleId: again.id, receiptNo: again.receipt_no, duplicate: true };

      const memberId = (code: string | null | undefined, label: string) => {
        if (!code?.trim()) return null;
        const m = findMember(db, code);
        if (!m || m.status !== "active") throw new SaleError(`ไม่พบ${label} หรือสมาชิกไม่อยู่ในสถานะใช้งาน`, "bad_member");
        return m.id;
      };
      const customerId = memberId(input.customerMemberCode, "สมาชิกผู้ซื้อ");
      const sellerId = memberId(input.sellingMemberCode, "สมาชิกผู้ขาย");

      const at = nowIso();
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO sales (idempotency_key, cashier_user_id, customer_member_id, selling_member_id, subtotal_satang,
             discount_satang, total_satang, payment_method, cash_received_satang, change_satang, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(input.idempotencyKey, input.cashier.id, customerId, sellerId, subtotal, discount, total, method, cashReceived,
          cashReceived === null ? null : cashReceived - total, at);
      const saleId = Number(lastInsertRowid);
      const no = receiptNo(saleId);
      db.prepare("UPDATE sales SET receipt_no = ? WHERE id = ?").run(no, saleId);

      const takeStock = db.prepare("UPDATE stock SET qty = qty - ? WHERE sku = ? AND qty >= ?");
      const insLine = db.prepare(
        `INSERT INTO sale_lines (sale_id, line_no, sku, name, size, unit_price_satang, qty, discount_satang, line_total_satang)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insMove = db.prepare(
        "INSERT INTO stock_movements (sku, delta, reason, sale_line_id, user_id, created_at) VALUES (?, ?, 'sale', ?, ?, ?)",
      );
      priced.forEach((l, i) => {
        // Conditional update: the last unit can only be taken once, even with two tills.
        if (takeStock.run(l.qty, l.sku, l.qty).changes === 0) {
          const left = (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(l.sku) as { qty: number } | undefined)?.qty ?? 0;
          throw new SaleError(`สินค้า "${l.name}" เหลือในสต็อก ${left} ชิ้น ไม่พอสำหรับ ${l.qty} ชิ้น`, "out_of_stock");
        }
        const line = insLine.run(saleId, i + 1, l.sku, l.name, l.size, l.priceSatang, l.qty, shares[i], l.gross - shares[i]);
        insMove.run(l.sku, -l.qty, Number(line.lastInsertRowid), input.cashier.id, at);
      });

      if (sellerId !== null) accrueForSale(db, saleId, sellerId, at);
      return { saleId, receiptNo: no, duplicate: false };
    });
  } catch (e) {
    // Lost a race on the UNIQUE key to an identical submission: return that sale.
    if (String((e as Error).message).includes("UNIQUE constraint failed: sales.idempotency_key")) {
      const row = db.prepare("SELECT id, receipt_no FROM sales WHERE idempotency_key = ?").get(input.idempotencyKey) as {
        id: number; receipt_no: string;
      };
      return { saleId: row.id, receiptNo: row.receipt_no, duplicate: true };
    }
    throw e;
  }
}

export type SaleDetail = {
  id: number; receipt_no: string; created_at: string; subtotal_satang: number; discount_satang: number; total_satang: number;
  payment_method: "cash" | "transfer"; cash_received_satang: number | null; change_satang: number | null;
  cashier_name: string; customer_code: string | null; seller_code: string | null; seller_name: string | null;
  lines: { id: number; line_no: number; sku: string; name: string; size: string; unit_price_satang: number; qty: number;
    discount_satang: number; line_total_satang: number; returned_qty: number }[];
  returns: { id: number; return_no: string; created_at: string; refund_total_satang: number; handled_by: string; reason: string }[];
};

export function getSale(db: Db, receipt: string): SaleDetail | null {
  const sale = db
    .prepare(
      `SELECT s.id, s.receipt_no, s.created_at, s.subtotal_satang, s.discount_satang, s.total_satang, s.payment_method,
              s.cash_received_satang, s.change_satang, u.display_name AS cashier_name,
              c.member_code AS customer_code, m.member_code AS seller_code, m.display_name AS seller_name
       FROM sales s JOIN users u ON u.id = s.cashier_user_id
       LEFT JOIN members c ON c.id = s.customer_member_id LEFT JOIN members m ON m.id = s.selling_member_id
       WHERE s.receipt_no = ?`,
    )
    .get(receipt.trim().toUpperCase()) as Omit<SaleDetail, "lines" | "returns"> | undefined;
  if (!sale) return null;
  const lines = db
    .prepare(
      `SELECT l.*, COALESCE((SELECT SUM(qty) FROM return_lines r WHERE r.sale_line_id = l.id), 0) AS returned_qty
       FROM sale_lines l WHERE l.sale_id = ? ORDER BY l.line_no`,
    )
    .all(sale.id) as SaleDetail["lines"];
  const returns = db
    .prepare(
      `SELECT r.id, r.return_no, r.created_at, r.refund_total_satang, r.reason, u.display_name AS handled_by
       FROM returns r JOIN users u ON u.id = r.handled_by_user_id WHERE r.sale_id = ? ORDER BY r.id`,
    )
    .all(sale.id) as SaleDetail["returns"];
  return { ...sale, lines, returns };
}
