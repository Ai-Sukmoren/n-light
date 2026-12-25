// npm run db:backup:daily
//   [--retention-days <n>]   default BACKUP_RETENTION_DAYS or 30
//   [--dir <folder>]         default NLIGHT_BACKUP_DIR or <folder of the database>/backups
// Database: NLIGHT_DB or <repo>/data/nlight.db. Safe while the POS is running.
// Exit code 0 = backup written and verified; 1 = failed (nothing pruned).
import { existsSync } from "node:fs";
import path from "node:path";
import { openDb } from "../src/connection.ts";
import { parseRetentionDays, runDailyBackup } from "./daily-backup-lib.ts";

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const i = argv.findIndex((a) => a === name || a.startsWith(`${name}=`));
  if (i < 0) return undefined;
  const a = argv[i];
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : argv[i + 1];
}

try {
  const source = path.resolve(process.env.NLIGHT_DB ?? path.join(import.meta.dirname, "../../../data/nlight.db"));
  if (!existsSync(source)) throw new Error(`ไม่พบฐานข้อมูล ${source}`);
  const retentionDays = parseRetentionDays(arg("--retention-days") ?? process.env.BACKUP_RETENTION_DAYS);
  const backupDir = path.resolve(arg("--dir") ?? process.env.NLIGHT_BACKUP_DIR ?? path.join(path.dirname(source), "backups"));
  const db = openDb(source);
  try {
    const r = runDailyBackup(db, backupDir, { retentionDays });
    console.log(`สำรองข้อมูลรายวันแล้ว (integrity_check = ok): ${r.file}`);
    console.log(`เก็บย้อนหลัง ${retentionDays} วัน — ลบไฟล์เก่า ${r.pruned.length} ไฟล์, เหลือไฟล์สำรองรายวัน ${r.kept} ไฟล์`);
    for (const p of r.pruned) console.log(`  ลบ: ${p}`);
  } finally {
    db.close();
  }
} catch (e) {
  console.error(`สำรองข้อมูลรายวันไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
