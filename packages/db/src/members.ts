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

/** Normalises "m 0001", "M0001" → "M0001" and "NL27-001-000001", "nl27 001 000001" → "NL27001000001". */
export const normalizeCode = (code: string) => code.replace(/[\s-]+/g, "").toUpperCase();

/** Card / UI display: "NL27001000001" → "NL27-001-000001". Legacy codes such as "M0001" pass through unchanged. */
export function formatMemberCode(code: string): string {
  const m = /^NL(\d{2})(\d{3})(\d{6})$/.exec(normalizeCode(code));
  return m ? `NL${m[1]}-${m[2]}-${m[3]}` : code;
}

/** Origin branch codes: "001" = first store (POS), "000" = online signup. */
export const STORE_BRANCH_CODE = "001";
export const ONLINE_BRANCH_CODE = "000";

/** Two-digit AD year in Asia/Bangkok. */
export function bangkokYear2(now = new Date()): string {
  const year = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric" }).format(now);
  return year.slice(-2);
}

/**
 * Membership Number: NL + YY (Bangkok AD year) + BBB (origin branch) + NNNNNN (global running number = member id).
 * The running number never resets per year or branch. Stored / QR value has no hyphens (13 chars).
 */
export function buildMemberCode(id: number, branchCode: string, now = new Date()): string {
  if (!Number.isSafeInteger(id) || id < 1 || id > 999_999) throw new Error("เลขลำดับสมาชิกเกินช่วงที่รองรับ");
  return `NL${bangkokYear2(now)}${branchCode}${String(id).padStart(6, "0")}`;
}

/**
 * Canonical Thai mobile number: "08x", "+668x", "668x" (and separators) → "0[689]XXXXXXXX" (10 digits).
 * Returns null for anything that is not a Thai mobile number.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (input == null) return null;
  let s = String(input).replace(/[\s\-().]/g, "");
  if (s.startsWith("+66")) s = "0" + s.slice(3);
  else if (/^66[689]\d{8}$/.test(s)) s = "0" + s.slice(2);
  return /^0[689]\d{8}$/.test(s) ? s : null;
}

/**
 * Canonical email address for member login: trimmed and lowercased.
 * Returns null for empty or invalid values.
 */
export function normalizeEmail(input: string | null | undefined): string | null {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase();
  if (!s || s.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null;
}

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
    email?: string | null;
    sponsorCode?: string | null;
    createdByUserId: number;
    tier?: MemberTier;
    /** 3-digit origin branch: "001" (store POS, default) or "000" (online signup). */
    branchCode?: string;
    /** Registration time, for the YY part of the Membership Number (defaults to now). */
    now?: Date;
  },
) {
  const name = m.displayName.trim();
  if (!name) throw new Error("กรุณาระบุชื่อสมาชิก");
  const branchCode = (m.branchCode ?? STORE_BRANCH_CODE).trim();
  if (!/^\d{3}$/.test(branchCode)) throw new Error("รหัสสาขาต้นทางต้องเป็นตัวเลข 3 หลัก");
  const rawPhone = m.phone?.trim() || null;
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawPhone && !phone) throw new Error("เบอร์โทรไม่ถูกต้อง กรุณากรอกเบอร์มือถือ 10 หลัก เช่น 0812345678");
  const rawEmail = m.email?.trim() || null;
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  if (rawEmail && !email) throw new Error("อีเมลไม่ถูกต้อง กรุณากรอกอีเมลให้ครบถ้วน เช่น name@example.com");
  const tier = normalizeTier(m.tier ?? "MEMBER");
  return tx(db, () => {
    let sponsorId: number | null = null;
    if (m.sponsorCode?.trim()) {
      const s = findMember(db, m.sponsorCode);
      if (!s || s.status !== "active") throw new Error("ไม่พบรหัสผู้แนะนำ หรือผู้แนะนำไม่อยู่ในสถานะใช้งาน");
      sponsorId = s.id;
    }
    if (phone && db.prepare("SELECT id FROM members WHERE phone_normalized = ?").get(phone)) {
      throw new Error("เบอร์โทรนี้ถูกใช้สมัครสมาชิกแล้ว (1 เบอร์ต่อ 1 บัญชี)");
    }
    if (email && db.prepare("SELECT id FROM members WHERE email_normalized = ?").get(email)) {
      throw new Error("อีเมลนี้ถูกใช้สมัครสมาชิกแล้ว (1 อีเมลต่อ 1 บัญชี)");
    }
    let lastInsertRowid: number | bigint;
    try {
      ({ lastInsertRowid } = db
        .prepare(
          "INSERT INTO members (display_name, phone, phone_normalized, email, email_normalized, sponsor_member_id, joined_at, created_by_user_id, tier) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(name, rawPhone, phone, rawEmail, email, sponsorId, nowIso(), m.createdByUserId, tier));
    } catch (e) {
      const msg = (e as Error).message;
      if (phone && /UNIQUE constraint failed: members\.phone_normalized/.test(msg)) {
        throw new Error("เบอร์โทรนี้ถูกใช้สมัครสมาชิกแล้ว (1 เบอร์ต่อ 1 บัญชี)");
      }
      if (email && /UNIQUE constraint failed: members\.email_normalized/.test(msg)) {
        throw new Error("อีเมลนี้ถูกใช้สมัครสมาชิกแล้ว (1 อีเมลต่อ 1 บัญชี)");
      }
      throw e;
    }
    const code = buildMemberCode(Number(lastInsertRowid), branchCode, m.now ?? new Date());
    db.prepare("UPDATE members SET member_code = ? WHERE id = ?").run(code, lastInsertRowid);
    return { id: Number(lastInsertRowid), code };
  });
}

const MEMBER_COLUMNS = `SELECT m.id, m.member_code, m.display_name, m.status, m.tier, m.joined_at, s.member_code AS sponsor_code
       FROM members m LEFT JOIN members s ON s.id = m.sponsor_member_id`;

/**
 * Finds a member by Membership Number (raw, hyphenated, QR value, or legacy "M0001")
 * or by Thai mobile phone number. Never returns the phone number (PDPA).
 */
export function findMember(db: Db, identifier: string): Member | null {
  if (typeof identifier !== "string") return null;
  const phone = normalizePhone(identifier);
  if (phone) {
    return (db.prepare(`${MEMBER_COLUMNS} WHERE m.phone_normalized = ?`).get(phone) as Member | undefined) ?? null;
  }
  return (
    (db.prepare(`${MEMBER_COLUMNS} WHERE m.member_code = ?`).get(normalizeCode(identifier)) as Member | undefined) ?? null
  );
}

/** Alias with an explicit name for dual-identifier lookup. */
export const findMemberByIdentifier = findMember;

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
