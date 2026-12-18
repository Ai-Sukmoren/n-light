import { parseQtyUnits } from "@nlight/catalog/qty";
import { tx, type Db } from "./connection.ts";

export type ParkLine = { sku: string; qty: number };
type ParkRow = { id: string; basket: string; created_ms: number; claimant: string | null };
export const parkIdValid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const PARK_TTL = 24 * 60 * 60 * 1000;
const MAX_CARTS = 25;
const SKU = /^[A-Za-z0-9_.-]{1,64}$/;

export function validateParkLines(raw: unknown, canSell?: (sku: string) => { allowFractionalQty: boolean } | undefined): ParkLine[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 80) return null;
  const out: ParkLine[] = [], seen = new Set<string>();
  for (const l of raw) {
    if (!l || typeof l.sku !== "string" || !SKU.test(l.sku) || typeof l.qty !== "number") return null;
    const sku = l.sku.trim().toUpperCase();
    if (seen.has(sku)) return null;
    const item = canSell?.(sku);
    if (canSell && !item) return null;
    if (parseQtyUnits(l.qty, { allowFractional: item?.allowFractionalQty ?? true }) === null) return null;
    seen.add(sku);
    out.push({ sku, qty: l.qty });
  }
  return out;
}

export function parkCart(db: Db, { owner, id, lines, now = Date.now() }: { owner: number; id: string; lines: ParkLine[]; now?: number }) {
  if (!parkIdValid(id)) return "invalid" as const;
  const canonical = validateParkLines(lines);
  if (!canonical) return "invalid" as const;
  const basket = JSON.stringify(canonical);
  return tx(db, () => {
    // Unclaimed tickets expire in a day. A spent key remains blocked for 7 days (local drafts live for 12 hours).
    db.prepare("DELETE FROM parked_carts WHERE created_ms < ?").run(now - 7 * PARK_TTL);
    const existing = db.prepare("SELECT basket, claimant FROM parked_carts WHERE id = ? AND owner_id = ?").get(id, owner) as Pick<ParkRow, "basket" | "claimant"> | undefined;
    if (existing) return existing.basket === basket || existing.claimant !== null ? "parked" as const : "invalid" as const;
    if (db.prepare("SELECT 1 FROM pos_item_split_plans WHERE id = ?").get(id)) return "invalid" as const;
    if (db.prepare("SELECT 1 FROM sales WHERE idempotency_key = ?").get(id)) return "already_sold" as const;
    const count = db.prepare("SELECT COUNT(*) AS n FROM parked_carts WHERE owner_id = ? AND claimant IS NULL AND created_ms >= ?").get(owner, now - PARK_TTL) as { n: number };
    if (count.n >= MAX_CARTS) return "full" as const;
    const result = db.prepare("INSERT OR IGNORE INTO parked_carts (id, owner_id, basket, created_ms) VALUES (?, ?, ?, ?)").run(id, owner, basket, now);
    return result.changes === 1 ? "parked" as const : "invalid" as const;
  });
}

export function listParkedCarts(db: Db, owner: number, now = Date.now()) {
  return (db.prepare("SELECT id, basket, created_ms FROM parked_carts WHERE owner_id = ? AND claimant IS NULL AND created_ms >= ? ORDER BY created_ms DESC LIMIT ?")
    .all(owner, now - PARK_TTL, MAX_CARTS) as Pick<ParkRow, "id" | "basket" | "created_ms">[])
    .map((r) => ({ id: r.id, lineCount: (JSON.parse(r.basket) as ParkLine[]).length, createdMs: r.created_ms }));
}

export function claimParkedCart(db: Db, { owner, id, claimant, canSell, now = Date.now() }: {
  owner: number; id: string; claimant: string; canSell: Parameters<typeof validateParkLines>[1]; now?: number;
}): { ok: true; lines: ParkLine[] } | { ok: false; reason: "unavailable" | "catalog" } {
  if (!parkIdValid(id) || !parkIdValid(claimant)) return { ok: false, reason: "unavailable" };
  return tx(db, () => {
    const row = db.prepare("SELECT id, basket, created_ms, claimant FROM parked_carts WHERE id = ? AND owner_id = ? AND created_ms >= ?")
      .get(id, owner, now - PARK_TTL) as ParkRow | undefined;
    if (!row || (row.claimant && row.claimant !== claimant)) return { ok: false, reason: "unavailable" };
    const lines = validateParkLines(JSON.parse(row.basket), canSell);
    if (!lines) return { ok: false, reason: "catalog" };
    if (!row.claimant) db.prepare("UPDATE parked_carts SET claimant = ? WHERE id = ?").run(claimant, id);
    return { ok: true, lines };
  });
}
