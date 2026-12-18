import { randomUUID } from "node:crypto";
import { parkIdValid, validateParkLines, type ParkLine } from "./parked-carts.ts";
import { tx, nowIso, type Db } from "./connection.ts";
import { quoteSale, type PricedItem } from "./sales.ts";

export class SplitPlanError extends Error {}
type Child = { id: string; ordinal: number; basket: string; total_satang: number; receipt_no: string | null; paid_satang: number | null };
type ProductLookup = (sku: string) => PricedItem | undefined;

export function allocateWholeLines(raw: unknown, allocation: unknown, priceOf: ProductLookup): ParkLine[][] {
  const eligible = (sku: string) => {
    const product = priceOf(sku);
    return product && !product.simulationOnly ? product : undefined;
  };
  const lines = validateParkLines(raw, eligible);
  if (!lines || lines.length < 2 || !Array.isArray(allocation) || allocation.length !== lines.length ||
      allocation.some((slot) => !Number.isInteger(slot) || slot < 0 || slot > 9)) {
    throw new SplitPlanError("แยกได้เฉพาะรายการสินค้าปกติเต็มบรรทัด และต้องมีอย่างน้อย 2 รายการ");
  }
  const supplied = new Set<number>(allocation as number[]);
  if (supplied.size < 2 || Math.max(...supplied) !== supplied.size - 1) {
    throw new SplitPlanError("ต้องมีสินค้าในทุกบิลย่อย 2–10 บิล");
  }
  return Array.from({ length: supplied.size }, (_, slot) => lines.filter((_, index) => allocation[index] === slot));
}

export function createItemSplit(db: Db, input: { staffId: number; id: string; lines: unknown; groups: unknown; priceOf: ProductLookup }) {
  if (!parkIdValid(input.id)) throw new SplitPlanError("รหัสบิลไม่ถูกต้อง");
  return tx(db, () => {
    if (db.prepare("SELECT 1 FROM pos_item_split_plans WHERE id = ? AND cashier_id = ?").get(input.id, input.staffId)) return input.id;
    if (db.prepare("SELECT 1 FROM sales WHERE idempotency_key = ?").get(input.id) ||
        db.prepare("SELECT 1 FROM parked_carts WHERE id = ?").get(input.id) ||
        db.prepare("SELECT 1 FROM pos_item_split_children WHERE id = ?").get(input.id)) {
      throw new SplitPlanError("บิลถูกชำระ พักไว้ หรือเป็นบิลย่อยแล้ว");
    }
    const open = db.prepare(`SELECT COUNT(*) AS n FROM pos_item_split_plans p WHERE cashier_id = ? AND EXISTS (
      SELECT 1 FROM pos_item_split_children c LEFT JOIN sales s ON s.idempotency_key = c.id
      WHERE c.plan_id = p.id AND s.id IS NULL)`).get(input.staffId) as {n:number};
    if (open.n >= 25) throw new SplitPlanError("มีแผนแยกบิลที่ยังไม่เสร็จครบ 25 แผน");
    const groups = allocateWholeLines(input.lines, input.groups, input.priceOf);
    const prices = groups.map((lines) => quoteSale(db,{ lines, priceOf: input.priceOf }).total);
    const total = quoteSale(db,{ lines: groups.flat(), priceOf: input.priceOf }).total;
    if (prices.some((price) => price <= 0 || !Number.isSafeInteger(price)) || prices.reduce((sum, price) => sum + price, 0) !== total) {
      throw new SplitPlanError("ยอดบิลย่อยต้องมากกว่าศูนย์และรวมเท่ากับบิลเดิม");
    }
    db.prepare("INSERT INTO pos_item_split_plans(id,cashier_id,created_at) VALUES(?,?,?)").run(input.id,input.staffId,nowIso());
    const insert = db.prepare("INSERT INTO pos_item_split_children(id,plan_id,ordinal,basket,total_satang) VALUES(?,?,?,?,?)");
    groups.forEach((lines,i) => insert.run(randomUUID(),input.id,i+1,JSON.stringify(lines),prices[i]));
    return input.id;
  });
}

export function ownSplitPlans(db: Db, staffId: number) {
  return db.prepare(`SELECT p.id, p.created_at, COUNT(c.id) AS total, COUNT(s.id) AS paid
    FROM pos_item_split_plans p JOIN pos_item_split_children c ON c.plan_id = p.id
    LEFT JOIN sales s ON s.idempotency_key = c.id WHERE p.cashier_id = ?
    GROUP BY p.id ORDER BY p.created_at DESC LIMIT 50`).all(staffId) as {id:string;created_at:string;total:number;paid:number}[];
}

const childSelect = `SELECT c.*, s.receipt_no, s.total_satang AS paid_satang FROM pos_item_split_plans p
  JOIN pos_item_split_children c ON c.plan_id = p.id LEFT JOIN sales s ON s.idempotency_key = c.id
  WHERE p.cashier_id = ? AND p.id = ?`;
function decodeChild(row: Child) {
  return { key: row.id, ordinal: row.ordinal, lines: JSON.parse(row.basket) as ParkLine[], total: row.paid_satang ?? row.total_satang, receipt: row.receipt_no };
}
export function ownSplitChildren(db: Db, staffId: number, id: string) {
  if (!parkIdValid(id)) return [];
  return (db.prepare(childSelect + " ORDER BY c.ordinal").all(staffId,id) as Child[]).map(decodeChild);
}
export function ownSplitChild(db: Db, staffId: number, id: string, ordinal: number) {
  if (!parkIdValid(id) || !Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10) return null;
  const row=db.prepare(childSelect + " AND c.ordinal = ?").get(staffId,id,ordinal) as Child | undefined;
  return row ? decodeChild(row) : null;
}
