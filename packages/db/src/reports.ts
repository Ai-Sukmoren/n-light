import type { Db } from "./connection.ts";

/** UTC bounds of a Bangkok calendar day (UTC+7, no daylight saving). */
export function bangkokDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("date must be YYYY-MM-DD");
  const start = new Date(`${date}T00:00:00+07:00`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86400_000).toISOString() };
}

export function todayInBangkok() {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Manager's daily summary: active (non-voided) sales, returns processed that day, voids, and net. */
export function dailySummary(db: Db, date: string) {
  const { from, to } = bangkokDay(date);
  const s = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(subtotal_satang),0) AS gross, COALESCE(SUM(discount_satang),0) AS discount,
              COALESCE(SUM(total_satang),0) AS total,
              COALESCE(SUM(CASE WHEN payment_method='cash' THEN total_satang - COALESCE(split_transfer_satang, 0) END),0) AS cash,
              COALESCE(SUM(CASE WHEN payment_method='transfer' THEN total_satang ELSE COALESCE(split_transfer_satang, 0) END),0) AS transfer,
              COALESCE(SUM(CASE WHEN payment_method='card' THEN total_satang END),0) AS card,
              COALESCE((SELECT SUM(qty) FROM sale_lines l JOIN sales x ON x.id = l.sale_id WHERE x.created_at >= ? AND x.created_at < ? AND x.voided_at IS NULL),0) / 100.0 AS units
       FROM sales WHERE created_at >= ? AND created_at < ? AND voided_at IS NULL`,
    )
    .get(from, to, from, to) as { count: number; gross: number; discount: number; total: number; cash: number; transfer: number; card: number; units: number };
  const r = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(refund_total_satang),0) AS refunds,
              COALESCE(SUM(CASE WHEN refund_method='cash' THEN refund_total_satang END),0) AS cash,
              COALESCE(SUM(CASE WHEN refund_method='transfer' THEN refund_total_satang END),0) AS transfer,
              COALESCE(SUM(CASE WHEN refund_method='card' THEN refund_total_satang END),0) AS card,
              COALESCE((SELECT SUM(qty) FROM return_lines rl JOIN returns x ON x.id = rl.return_id WHERE x.created_at >= ? AND x.created_at < ?),0) / 100.0 AS units
       FROM returns WHERE created_at >= ? AND created_at < ?`,
    )
    .get(from, to, from, to) as { count: number; refunds: number; cash: number; transfer: number; card: number; units: number };
  const v = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total_satang),0) AS total
       FROM sales WHERE created_at >= ? AND created_at < ? AND voided_at IS NOT NULL`,
    )
    .get(from, to) as { count: number; total: number };
  const sales = db
    .prepare(
      `SELECT s.receipt_no, s.created_at, s.total_satang, CASE WHEN s.split_transfer_satang IS NOT NULL THEN 'split' ELSE s.payment_method END AS payment_method,
              s.voided_at, u.display_name AS cashier, m.member_code AS seller_code
       FROM sales s JOIN users u ON u.id = s.cashier_user_id LEFT JOIN members m ON m.id = s.selling_member_id
       WHERE s.created_at >= ? AND s.created_at < ? ORDER BY s.id`,
    )
    .all(from, to) as { receipt_no: string; created_at: string; total_satang: number; payment_method: string; voided_at: string | null; cashier: string; seller_code: string | null }[];
  const returns = db
    .prepare(
      `SELECT r.return_no, x.receipt_no, r.created_at, r.refund_total_satang, u.display_name AS handled_by
       FROM returns r JOIN sales x ON x.id = r.sale_id JOIN users u ON u.id = r.handled_by_user_id
       WHERE r.created_at >= ? AND r.created_at < ? ORDER BY r.id`,
    )
    .all(from, to) as { return_no: string; receipt_no: string; created_at: string; refund_total_satang: number; handled_by: string }[];
  return {
    date,
    sales: s,
    returns: r,
    voids: v,
    netSatang: s.total - r.refunds,
    cashInDrawerSatang: s.cash - r.cash,
    saleList: sales,
    returnList: returns,
  };
}

/** Attributed sales per selling member, with credit status (for managers). */
export function memberAttribution(db: Db) {
  return db
    .prepare(
      `SELECT m.member_code, m.display_name,
              COALESCE(SUM(c.basis_satang),0) AS net_basis,
              COALESCE(SUM(c.amount_satang),0) AS credit,
              SUM(c.status = 'awaiting_rules') AS awaiting
       FROM members m JOIN member_credits c ON c.member_id = m.id GROUP BY m.id ORDER BY m.member_code`,
    )
    .all() as { member_code: string; display_name: string; net_basis: number; credit: number; awaiting: number }[];
}
