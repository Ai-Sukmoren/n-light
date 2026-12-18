import path from "node:path";
import { statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type StockRow = { sku: string; centiQty: number };
export type BroccoliStock =
  | { status: "disabled" | "unavailable" }
  | { status: "ready"; rows: StockRow[]; observedAt: string; lastMovementAt: string | null };

/** A POS-only read of two inventory tables. Never use the normal write/migrate DB opener here. */
export function readBroccoliStock(file = process.env.NLIGHT_BROCCOLI_STOCK_DB): BroccoliStock {
  if (!file?.trim()) return { status: "disabled" };
  if (!path.isAbsolute(file)) return { status: "unavailable" };

  let source: DatabaseSync | undefined;
  try {
    if (!statSync(file).isFile()) return { status: "unavailable" };
    source = new DatabaseSync(file, { readOnly: true, timeout: 1000 });
    source.exec("PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; BEGIN;");
    // Broccoli marks movements with an operation column. N-Light's own DB does not.
    const columns = source.prepare("PRAGMA table_info(stock_movements)").all();
    if (!columns.some((column) => column.name === "operation")) return { status: "unavailable" };
    const rows: StockRow[] = [];
    for (const { sku, qty } of source.prepare("SELECT sku, qty FROM stock ORDER BY sku").all()) {
      if (typeof sku !== "string" || !sku.trim() || typeof qty !== "number" || !Number.isSafeInteger(qty) || qty < 0) {
        return { status: "unavailable" };
      }
      rows.push({ sku, centiQty: qty });
    }
    const value = source.prepare("SELECT MAX(created_at) AS last FROM stock_movements").get()?.last;
    const movement = typeof value === "string" ? Date.parse(value) : NaN;
    return {
      status: "ready", rows, observedAt: new Date().toISOString(),
      lastMovementAt: Number.isFinite(movement) ? new Date(movement).toISOString() : null,
    };
  } catch {
    // Do not display or log paths, database text, or stale balances.
    return { status: "unavailable" };
  } finally {
    source?.close();
  }
}
