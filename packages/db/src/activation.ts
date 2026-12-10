import { hashPassword, hashToken, newToken } from "./auth.ts";
import { type Db, tx } from "./connection.ts";
import { normalizeCode } from "./members.ts";

export function issueMemberActivation(db: Db, managerId: number, memberCode: string, now = Date.now()) {
  return tx(db, () => {
    if (!db.prepare("SELECT id FROM users WHERE id=? AND role='manager' AND active=1").get(managerId)) return null;
    const m = db.prepare("SELECT id FROM members WHERE member_code=? AND status='active' AND password_hash IS NULL").get(normalizeCode(memberCode));
    if (!m) return null;
    const token = newToken();
    db.prepare("INSERT INTO member_activations VALUES (?, ?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET token_hash=excluded.token_hash, expires_ms=excluded.expires_ms, manager_id=excluded.manager_id")
      .run(m.id, hashToken(token), now + 30 * 60_000, managerId);
    return token;
  });
}

export function redeemMemberActivation(db: Db, token: string, password: string, now = Date.now()) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || password.length < 12 || password.length > 128 || /^[+\d\s()-]+$/.test(password)) return false;
  return tx(db, () => {
    const row = db.prepare("SELECT a.member_id FROM member_activations a JOIN members m ON m.id=a.member_id WHERE token_hash=? AND expires_ms>? AND m.status='active' AND m.password_hash IS NULL").get(hashToken(token), now);
    if (!row) return false;
    const updated = db.prepare("UPDATE members SET password_hash=? WHERE id=? AND password_hash IS NULL").run(hashPassword(password), row.member_id);
    if (updated.changes !== 1) return false;
    db.prepare("DELETE FROM member_activations WHERE member_id=?").run(row.member_id);
    return true;
  });
}
