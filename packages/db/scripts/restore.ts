// npm run db:restore -- <ไฟล์สำรอง>
// Stop the POS and storefront first. The current database is kept as *.before-restore-<time>.db.
import { copyFileSync, existsSync, renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dbPath } from "../src/connection.ts";
import { pendingMigrations } from "../src/migrations.ts";

const src = process.argv[2];
if (!src || !existsSync(src)) {
  console.error("ระบุไฟล์สำรองที่มีอยู่จริง เช่น npm run db:restore -- data/backups/nlight-....db");
  process.exit(1);
}
const check = new DatabaseSync(src, { readOnly: true });
const ok = (check.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
check.close();
if (ok !== "ok") {
  console.error(`ไฟล์สำรองเสียหาย: ${ok}`);
  process.exit(1);
}
const target = dbPath();
if (existsSync(target)) {
  const keep = target.replace(/\.db$/, `.before-restore-${Date.now()}.db`);
  renameSync(target, keep);
  for (const ext of ["-wal", "-shm"]) rmSync(target + ext, { force: true });
  console.log(`เก็บฐานข้อมูลเดิมไว้ที่: ${keep}`);
}
copyFileSync(src, target);
const db = new DatabaseSync(target);
const pending = pendingMigrations(db);
db.close();
console.log(`กู้คืนแล้ว: ${target}${pending.length ? ` — ต้องรัน npm run db:migrate ต่อ (${pending.join(", ")})` : ""}`);
