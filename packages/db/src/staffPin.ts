import { createHmac } from "node:crypto";
import { hashToken, isLocked, newToken, recordLogin, verifyPassword } from "./auth.ts";
import { nowIso, tx, type Db } from "./connection.ts";
import type { LoginResult } from "./staff.ts";

export const PIN_DEVICE_SECONDS = 30 * 24 * 3600;
const PIN_COOKIE_RE = /^[0-9A-Za-z_-]{43}$/;
const PIN_RE = /^\d{4}$/;

export class StaffPinError extends Error {}
type Device = { id: number; paired_by: number };
type StaffPassword = { password_hash: string };

function activeDevice(db: Db, token: string | undefined) {
  if (!token || !PIN_COOKIE_RE.test(token)) return undefined;
  return db.prepare(`SELECT d.id, d.paired_by FROM pos_pin_devices d JOIN users u ON u.id = d.paired_by
    WHERE d.token_hash = ? AND d.expires_at > ? AND u.active = 1 AND u.role = 'manager'`)
    .get(hashToken(token), nowIso()) as Device | undefined;
}

export function isPinDevice(db: Db, token: string | undefined) {
  return Boolean(activeDevice(db, token));
}

function confirmPassword(db: Db, userId: number, role: "cashier" | "manager", password: string) {
  const key = `staff-pin-setup:${userId}`;
  if (isLocked(db, key)) return false;
  const account = db.prepare("SELECT password_hash FROM users WHERE id = ? AND role = ? AND active = 1")
    .get(userId, role) as StaffPassword | undefined;
  const ok = password.length <= 512 && verifyPassword(password, account?.password_hash);
  recordLogin(db, key, ok);
  return ok;
}

export function pairPinDevice(db: Db, userId: number, password: string, existingToken?: string) {
  const result = tx(db, () => {
    if (!confirmPassword(db, userId, "manager", password)) return null;
    const existing = activeDevice(db, existingToken);
    if (existing) db.prepare("DELETE FROM pos_pin_devices WHERE id = ?").run(existing.id);
    db.prepare("DELETE FROM pos_pin_devices WHERE expires_at <= ?").run(nowIso());
    const token = newToken();
    db.prepare("INSERT INTO pos_pin_devices (token_hash, paired_by, expires_at) VALUES (?, ?, ?)")
      .run(hashToken(token), userId, new Date(Date.now() + PIN_DEVICE_SECONDS * 1000).toISOString());
    return token;
  });
  if (result === null) throw new StaffPinError("ตรวจสอบรหัสผ่านและสิทธิ์ผู้จัดการ หรือรอ 15 นาทีแล้วลองอีกครั้ง");
  return result;
}

export function revokePairedDevices(db: Db, managerId: number, password: string) {
  const result = tx(db, () => {
    if (!confirmPassword(db, managerId, "manager", password)) return null;
    return Number(db.prepare("DELETE FROM pos_pin_devices WHERE paired_by = ?").run(managerId).changes);
  });
  if (result === null) throw new StaffPinError("ตรวจสอบรหัสผ่านและสิทธิ์ผู้จัดการ หรือรอ 15 นาทีแล้วลองอีกครั้ง");
  return result;
}

/** PIN hashes are keyed; do not store the deployment's key in SQLite or the repository. */
function pinDigest(pin: string, pepper: string) {
  if (!/^[0-9a-f]{64}$/i.test(pepper)) throw new StaffPinError("ยังไม่เปิดใช้ PIN");
  return createHmac("sha256", Buffer.from(pepper, "hex")).update("nlight:staff-pin:v1:").update(pin).digest("hex");
}

export function setStaffPin(db: Db, userId: number, password: string, deviceToken: string | undefined, pin: string | null, pepper: string) {
  if (pin !== null && !PIN_RE.test(pin)) throw new StaffPinError("PIN ต้องมีตัวเลขสี่หลัก");
  const digest = pin === null ? null : pinDigest(pin, pepper);
  const status = tx(db, () => {
    if (pin !== null && !activeDevice(db, deviceToken)) return "unpaired";
    if (!confirmPassword(db, userId, "cashier", password)) return "password";
    if (digest) {
      const key = `staff-pin-collision:${userId}`;
      if (isLocked(db, key)) return "locked_enrollment";
      const conflict = db.prepare("SELECT user_id FROM pos_staff_pins WHERE pin_digest = ? AND user_id <> ?").get(digest, userId);
      recordLogin(db, key, !conflict);
      if (conflict) return "duplicate";
      db.prepare(`INSERT INTO pos_staff_pins (user_id, pin_digest, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET pin_digest=excluded.pin_digest, updated_at=excluded.updated_at`)
        .run(userId, digest, nowIso());
    } else db.prepare("DELETE FROM pos_staff_pins WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM staff_sessions WHERE user_id = ? AND pin_device_id IS NOT NULL").run(userId);
    return "ok";
  });
  if (status === "locked_enrollment") throw new StaffPinError("ตั้ง PIN ไม่สำเร็จหลายครั้ง กรุณารอ 15 นาที");
  if (status === "duplicate") throw new StaffPinError("ใช้ PIN นี้ไม่ได้ กรุณาเลือกเลขชุดอื่น");
  if (status === "unpaired") throw new StaffPinError("ขอให้ผู้จัดการจับคู่เครื่องนี้ก่อน");
  if (status !== "ok") throw new StaffPinError("ตรวจสอบรหัสผ่าน หรือรอ 15 นาทีแล้วลองอีกครั้ง");
}

export function staffPinLogin(db: Db, deviceToken: string | undefined, username: string, pin: string, pepper: string): LoginResult {
  if (!/^[0-9a-f]{64}$/i.test(pepper)) return { ok: false, reason: "invalid" };
  return tx(db, () => {
    const device = activeDevice(db, deviceToken);
    if (!device) return { ok: false, reason: "invalid" };
    const key = `staff-pin-device:${device.id}`;
    if (isLocked(db, key)) return { ok: false, reason: "locked" };
    const target = username.length <= 96 ? db.prepare("SELECT id FROM users WHERE username = ? AND role = 'cashier' AND active = 1")
      .get(username) as { id: number } | undefined : undefined;
    const targetKey = target ? `${key}:user:${target.id}` : null;
    if (targetKey && isLocked(db, targetKey)) {
      recordLogin(db, key, false);
      return { ok: false, reason: "locked" };
    }
    const user = target && PIN_RE.test(pin) ? db.prepare("SELECT user_id FROM pos_staff_pins WHERE user_id = ? AND pin_digest = ?")
      .get(target.id, pinDigest(pin, pepper)) as { user_id: number } | undefined : undefined;
    recordLogin(db, key, Boolean(user));
    if (targetKey) recordLogin(db, targetKey, Boolean(user));
    if (!user) return { ok: false, reason: "invalid" };
    const token = newToken();
    db.prepare("INSERT INTO staff_sessions (token_hash, user_id, expires_at, pin_device_id) VALUES (?, ?, ?, ?)")
      .run(hashToken(token), user.user_id, new Date(Date.now() + 12 * 3600_000).toISOString(), device.id);
    return { ok: true, token };
  });
}