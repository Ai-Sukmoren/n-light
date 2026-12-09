import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Db } from "./connection.ts";

const N = 16384, r = 8, p = 1, keyLen = 64;

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${N}$${salt.toString("base64")}$${scryptSync(password, salt, keyLen, { N, r, p }).toString("base64")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined) {
  // Always do the work, so response time does not reveal whether an account exists.
  const [alg, n, salt, hash] = (stored ?? DUMMY).split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length, { N: Number(n), r, p });
  return timingSafeEqual(expected, actual) && stored != null;
}
const DUMMY = hashPassword(randomBytes(16).toString("hex"));

export const MIN_PASSWORD = 8;

/** Sessions store only a hash of the token, so a database copy cannot be used to sign in. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

/** True while this login key is locked after repeated failures. */
export function isLocked(db: Db, key: string) {
  const row = db.prepare("SELECT locked_until FROM login_attempts WHERE key = ?").get(key) as { locked_until: string | null } | undefined;
  return Boolean(row?.locked_until && row.locked_until > new Date().toISOString());
}

export function recordLogin(db: Db, key: string, ok: boolean) {
  if (ok) {
    db.prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
    return;
  }
  // After a lock expires the count restarts.
  db.prepare("UPDATE login_attempts SET failures = 0, locked_until = NULL WHERE key = ? AND locked_until IS NOT NULL AND locked_until <= ?")
    .run(key, new Date().toISOString());
  db.prepare(
    `INSERT INTO login_attempts (key, failures, locked_until) VALUES (?, 1, NULL)
     ON CONFLICT (key) DO UPDATE SET failures = failures + 1,
       locked_until = CASE WHEN failures + 1 >= ? THEN ? ELSE locked_until END`,
  ).run(key, MAX_FAILURES, new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString());
}
