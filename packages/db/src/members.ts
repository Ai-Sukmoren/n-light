import { normalizeTier, type MemberTier } from "@nlight/catalog/discounts";
import { type Db, nowIso, tx } from "./connection.ts";
import { hashPassword, MIN_PASSWORD } from "./auth.ts";

export type Member = {
  id: number;
  member_code: string;
  display_name: string;
  status: "active" | "inactive";
  tier: MemberTier;
  sponsor_code: string | null;
  joined_at: string;
};

/** Normalises "m 0001", "M0001" → "M0001". */
export const normalizeCode = (code: string) => code.replace(/\s+/g, "").toUpperCase();

/**
 * Registers a member. Joining (and naming a sponsor) records the relationship only:
 * no credit or commission is created here — credit comes solely from confirmed sales.
 * Default tier is MEMBER (registered). Unknown tiers fail closed to NONE at discount time.
 */
export function createMember(
  db: Db,
  m: {
    displayName: string;
    phone?: string | null;
    sponsorCode?: string | null;
    createdByUserId: number;
    tier?: MemberTier;
  },
) {
  const name = m.displayName.trim();
  if (!name) throw new Error("กรุณาระบุชื่อสมาชิก");
  const tier = normalizeTier(m.tier ?? "MEMBER");
  return tx(db, () => {
    let sponsorId: number | null = null;
    if (m.sponsorCode?.trim()) {
      const s = findMember(db, m.sponsorCode);
      if (!s || s.status !== "active") throw new Error("ไม่พบรหัสผู้แนะนำ หรือผู้แนะนำไม่อยู่ในสถานะใช้งาน");
      sponsorId = s.id;
    }
    const { lastInsertRowid } = db
      .prepare(
        "INSERT INTO members (display_name, phone, sponsor_member_id, joined_at, created_by_user_id, tier) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(name, m.phone?.trim() || null, sponsorId, nowIso(), m.createdByUserId, tier);
    const code = `M${String(lastInsertRowid).padStart(4, "0")}`;
    db.prepare("UPDATE members SET member_code = ? WHERE id = ?").run(code, lastInsertRowid);
    return { id: Number(lastInsertRowid), code };
  });
}

export function findMember(db: Db, code: string): Member | null {
  return (
    (db.prepare(
      `SELECT m.id, m.member_code, m.display_name, m.status, m.tier, m.joined_at, s.member_code AS sponsor_code
       FROM members m LEFT JOIN members s ON s.id = m.sponsor_member_id WHERE m.member_code = ?`,
    ).get(normalizeCode(code)) as Member | undefined) ?? null
  );
}

/** Fail-closed tier lookup for discounts. */
export function memberTier(db: Db, memberId: number): MemberTier {
  const row = db.prepare("SELECT tier FROM members WHERE id = ?").get(memberId) as { tier: string } | undefined;
  return normalizeTier(row?.tier);
}

export function setMemberTier(db: Db, code: string, tier: MemberTier) {
  const m = findMember(db, code);
  if (!m) throw new Error("ไม่พบสมาชิก");
  db.prepare("UPDATE members SET tier = ? WHERE id = ?").run(normalizeTier(tier), m.id);
}

export function listMembers(db: Db) {
  return db
    .prepare(
      `SELECT m.id, m.member_code, m.display_name, m.status, m.tier, m.joined_at, s.member_code AS sponsor_code,
              (m.password_hash IS NOT NULL) AS has_login
       FROM members m LEFT JOIN members s ON s.id = m.sponsor_member_id ORDER BY m.id`,
    )
    .all() as (Member & { has_login: number })[];
}

/** Sets the member-portal password (staff hand it to the member in person). Ends their sessions. */
export function setMemberPassword(db: Db, code: string, password: string) {
  if (password.length < MIN_PASSWORD) throw new Error(`รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`);
  const m = findMember(db, code);
  if (!m) throw new Error("ไม่พบสมาชิก");
  db.prepare("UPDATE members SET password_hash = ? WHERE id = ?").run(hashPassword(password), m.id);
  db.prepare("DELETE FROM member_sessions WHERE member_id = ?").run(m.id);
  db.prepare("DELETE FROM member_activations WHERE member_id = ?").run(m.id);
}

export function setMemberStatus(db: Db, code: string, status: "active" | "inactive") {
  const m = findMember(db, code);
  if (!m) throw new Error("ไม่พบสมาชิก");
  db.prepare("UPDATE members SET status = ? WHERE id = ?").run(status, m.id);
  if (status === "inactive") {
    db.prepare("DELETE FROM member_sessions WHERE member_id = ?").run(m.id);
    db.prepare("DELETE FROM member_activations WHERE member_id = ?").run(m.id);
  }
}
