// Applies pending schema migrations. Takes a backup first when the database already has data.
import { existsSync } from "node:fs";
import { dbPath, openDb } from "../src/connection.ts";
import { migrate, pendingMigrations } from "../src/migrations.ts";
import { backupTo, defaultBackupFile } from "./backup-lib.ts";

const file = dbPath();
const existed = existsSync(file);
const db = openDb(file);
const pending = pendingMigrations(db);
if (pending.length === 0) {
  console.log(`ฐานข้อมูลเป็นเวอร์ชันล่าสุดแล้ว (${file})`);
} else {
  if (existed) {
    const out = defaultBackupFile("pre-migrate");
    backupTo(db, out);
    console.log(`สำรองข้อมูลก่อนอัปเกรด: ${out}`);
  }
  const applied = migrate(db);
  console.log(`อัปเกรดฐานข้อมูลแล้ว: ${applied.join(", ")} (${file})`);
}
db.close();
