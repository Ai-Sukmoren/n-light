import type { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dbPath } from "../src/connection.ts";

export function defaultBackupFile(tag = "backup") {
  const stamp = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return path.join(path.dirname(dbPath()), "backups", `nlight-${stamp}-${tag}.db`);
}

/** Consistent online copy (safe while the POS is running). */
export function backupTo(db: DatabaseSync, file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  db.prepare("VACUUM INTO ?").run(path.resolve(file));
}
