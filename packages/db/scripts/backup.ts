// npm run db:backup                  → data/backups/nlight-<เวลา>-backup.db
// npm run db:backup -- <ไฟล์ปลายทาง>
import { existsSync } from "node:fs";
import { dbPath, openDb } from "../src/connection.ts";
import { backupTo, defaultBackupFile } from "./backup-lib.ts";

if (!existsSync(dbPath())) {
  console.error(`ไม่พบฐานข้อมูล ${dbPath()}`);
  process.exit(1);
}
const out = process.argv[2] ?? defaultBackupFile();
const db = openDb();
backupTo(db, out);
db.close();
console.log(`สำรองข้อมูลแล้ว: ${out}`);
