import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pendingMigrations } from "./migrations.ts";

export type Db = DatabaseSync;

/**
 * Apps run with their own folder as cwd (apps/<name>), scripts with packages/db;
 * both resolve to <repo>/data/nlight.db unless NLIGHT_DB is set.
 */
export function dbPath() {
  return path.resolve(process.env.NLIGHT_DB ?? path.join(/* turbopackIgnore: true */ process.cwd(), "../../data/nlight.db"));
}

export function openDb(file = dbPath()) {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  return db;
}

const g = globalThis as { __nlightDb?: Db };

/** Shared connection for a server process. Refuses to run on an un-migrated database. */
export function db() {
  if (!g.__nlightDb) {
    const conn = openDb();
    const pending = pendingMigrations(conn);
    if (pending.length) {
      conn.close();
      throw new Error(`Database needs migration (${pending.join(", ")}). Run: npm run db:migrate`);
    }
    g.__nlightDb = conn;
  }
  return g.__nlightDb;
}

/** BEGIN IMMEDIATE takes the write lock first, so concurrent writers queue instead of interleaving. */
export function tx<T>(conn: Db, fn: () => T): T {
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    conn.exec("COMMIT");
    return result;
  } catch (e) {
    conn.exec("ROLLBACK");
    throw e;
  }
}

/** Current time as stored in the database (UTC ISO-8601). */
export const nowIso = () => new Date().toISOString();
