// Daily SQLite backup: online copy (VACUUM INTO), integrity check, 30-day retention.
// Used by daily-backup.ts (npm run db:backup:daily). See docs/sqlite-daily-backup.md.
import type { DatabaseSync } from "node:sqlite";
import { DatabaseSync as Sqlite } from "node:sqlite";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { backupTo } from "./backup-lib.ts";

export const DEFAULT_RETENTION_DAYS = 30;
const ICT_OFFSET_MS = 7 * 3600_000;

/** Only files written by the daily job are ever pruned: nlight-YYYYMMDD-HHMMSS-daily.db (ICT stamp). */
export const DAILY_BACKUP_PATTERN = /^nlight-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-daily\.db$/;
const PARTIAL_PATTERN = /^nlight-\d{8}-\d{6}-daily\.db\.partial$/;

/** YYYYMMDD-HHMMSS in Bangkok time, same format as defaultBackupFile(). */
export function ictStamp(at: Date) {
  return new Date(at.getTime() + ICT_OFFSET_MS).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
}

/** Time encoded in a daily backup file name (ms since epoch), or null if the name is not a daily backup. */
export function dailyBackupTime(name: string): number | null {
  const m = DAILY_BACKUP_PATTERN.exec(name);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number) as unknown as number[];
  const utc = Date.UTC(y, mo - 1, d, h, mi, s) - ICT_OFFSET_MS;
  const back = ictStamp(new Date(utc));
  // Reject impossible dates such as 20261340.
  return back === `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}${m[6]}` ? utc : null;
}

export function parseRetentionDays(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_RETENTION_DAYS;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`จำนวนวันเก็บไฟล์สำรองไม่ถูกต้อง: ${value} (ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป)`);
  return n;
}

/** "ok" when PRAGMA integrity_check passes, otherwise the reported problem (or the open error). */
export function integrityResult(file: string): string {
  let db: DatabaseSync | undefined;
  try {
    db = new Sqlite(file, { readOnly: true });
    const rows = db.prepare("PRAGMA integrity_check").all() as { integrity_check: string }[];
    return rows.length === 1 ? rows[0].integrity_check : rows.map((r) => r.integrity_check).join("; ");
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  } finally {
    db?.close();
  }
}

export type DailyBackupResult = { file: string; pruned: string[]; kept: number };

/**
 * Writes <backupDir>/nlight-<ICT stamp>-daily.db, verifies it, then prunes daily backups
 * older than retentionDays. A failed or corrupt copy is removed and nothing is pruned.
 */
export function runDailyBackup(db: DatabaseSync, backupDir: string, opts: { retentionDays?: number; now?: Date } = {}): DailyBackupResult {
  const retentionDays = opts.retentionDays ?? DEFAULT_RETENTION_DAYS;
  const now = opts.now ?? new Date();
  mkdirSync(backupDir, { recursive: true });
  const file = path.join(backupDir, `nlight-${ictStamp(now)}-daily.db`);
  if (existsSync(file)) throw new Error(`มีไฟล์สำรองชื่อนี้อยู่แล้ว: ${file}`);
  const partial = `${file}.partial`;
  rmSync(partial, { force: true });
  try {
    backupTo(db, partial);
    const check = integrityResult(partial);
    if (check !== "ok") throw new Error(`ไฟล์สำรองไม่ผ่านการตรวจ integrity_check: ${check}`);
    renameSync(partial, file);
  } catch (e) {
    rmSync(partial, { force: true });
    rmSync(file, { force: true });
    throw e;
  }
  const pruned = pruneDailyBackups(backupDir, retentionDays, now);
  const kept = readdirSync(backupDir).filter((n) => dailyBackupTime(n) !== null).length;
  return { file, pruned, kept };
}

/** Deletes daily backups whose stamp is more than retentionDays before now. Other files are never touched. */
export function pruneDailyBackups(backupDir: string, retentionDays: number, now: Date = new Date()): string[] {
  const cutoff = now.getTime() - retentionDays * 86_400_000;
  const pruned: string[] = [];
  for (const name of readdirSync(backupDir)) {
    const t = dailyBackupTime(name);
    if (t !== null && t < cutoff) {
      rmSync(path.join(backupDir, name), { force: true });
      pruned.push(name);
    } else if (PARTIAL_PATTERN.test(name)) {
      // Leftover from a run that was killed mid-copy; only remove if older than a day.
      const stamp = name.slice("nlight-".length, "nlight-".length + 15);
      const t2 = dailyBackupTime(`nlight-${stamp}-daily.db`);
      if (t2 !== null && t2 < now.getTime() - 86_400_000) {
        rmSync(path.join(backupDir, name), { force: true });
        pruned.push(name);
      }
    }
  }
  return pruned.sort();
}
