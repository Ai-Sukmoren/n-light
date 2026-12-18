import type { Db } from "./connection.ts";
import { hashPassword, hashToken, isLocked, MIN_PASSWORD, newToken, recordLogin, verifyPassword } from "./auth.ts";

export type Role = "cashier" | "manager";
export type StaffUser = { id: number; username: string; display_name: string; role: Role; member_id: number | null };

const SESSION_HOURS = 12;

export function upsertStaffUser(db: Db, u: { username: string; displayName: string; role: Role; password: string }) {
  if (u.password.length < MIN_PASSWORD) throw new Error(`รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`);
  db.prepare(
    `INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, ?)
     ON CONFLICT (username) DO UPDATE SET display_name = excluded.display_name,
       password_hash = excluded.password_hash, role = excluded.role, active = 1`,
  ).run(u.username, u.displayName, hashPassword(u.password), u.role);
  // A changed password ends existing sessions.
  db.prepare("DELETE FROM staff_sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)").run(u.username);
}

export type LoginResult = { ok: true; token: string } | { ok: false; reason: "invalid" | "locked" };

export function staffLogin(db: Db, username: string, password: string): LoginResult {
  const key = `staff:${username.toLowerCase()}`;
  if (isLocked(db, key)) return { ok: false, reason: "locked" };
  const user = db.prepare("SELECT id, password_hash FROM users WHERE username = ? AND active = 1").get(username) as
    | { id: number; password_hash: string }
    | undefined;
  const ok = verifyPassword(password, user?.password_hash);
  recordLogin(db, key, ok);
  if (!ok || !user) return { ok: false, reason: "invalid" };
  const token = newToken();
  db.prepare("INSERT INTO staff_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token), user.id, new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString(),
  );
  return { ok: true, token };
}

export function staffFromSession(db: Db, token: string | undefined, allowPin = true): StaffUser | null {
  if (!token) return null;
  return (
    (db.prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.member_id FROM staff_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1
         AND (s.pin_device_id IS NULL OR (? = 1 AND u.role = 'cashier' AND EXISTS (
           SELECT 1 FROM pos_pin_devices d JOIN users m ON m.id = d.paired_by
           WHERE d.id = s.pin_device_id AND d.expires_at > ? AND m.role = 'manager' AND m.active = 1
         )))`,
    ).get(hashToken(token), new Date().toISOString(), Number(allowPin), new Date().toISOString()) as StaffUser | undefined) ?? null
  );
}

export function staffLogout(db: Db, token: string | undefined) {
  if (token) db.prepare("DELETE FROM staff_sessions WHERE token_hash = ?").run(hashToken(token));
}
