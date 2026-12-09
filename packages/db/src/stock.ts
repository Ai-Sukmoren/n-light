import { type Db, nowIso, tx } from "./connection.ts";

export function stockLevels(db: Db) {
  return new Map((db.prepare("SELECT sku, qty FROM stock").all() as { sku: string; qty: number }[]).map((r) => [r.sku, r.qty]));
}

/** Goods received from a supplier. */
export function receiveStock(db: Db, sku: string, qty: number, userId: number, note?: string) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new Error("จำนวนรับเข้าต้องเป็นจำนวนเต็มบวก");
  tx(db, () => {
    db.prepare("INSERT INTO stock (sku, qty) VALUES (?, ?) ON CONFLICT (sku) DO UPDATE SET qty = qty + excluded.qty").run(sku, qty);
    db.prepare("INSERT INTO stock_movements (sku, delta, reason, user_id, note, created_at) VALUES (?, ?, 'receive', ?, ?, ?)")
      .run(sku, qty, userId, note?.trim() || null, nowIso());
  });
}

/** Stock count correction to an exact figure; the difference is recorded as a movement. */
export function setCountedStock(db: Db, sku: string, counted: number, userId: number, note: string) {
  if (!Number.isInteger(counted) || counted < 0) throw new Error("จำนวนที่นับได้ต้องเป็นจำนวนเต็มตั้งแต่ 0");
  if (!note.trim()) throw new Error("กรุณาระบุหมายเหตุการปรับยอด");
  tx(db, () => {
    const cur = (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(sku) as { qty: number } | undefined)?.qty ?? 0;
    if (cur === counted) return;
    db.prepare("INSERT INTO stock (sku, qty) VALUES (?, ?) ON CONFLICT (sku) DO UPDATE SET qty = excluded.qty").run(sku, counted);
    db.prepare("INSERT INTO stock_movements (sku, delta, reason, user_id, note, created_at) VALUES (?, ?, 'count', ?, ?, ?)")
      .run(sku, counted - cur, userId, note.trim(), nowIso());
  });
}

export function movementsFor(db: Db, sku: string, limit = 50) {
  return db
    .prepare(
      `SELECT m.created_at, m.delta, m.reason, m.note, u.display_name AS by_name,
              s.receipt_no, r.return_no
       FROM stock_movements m JOIN users u ON u.id = m.user_id
       LEFT JOIN sale_lines sl ON sl.id = m.sale_line_id LEFT JOIN sales s ON s.id = sl.sale_id
       LEFT JOIN return_lines rl ON rl.id = m.return_line_id LEFT JOIN returns r ON r.id = rl.return_id
       WHERE m.sku = ? ORDER BY m.id DESC LIMIT ?`,
    )
    .all(sku, limit) as { created_at: string; delta: number; reason: string; note: string | null; by_name: string; receipt_no: string | null; return_no: string | null }[];
}
