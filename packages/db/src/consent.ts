import { type Db, tx } from "./connection.ts";
import { hashPassword, hashToken } from "./auth.ts";
import { checkMemberAge } from "./age.ts";

/** Current Privacy Notice version shown at /privacy. Stored with every acknowledgement. */
export const PRIVACY_NOTICE_VERSION = "v1.0-2026-12-25";

export type ConsentRecord = {
  id: number;
  member_id: number;
  privacy_notice_version: string;
  privacy_accepted_at: string;
  marketing_opt_in: number;
  marketing_updated_at: string | null;
  channel: string;
};

export type ActivationCompliance = {
  dateOfBirth: string;
  /** Must be true: the member explicitly acknowledged the Privacy Notice. */
  privacyAccepted: boolean;
  /** Separate optional opt-in. Anything other than true is stored as not opted in. */
  marketingOptIn?: boolean;
  channel?: string;
};

export type ActivationResult =
  | { ok: true }
  | { ok: false; reason: "invalid_token" | "dob_required" | "dob_invalid" | "underage" | "privacy_required" };

/**
 * Records a Privacy Notice acknowledgement (version + timestamp) and the separate Marketing Consent
 * choice. Rows are appended, never overwritten, so earlier versions stay on record.
 */
export function recordMemberConsent(
  conn: Db,
  memberId: number,
  c: { privacyNoticeVersion: string; marketingOptIn: boolean; channel?: string },
  now: Date = new Date(),
) {
  const version = c.privacyNoticeVersion.trim();
  if (!version) throw new Error("privacy_notice_version is required");
  const at = now.toISOString();
  conn
    .prepare(
      `INSERT INTO member_consents (member_id, privacy_notice_version, privacy_accepted_at, marketing_opt_in, marketing_updated_at, channel)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(memberId, version, at, c.marketingOptIn === true ? 1 : 0, at, c.channel ?? "activate");
}

export function latestMemberConsent(conn: Db, memberId: number): ConsentRecord | null {
  return (
    (conn.prepare("SELECT * FROM member_consents WHERE member_id = ? ORDER BY id DESC LIMIT 1").get(memberId) as ConsentRecord | undefined) ?? null
  );
}

/**
 * Activates a member account with the Website v1 compliance checks, all in one transaction:
 * valid one-time activation code, date of birth showing age >= 20 (Asia/Bangkok date),
 * and explicit Privacy Notice acknowledgement. Marketing opt-in is optional and defaults to false.
 * The stored notice version is always the server's current PRIVACY_NOTICE_VERSION.
 * A failed check leaves the activation code unused.
 */
export function redeemMemberActivationWithCompliance(
  conn: Db,
  token: string,
  password: string,
  compliance: ActivationCompliance,
  now: Date = new Date(),
): ActivationResult {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || password.length < 12 || password.length > 128 || /^[+\d\s()-]+$/.test(password)) {
    return { ok: false, reason: "invalid_token" };
  }
  const age = checkMemberAge(compliance.dateOfBirth, now);
  if (!age.ok) {
    if (age.error === "required") return { ok: false, reason: "dob_required" };
    if (age.error === "underage") return { ok: false, reason: "underage" };
    return { ok: false, reason: "dob_invalid" };
  }
  if (compliance.privacyAccepted !== true) return { ok: false, reason: "privacy_required" };

  return tx(conn, (): ActivationResult => {
    const row = conn
      .prepare(
        `SELECT a.member_id FROM member_activations a JOIN members m ON m.id = a.member_id
         WHERE token_hash = ? AND expires_ms > ? AND m.status = 'active' AND m.password_hash IS NULL`,
      )
      .get(hashToken(token), now.getTime()) as { member_id: number } | undefined;
    if (!row) return { ok: false, reason: "invalid_token" };
    const updated = conn
      .prepare("UPDATE members SET password_hash = ?, date_of_birth = ? WHERE id = ? AND password_hash IS NULL")
      .run(hashPassword(password), age.iso, row.member_id);
    if (updated.changes !== 1) return { ok: false, reason: "invalid_token" };
    recordMemberConsent(
      conn,
      row.member_id,
      { privacyNoticeVersion: PRIVACY_NOTICE_VERSION, marketingOptIn: compliance.marketingOptIn === true, channel: compliance.channel ?? "activate" },
      now,
    );
    conn.prepare("DELETE FROM member_activations WHERE member_id = ?").run(row.member_id);
    return { ok: true };
  });
}
