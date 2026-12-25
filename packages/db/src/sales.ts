import {
  appliedDiscountPct,
  discountedUnitSatang,
  normalizeTier,
  profitFloorOk,
  type MemberTier,
} from "@nlight/catalog/discounts";
import { linePoints, linePvDeci } from "@nlight/catalog/points";
import { fromCenti, parseQtyUnits, QTY_SCALE } from "@nlight/catalog/qty";
import { type Db, nowIso, tx } from "./connection.ts";
import { validateParkLines } from "./parked-carts.ts";
import { loadCosts } from "./costs.ts";
import { accrueForSale } from "./credits.ts";
import { findMember, memberTier } from "./members.ts";
import type { Role } from "./staff.ts";
import { openShiftFor } from "./shifts.ts";
import {
  allocateProportional,
  FOUNDING_COUPON_DISCOUNT_SATANG,
  FOUNDING_COUPON_MIN_SPEND_SATANG,
  FOUNDING_WAVE_1,
  scalePointsProportionally,
} from "./coupons.ts";

/** What the POS knows about a SKU from the product list at checkout time. */
export type PricedItem = {
  name: string;
  size: string;
  priceSatang: number;
  bv: number;
  pvDeci: number;
  memberCapPct: number;
  boCapPct: number;
  simulationOnly: boolean;
  /** When true, qty may have up to 2 decimal places (grams). */
  allowFractionalQty: boolean;
};

export type CheckoutInput = {
  idempotencyKey: string;
  cashier: { id: number; role: Role };
  /** Reject a new sale if the amount shown at the register is no longer current. */
  expectedTotalSatang?: number;
  /** Internal only: the authenticated split action loads the immutable basket and exact total. */
  itemSplitChild?: { planId: string };
  requireOpenShift?: boolean;
  lines: { sku: string; qty: number }[];
  /** Authoritative price lookup (the shared product list). Client-sent prices are never used. */
  priceOf: (sku: string) => PricedItem | undefined;
  payment: SaleTender;
  customerMemberCode?: string | null;
  sellingMemberCode?: string | null;
  /**
   * Founding Wave 1 coupon: the client only says whether to apply one (and optionally which code).
   * The server decides eligibility and the ฿250 amount; client-sent amounts are never used.
   */
  foundingCoupon?: boolean;
  foundingCouponCode?: string | null;
  /** Test/guard hook: more than 1 coupon on a bill is rejected. */
  foundingCouponCount?: number;
  /** Optional cost map for profit floor; defaults to gitignored costs.local.csv when present. */
  costs?: Map<string, number>;
};

export type SaleTender =
  | { method: "cash" | "transfer"; cashReceivedSatang?: number | null }
  | { method: "card"; terminalConfirmed: boolean; terminalTotalSatang: number }
  | {
    method: "split";
    cashAmountSatang: number;
    transferAmountSatang: number;
    cashReceivedSatang: number;
    transferConfirmed: boolean;
  };

export class SaleError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

const KEY_RE = /^[0-9a-f-]{16,64}$/i;

export const receiptNo = (id: number) => `NL${String(id).padStart(6, "0")}`;

/** Line total in satang from unit satang × centi-qty. */
export const lineTotalSatang = (unitSatang: number, qtyCenti: number) =>
  Math.trunc((unitSatang * qtyCenti) / QTY_SCALE);

/** Points = qty_units × BV (shared with the POS cart preview, so the cart and the receipt always agree). */
export { linePoints, linePvDeci };

/**
 * Records a sale: validates, then in ONE transaction checks the idempotency key, deducts stock
 * (only if enough remains), writes the sale, its lines and stock movements, and credits the selling member.
 * Tier discounts are computed on the server from the buyer's member.tier; the client never sends discount %.
 * Re-submitting the same key returns the original sale instead of creating another.
 */
export function checkout(db: Db, input: CheckoutInput): { saleId: number; receiptNo: string; duplicate: boolean } {
  if (!KEY_RE.test(input.idempotencyKey)) throw new SaleError("คำขอไม่ถูกต้อง", "bad_key");

  const splitChild = db.prepare(`SELECT c.basket, c.total_satang, p.id AS plan_id, p.cashier_id
    FROM pos_item_split_children c JOIN pos_item_split_plans p ON p.id=c.plan_id WHERE c.id=?`)
    .get(input.idempotencyKey) as {basket:string;total_satang:number;plan_id:string;cashier_id:number} | undefined;
  if ((splitChild || input.itemSplitChild) && (!splitChild || splitChild.plan_id !== input.itemSplitChild?.planId
      || splitChild.cashier_id !== input.cashier.id || splitChild.total_satang !== input.expectedTotalSatang
      || (input.payment.method !== "cash" && input.payment.method !== "transfer")
      || input.customerMemberCode?.trim() || input.sellingMemberCode?.trim()
      || JSON.stringify(validateParkLines(input.lines)) !== splitChild.basket))
    throw new SaleError("ต้องชำระบิลย่อยผ่านหน้าแยกบิลโดยใช้รายการและยอดที่บันทึกไว้", "split_child");
  const existing = db.prepare("SELECT id, receipt_no FROM sales WHERE idempotency_key = ?").get(input.idempotencyKey) as
    | { id: number; receipt_no: string }
    | undefined;
  if (existing) return { saleId: existing.id, receiptNo: existing.receipt_no, duplicate: true };

  const pricedBill = priceCheckout(db, input);
  const { total } = pricedBill;

  if (input.expectedTotalSatang !== undefined && input.expectedTotalSatang !== total) {
    throw new SaleError("ยอดชำระเปลี่ยน กรุณาตรวจยอดใหม่ก่อนรับเงิน", "price_changed");
  }

  return recordCheckout(db, input, pricedBill);
}

export type SaleQuoteInput = Pick<
  CheckoutInput,
  "lines" | "priceOf" | "customerMemberCode" | "costs" | "foundingCoupon" | "foundingCouponCode" | "foundingCouponCount"
>;

/**
 * Server quote for the register. `discount` is the member tier discount only; `couponDiscount` is the
 * Founding coupon; `total` is what the customer pays. `bv`/`pvDeci` are the bill points after any coupon.
 */
export function quoteSale(db: Db, input: SaleQuoteInput) {
  const q = priceCheckout(db, input);
  return {
    subtotal: q.subtotal,
    discount: q.memberDiscount,
    couponDiscount: q.couponDiscount,
    couponCode: q.coupon?.code ?? null,
    grossAfterMemberDiscount: q.gross,
    total: q.total,
    bv: q.bv,
    pvDeci: q.pvDeci,
  };
}

function couponRequested(input: SaleQuoteInput) {
  return input.foundingCoupon === true || Boolean(input.foundingCouponCode?.trim())
    || (input.foundingCouponCount !== undefined && input.foundingCouponCount !== 0);
}

type CouponRow = { id: number; code: string; member_id: number; status: string };

/** Finds the coupon to redeem for this buyer, or throws a Thai error. Read-only; redemption happens in the transaction. */
function pickCoupon(db: Db, input: SaleQuoteInput, buyerId: number | null): CouponRow {
  if (input.foundingCouponCount !== undefined && input.foundingCouponCount > 1) {
    throw new SaleError("ใช้คูปอง Founding ได้ไม่เกิน 1 ใบต่อบิล", "coupon_limit");
  }
  if (buyerId === null) throw new SaleError("ต้องระบุสมาชิกผู้ซื้อก่อนใช้คูปอง Founding", "coupon_no_member");
  const code = input.foundingCouponCode?.trim().toUpperCase();
  if (code) {
    const c = db.prepare("SELECT id, code, member_id, status FROM member_coupons WHERE code = ? AND campaign = ?")
      .get(code, FOUNDING_WAVE_1) as CouponRow | undefined;
    if (!c || c.member_id !== buyerId) throw new SaleError("ไม่พบคูปอง Founding นี้ของสมาชิกผู้ซื้อ", "coupon_not_found");
    if (c.status !== "AVAILABLE") throw new SaleError("คูปอง Founding นี้ถูกใช้ไปแล้วหรือถูกยกเลิก", "coupon_used");
    return c;
  }
  const c = db.prepare(
    "SELECT id, code, member_id, status FROM member_coupons WHERE member_id = ? AND campaign = ? AND status = 'AVAILABLE' ORDER BY slot LIMIT 1",
  ).get(buyerId, FOUNDING_WAVE_1) as CouponRow | undefined;
  if (!c) throw new SaleError("สมาชิกนี้ไม่มีคูปอง Founding คงเหลือ", "coupon_none_left");
  return c;
}

function priceCheckout(db: Db, input: SaleQuoteInput) {
  const costs = input.costs ?? loadCosts();

  // Resolve buyer tier before pricing (fail closed → NONE).
  let tier: MemberTier = "NONE";
  if (input.customerMemberCode?.trim()) {
    const m = findMember(db, input.customerMemberCode);
    if (!m || m.status !== "active") throw new SaleError("ไม่พบสมาชิกผู้ซื้อ หรือสมาชิกไม่อยู่ในสถานะใช้งาน", "bad_member");
    tier = memberTier(db, m.id);
  }

  // Merge repeated SKUs and validate quantities.
  const qtyBySku = new Map<string, number>();
  for (const l of input.lines) {
    qtyBySku.set(l.sku, (qtyBySku.get(l.sku) ?? 0) + l.qty);
  }
  if (qtyBySku.size === 0) throw new SaleError("ยังไม่มีสินค้าในตะกร้า", "empty");

  const priced = [...qtyBySku].map(([sku, qtyUnits]) => {
    const item = input.priceOf(sku);
    if (!item) throw new SaleError(`ไม่พบสินค้า ${sku} ในรายการขาย`, "unknown_sku");
    const qtyCenti = parseQtyUnits(qtyUnits, { allowFractional: item.allowFractionalQty || item.simulationOnly });
    if (qtyCenti === null) throw new SaleError(`จำนวนสินค้า ${sku} ไม่ถูกต้อง`, "bad_qty");
    const discountPct = appliedDiscountPct(tier, item.memberCapPct, item.boCapPct);
    if (costs.has(sku)) {
      const listBaht = item.priceSatang / 100;
      if (!profitFloorOk(listBaht, discountPct, costs.get(sku)!, item.bv)) {
        throw new SaleError(`ส่วนลดสำหรับ ${item.name} ทำให้กำไรต่ำกว่าเกณฑ์`, "profit_floor");
      }
    }
    const unitSatang = discountedUnitSatang(item.priceSatang, discountPct);
    const listLine = lineTotalSatang(item.priceSatang, qtyCenti);
    const lineTotal = lineTotalSatang(unitSatang, qtyCenti);
    const discountSatang = listLine - lineTotal;
    const points = linePoints(item.bv, qtyCenti);
    const pvLine = linePvDeci(item.pvDeci, qtyCenti);
    return {
      sku,
      qtyCenti,
      ...item,
      discountPct,
      unitSatang,
      listLine,
      lineTotal,
      discountSatang,
      points,
      pvLine,
      couponShare: 0,
    };
  });

  const subtotal = priced.reduce((a, l) => a + l.listLine, 0);
  const memberDiscount = priced.reduce((a, l) => a + l.discountSatang, 0);
  const gross = subtotal - memberDiscount;

  let coupon: CouponRow | null = null;
  let couponDiscount = 0;
  if (couponRequested(input)) {
    let buyerId: number | null = null;
    if (input.customerMemberCode?.trim()) {
      const m = findMember(db, input.customerMemberCode);
      buyerId = m && m.status === "active" ? m.id : null;
    }
    coupon = pickCoupon(db, input, buyerId);
    if (gross < FOUNDING_COUPON_MIN_SPEND_SATANG) {
      throw new SaleError("คูปอง Founding ใช้ได้เมื่อยอดหลังหักส่วนลดสมาชิกตั้งแต่ ฿1,000 ขึ้นไป", "coupon_min_spend");
    }
    couponDiscount = Math.min(FOUNDING_COUPON_DISCOUNT_SATANG, gross);
    const net = gross - couponDiscount;
    // BV/PV shrink by netPaid / grossAfterMemberDiscount across the whole bill (half-up, largest remainder).
    const bvScaled = scalePointsProportionally(priced.map((l) => l.points), net, gross);
    const pvScaled = scalePointsProportionally(priced.map((l) => l.pvLine), net, gross);
    const shares = allocateProportional(priced.map((l) => l.lineTotal), couponDiscount);
    priced.forEach((l, i) => {
      l.points = bvScaled[i];
      l.pvLine = pvScaled[i];
      l.couponShare = shares[i];
    });
  }

  const discount = memberDiscount + couponDiscount;
  const total = subtotal - discount;
  const bv = priced.reduce((a, l) => a + l.points, 0);
  const pvDeci = priced.reduce((a, l) => a + l.pvLine, 0);
  return { priced, subtotal, discount, memberDiscount, couponDiscount, coupon, gross, total, bv, pvDeci };
}

function recordCheckout(db: Db, input: CheckoutInput, { priced, subtotal, discount, total, coupon, couponDiscount }: ReturnType<typeof priceCheckout>) {
  const { payment } = input;
  const { method } = payment;
  if (method !== "cash" && method !== "transfer" && method !== "split" && method !== "card") {
    throw new SaleError("วิธีชำระเงินไม่ถูกต้อง", "bad_payment");
  }
  let cashReceived: number | null = null;
  let cashAmount: number | null = null;
  let splitTransfer: number | null = null;
  if (method === "card") {
    if (payment.terminalConfirmed !== true) throw new SaleError("กรุณายืนยันว่าเครื่องรูดบัตรอนุมัติยอดนี้แล้ว", "card_unconfirmed");
    if (!Number.isSafeInteger(payment.terminalTotalSatang) || total <= 0 || payment.terminalTotalSatang !== total) {
      throw new SaleError("ยอดที่เครื่องรูดบัตรไม่ตรงกับยอดสุทธิ กรุณาตรวจสอบก่อนบันทึก", "card_amount");
    }
  } else if (method === "split") {
    const cash = payment.cashAmountSatang;
    const transfer = payment.transferAmountSatang;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(cash) || !Number.isSafeInteger(transfer)
        || cash <= 0 || transfer <= 0 || transfer >= total || cash !== total - transfer) {
      throw new SaleError("ยอดเงินสดและยอดโอนต้องรวมเท่ากับยอดสุทธิพอดี", "split_balance");
    }
    if (payment.transferConfirmed !== true) throw new SaleError("กรุณาตรวจสอบและยืนยันยอดโอนจริงก่อน", "split_transfer_unconfirmed");
    cashReceived = payment.cashReceivedSatang;
    cashAmount = cash;
    splitTransfer = transfer;
  } else if (method === "cash") {
    cashReceived = payment.cashReceivedSatang ?? total;
    cashAmount = total;
  }
  if (cashAmount !== null && (cashReceived === null || !Number.isSafeInteger(cashReceived) || cashReceived < cashAmount)) {
    throw new SaleError("จำนวนเงินสดที่รับไม่พอ", "short_cash");
  }

  // Manager role still required for elevated POS actions; tier discounts apply for any cashier.
  void input.cashier.role;

  try {
    return tx(db, () => {
      if (db.prepare("SELECT 1 FROM pos_item_split_plans WHERE id = ?").get(input.idempotencyKey))
        throw new SaleError("บิลนี้ถูกแยกแล้ว กรุณาชำระจากหน้าแยกบิล", "split_parent");
      if (coupon && (input.itemSplitChild || db.prepare("SELECT 1 FROM pos_item_split_children WHERE id = ?").get(input.idempotencyKey)))
        throw new SaleError("บิลย่อยจากการแยกบิลใช้คูปอง Founding ไม่ได้", "coupon_split_child");
      if (input.itemSplitChild && !db.prepare(`SELECT 1 FROM pos_item_split_children c
        JOIN pos_item_split_plans p ON p.id = c.plan_id
        WHERE c.id = ? AND p.id = ? AND p.cashier_id = ?`).get(input.idempotencyKey,input.itemSplitChild.planId,input.cashier.id))
        throw new SaleError("ไม่พบบิลย่อยของแคชเชียร์นี้", "split_child");
      // A parked cart's old attempt key may not be used at another till.
      if (db.prepare("SELECT 1 FROM parked_carts WHERE id = ?").get(input.idempotencyKey))
        throw new SaleError("บิลนี้ถูกพักแล้ว เปิดบิลจากรายการบิลพักก่อนรับเงิน", "cart_parked");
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

      const shift = openShiftFor(db, input.cashier.id);
      if (!shift && input.requireOpenShift) throw new SaleError("กรุณาเปิดกะก่อนขาย", "shift_required");
      const at = nowIso();
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO sales (idempotency_key, cashier_user_id, customer_member_id, selling_member_id, subtotal_satang,
             discount_satang, total_satang, payment_method, cash_received_satang, change_satang, created_at, pos_shift_id, split_transfer_satang)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(input.idempotencyKey, input.cashier.id, customerId, sellerId, subtotal, discount, total, method === "split" ? "cash" : method, cashReceived,
          cashReceived === null || cashAmount === null ? null : cashReceived - cashAmount, at, shift?.id ?? null, splitTransfer);
      const saleId = Number(lastInsertRowid);
      const no = receiptNo(saleId);
      db.prepare("UPDATE sales SET receipt_no = ? WHERE id = ?").run(no, saleId);

      if (coupon) {
        // Re-check inside the write transaction: the coupon must still belong to this buyer and be unused.
        if (customerId === null || coupon.member_id !== customerId) {
          throw new SaleError("คูปอง Founding ต้องเป็นของสมาชิกผู้ซื้อ", "coupon_not_found");
        }
        const claimed = db.prepare(
          `UPDATE member_coupons SET status = 'REDEEMED', sale_id = ?, redeemed_at = ?
           WHERE id = ? AND member_id = ? AND status = 'AVAILABLE'`,
        ).run(saleId, at, coupon.id, customerId);
        if (claimed.changes !== 1) throw new SaleError("คูปอง Founding นี้ถูกใช้ไปแล้ว", "coupon_used");
        db.prepare("UPDATE sales SET coupon_code = ?, coupon_discount_satang = ? WHERE id = ?").run(coupon.code, couponDiscount, saleId);
      }

      const takeStock = db.prepare("UPDATE stock SET qty = qty - ? WHERE sku = ? AND qty >= ?");
      const insLine = db.prepare(
        `INSERT INTO sale_lines (
           sale_id, line_no, sku, name, size, list_price_satang, unit_price_satang, qty,
           discount_pct, discount_satang, line_total_satang, bv, pv_deci, points, simulation,
           coupon_discount_satang, pv_earned_deci
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insMove = db.prepare(
        "INSERT INTO stock_movements (sku, delta, reason, sale_line_id, user_id, created_at) VALUES (?, ?, 'sale', ?, ?, ?)",
      );
      priced.forEach((l, i) => {
        if (takeStock.run(l.qtyCenti, l.sku, l.qtyCenti).changes === 0) {
          const leftCenti = (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(l.sku) as { qty: number } | undefined)?.qty ?? 0;
          throw new SaleError(
            `สินค้า "${l.name}" เหลือในสต็อก ${fromCenti(leftCenti)} ไม่พอสำหรับ ${fromCenti(l.qtyCenti)}`,
            "out_of_stock",
          );
        }
        const line = insLine.run(
          saleId, i + 1, l.sku, l.name, l.size, l.priceSatang, l.unitSatang, l.qtyCenti,
          l.discountPct, l.discountSatang, l.lineTotal, l.bv, l.pvDeci, l.points, l.simulationOnly ? 1 : 0,
          l.couponShare, l.pvLine,
        );
        insMove.run(l.sku, -l.qtyCenti, Number(line.lastInsertRowid), input.cashier.id, at);
      });

      if (sellerId !== null) accrueForSale(db, saleId, sellerId, at);
      return { saleId, receiptNo: no, duplicate: false };
    });
  } catch (e) {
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
  payment_method: "cash" | "transfer" | "split" | "card"; split_transfer_satang: number | null; cash_received_satang: number | null; change_satang: number | null;
  coupon_code: string | null; coupon_discount_satang: number;
  voided_at: string | null; voided_by_name: string | null; void_reason: string | null;
  cashier_name: string; customer_code: string | null; seller_code: string | null; seller_name: string | null;
  lines: {
    id: number; line_no: number; sku: string; name: string; size: string;
    list_price_satang: number; unit_price_satang: number; qty: number;
    discount_pct: number; discount_satang: number; line_total_satang: number; coupon_discount_satang: number;
    bv: number; pv_deci: number; points: number; simulation: number; returned_qty: number;
  }[];
  returns: { id: number; return_no: string; created_at: string; refund_total_satang: number; handled_by: string; reason: string }[];
};

export function getSale(db: Db, receipt: string): SaleDetail | null {
  const sale = db
    .prepare(
      `SELECT s.id, s.receipt_no, s.created_at, s.subtotal_satang, s.discount_satang, s.total_satang, CASE WHEN s.split_transfer_satang IS NOT NULL THEN 'split' ELSE s.payment_method END AS payment_method,
              s.split_transfer_satang, s.cash_received_satang, s.change_satang, s.coupon_code, s.coupon_discount_satang,
              s.voided_at, vu.display_name AS voided_by_name, s.void_reason, u.display_name AS cashier_name,
              c.member_code AS customer_code, m.member_code AS seller_code, m.display_name AS seller_name
       FROM sales s JOIN users u ON u.id = s.cashier_user_id
       LEFT JOIN users vu ON vu.id = s.voided_by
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
