/**
 * Seeds initial stock from data/bcl-products.csv (column stockQty) via receiveStock (not Excel).
 * Idempotent per SKU: a SKU that already has stock > 0 is skipped.
 *
 * Usage (from repo root):
 *   npm run db:seed-bcl-stock
 *   npm run db:seed-bcl-stock -- path/to/bcl-products.csv
 *   NLIGHT_BCL_CSV=path/to/bcl-products.csv npm run db:seed-bcl-stock
 *
 * Stock movements need a staff user for the audit trail:
 *   - NLIGHT_SEED_USER=<username>  use an existing staff account (password unchanged), or
 *   - SEED_MANAGER_PASSWORD=...   create the "seed" manager account if it does not exist yet.
 * There is no default password.
 */
import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb, migrate, receiveStock, upsertStaffUser } from "../src/index.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const csvArg = process.argv.slice(2).find((a) => !a.startsWith("-"));
const file = path.resolve(csvArg ?? process.env.NLIGHT_BCL_CSV ?? path.join(repoRoot, "data/bcl-products.csv"));
if (!existsSync(file)) {
  console.error(`ไม่พบไฟล์ ${file}\nใช้: npm run db:seed-bcl-stock -- <bcl-products.csv>`);
  process.exit(1);
}

async function readCsv(src: string) {
  const rows: Record<string, string>[] = [];
  let headers: string[] = [];
  const rl = createInterface({ input: createReadStream(src, "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const cols = line.split(",");
    if (!headers.length) {
      headers = cols.map((h) => h.trim());
      continue;
    }
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = (cols[i] ?? "").trim()));
    rows.push(row);
  }
  return rows;
}

const rows = await readCsv(file);
const db = openDb();
migrate(db);

function findUser(username: string): number | undefined {
  return (db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number } | undefined)?.id;
}

let userId: number | undefined;
const existingUsername = process.env.NLIGHT_SEED_USER?.trim();
if (existingUsername) {
  userId = findUser(existingUsername);
  if (userId === undefined) {
    console.error(`ไม่พบผู้ใช้พนักงาน "${existingUsername}" — สร้างด้วย npm run user:add ก่อน`);
    process.exit(1);
  }
} else {
  userId = findUser("seed");
  if (userId === undefined) {
    const password = process.env.SEED_MANAGER_PASSWORD;
    if (!password) {
      console.error(
        "ต้องระบุผู้ใช้สำหรับบันทึกการรับสต็อก: ตั้ง NLIGHT_SEED_USER=<ชื่อผู้ใช้พนักงานที่มีอยู่> " +
          "หรือ SEED_MANAGER_PASSWORD=<รหัสผ่านอย่างน้อย 8 ตัว> เพื่อสร้างบัญชี seed",
      );
      process.exit(1);
    }
    upsertStaffUser(db, { username: "seed", displayName: "ระบบนำเข้า", role: "manager", password });
    userId = findUser("seed")!;
  }
}

let n = 0;
for (const r of rows) {
  const qty = Number(r.stockQty);
  if (!r.sku || !Number.isFinite(qty) || qty <= 0) continue;
  const cur = (db.prepare("SELECT qty FROM stock WHERE sku = ?").get(r.sku) as { qty: number } | undefined)?.qty ?? 0;
  if (cur > 0) continue;
  receiveStock(db, r.sku, qty, userId, `BCL seed ${path.basename(file)}`, { allowFractional: r.unit === "gram" });
  n++;
}
console.log(`Seeded stock for ${n} SKUs from ${file}`);
db.close();
