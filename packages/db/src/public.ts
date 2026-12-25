/**
 * The ONLY database module the public storefront may import.
 * Member sign-in, a member's own statement, and member collections. Every query is
 * scoped by the member id taken from the server-side session, never from the request.
 */
import { randomBytes } from "node:crypto";
import { type Db, db, nowIso, tx } from "./connection.ts";
import { hashToken, isLocked, newToken, recordLogin, verifyPassword } from "./auth.ts";
import { normalizeCode, normalizePhone } from "./members.ts";

import { linePvDeci, reversedShare } from "@nlight/catalog/points";
import { ruleInForce } from "./credits.ts";

/** Display form of a Membership Number ("NL27001000001" → "NL27-001-000001"); legacy codes unchanged. */
export { formatMemberCode } from "./members.ts";

export { db };

export type SessionMember = { id: number; member_code: string; display_name: string };
const SESSION_HOURS = 24 * 7;

export function memberLogin(conn: Db, identifier: string, password: string):
  | { ok: true; token: string }
  | { ok: false; reason: "invalid" | "locked" } {
  // Accepts a Membership Number (raw, hyphenated, or legacy "M0001") or a Thai mobile phone number.
  const phone = typeof identifier === "string" ? normalizePhone(identifier) : null;
  const c = phone ?? normalizeCode(String(identifier ?? ""));
  const key = `member:${c}`;
  if (isLocked(conn, key)) return { ok: false, reason: "locked" };
  const m = (phone
    ? conn.prepare("SELECT id, password_hash FROM members WHERE phone_normalized = ? AND status = 'active'").get(phone)
    : conn.prepare("SELECT id, password_hash FROM members WHERE member_code = ? AND status = 'active'").get(c)) as
    | { id: number; password_hash: string | null }
    | undefined;
  const ok = verifyPassword(password, m?.password_hash);
  recordLogin(conn, key, ok);
  // Same generic result whether the identifier is unknown or the password is wrong (no account enumeration).
  if (!ok || !m) return { ok: false, reason: "invalid" };
  const token = newToken();
  conn.prepare("INSERT INTO member_sessions (token_hash, member_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token), m.id, new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString(),
  );
  return { ok: true, token };
}

export function memberFromSession(conn: Db, token: string | undefined): SessionMember | null {
  if (!token) return null;
  return (
    (conn.prepare(
      `SELECT m.id, m.member_code, m.display_name FROM member_sessions s JOIN members m ON m.id = s.member_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND m.status = 'active'`,
    ).get(hashToken(token), nowIso()) as SessionMember | undefined) ?? null
  );
}

export function memberLogout(conn: Db, token: string | undefined) {
  if (token) conn.prepare("DELETE FROM member_sessions WHERE token_hash = ?").run(hashToken(token));
}

/**
 * The member's own attributed sales and reversals. Contains no buyer identity:
 * only receipt number, date, product and amounts.
 */
export function memberStatement(conn: Db, memberId: number) {
  const rows = conn
    .prepare(
      `SELECT c.id, c.kind, c.basis_satang, c.amount_satang, c.status, c.created_at,
              r.version_label AS rule_label,
              s.receipt_no, l.line_no, l.sku, l.name, l.size, l.qty AS sold_qty,
              rl.qty AS returned_qty, rt.return_no,
              l.qty AS line_qty, l.points AS line_points, l.pv_deci AS unit_pv_deci, l.pv_earned_deci, rl.points_reversed,
              CASE WHEN rl.id IS NULL THEN 0
                   ELSE (SELECT COALESCE(SUM(x.qty), 0) FROM return_lines x WHERE x.sale_line_id = l.id AND x.id < rl.id) END AS prior_returned
       FROM member_credits c
       JOIN sale_lines l ON l.id = c.sale_line_id JOIN sales s ON s.id = l.sale_id
       LEFT JOIN return_lines rl ON rl.id = c.return_line_id LEFT JOIN returns rt ON rt.id = rl.return_id
       LEFT JOIN membership_rules r ON r.id = c.rule_id
       WHERE c.member_id = ? ORDER BY c.created_at DESC, c.id DESC`,
    )
    .all(memberId) as {
    id: number; kind: "accrual" | "reversal"; basis_satang: number; amount_satang: number | null; status: "awaiting_rules" | "calculated";
    created_at: string; rule_label: string | null; receipt_no: string; line_no: number; sku: string; name: string; size: string;
    sold_qty: number; returned_qty: number | null; return_no: string | null;
    line_qty: number; line_points: number; unit_pv_deci: number; pv_earned_deci: number | null; points_reversed: number | null; prior_returned: number;
  }[];
  // BV/PV are the snapshot stored on the sale line when it was sold (never today's product list).
  // Returns subtract their proportional share; discounts never change either number.
  const withPoints = rows.map((r) => {
    const reversal = r.kind === "reversal";
    const voidReversal = reversal && r.returned_qty === null;
    const bv = voidReversal ? -r.line_points : reversal ? -(r.points_reversed ?? 0) : r.line_points;
    // pv_earned_deci is the line PV stored at checkout (scaled when a Founding coupon was used); older rows recompute.
    const linePv = r.pv_earned_deci ?? linePvDeci(r.unit_pv_deci, r.line_qty);
    const pvDeci = voidReversal
      ? -linePv
      : reversal
        ? -reversedShare(linePv, r.line_qty, r.prior_returned, r.returned_qty ?? 0)
        : linePv;
    return { ...r, bv, pvDeci };
  });
  const net = rows.reduce((a, r) => a + r.basis_satang, 0);
  const credit = rows.reduce((a, r) => a + (r.amount_satang ?? 0), 0);
  const bvTotal = withPoints.reduce((a, r) => a + r.bv, 0);
  const pvDeciTotal = withPoints.reduce((a, r) => a + r.pvDeci, 0);
  return { rows: withPoints, netSalesSatang: net, creditSatang: credit, bvTotal, pvDeciTotal, rulesActive: ruleInForce(conn, nowIso()) !== null };
}

// ---- Member collections ("ร้านของฉัน") -------------------------------------------------------

export type Collection = { id: number; slug: string; title: string; intro: string; status: "draft" | "published"; updated_at: string; skus: string[] };

function items(conn: Db, collectionId: number) {
  return (conn.prepare("SELECT sku FROM collection_items WHERE collection_id = ? ORDER BY position").all(collectionId) as { sku: string }[]).map((r) => r.sku);
}

export function myCollections(conn: Db, memberId: number): Collection[] {
  return (conn.prepare("SELECT id, slug, title, intro, status, updated_at FROM collections WHERE member_id = ? ORDER BY id").all(memberId) as Omit<Collection, "skus">[])
    .map((c) => ({ ...c, skus: items(conn, c.id) }));
}

export function myCollection(conn: Db, memberId: number, id: number): Collection | null {
  const c = conn.prepare("SELECT id, slug, title, intro, status, updated_at FROM collections WHERE id = ? AND member_id = ?").get(id, memberId) as
    | Omit<Collection, "skus">
    | undefined;
  return c ? { ...c, skus: items(conn, c.id) } : null;
}

export function createCollection(conn: Db, memberId: number, title: string) {
  const t = title.trim().slice(0, 80);
  if (!t) throw new Error("กรุณาตั้งชื่อชุดสินค้า");
  const slug = randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x");
  const { lastInsertRowid } = conn
    .prepare("INSERT INTO collections (member_id, slug, title, updated_at) VALUES (?, ?, ?, ?)")
    .run(memberId, slug, t, nowIso());
  return Number(lastInsertRowid);
}

/**
 * Saves title, intro, items and status. `allowed` is the set of SKUs currently public:
 * anything else (unpublished items, cannabis flowers) is rejected, so it can never be shared.
 */
export function saveCollection(
  conn: Db,
  memberId: number,
  id: number,
  data: { title: string; intro: string; skus: string[]; status: "draft" | "published" },
  allowed: Set<string>,
) {
  const title = data.title.trim().slice(0, 80);
  if (!title) throw new Error("กรุณาตั้งชื่อชุดสินค้า");
  const skus = [...new Set(data.skus)].filter((s) => allowed.has(s)).slice(0, 24);
  if (data.status === "published" && skus.length === 0) throw new Error("เลือกสินค้าอย่างน้อย 1 รายการก่อนเผยแพร่");
  tx(conn, () => {
    const owned = conn.prepare("SELECT id FROM collections WHERE id = ? AND member_id = ?").get(id, memberId);
    if (!owned) throw new Error("ไม่พบชุดสินค้านี้");
    conn.prepare("UPDATE collections SET title = ?, intro = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(title, data.intro.trim().slice(0, 300), data.status, nowIso(), id);
    conn.prepare("DELETE FROM collection_items WHERE collection_id = ?").run(id);
    const ins = conn.prepare("INSERT INTO collection_items (collection_id, sku, position) VALUES (?, ?, ?)");
    skus.forEach((s, i) => ins.run(id, s, i));
  });
}

/** A published collection for its public link; identifies the referring member by code and display name only. */
export function publishedCollection(conn: Db, slug: string) {
  const c = conn
    .prepare(
      `SELECT c.id, c.slug, c.title, c.intro, c.updated_at, m.member_code, m.display_name FROM collections c
       JOIN members m ON m.id = c.member_id WHERE c.slug = ? AND c.status = 'published' AND m.status = 'active'`,
    )
    .get(slug) as { id: number; slug: string; title: string; intro: string; updated_at: string; member_code: string; display_name: string } | undefined;
  return c ? { ...c, skus: items(conn, c.id) } : null;
}

/** Published collection slugs, for the sitemap. */
export function publishedCollectionSlugs(conn: Db) {
  return (conn.prepare(
    `SELECT c.slug, c.updated_at FROM collections c JOIN members m ON m.id = c.member_id
     WHERE c.status = 'published' AND m.status = 'active'`,
  ).all() as { slug: string; updated_at: string }[]);
}

export { redeemMemberActivation } from "./activation.ts";

// ---- Website v1 compliance: age >= 20 check and consent records (activation / sign-up) ----
export { redeemMemberActivationWithCompliance, latestMemberConsent, PRIVACY_NOTICE_VERSION } from "./consent.ts";
export type { ActivationCompliance, ActivationResult, ConsentRecord } from "./consent.ts";
export { checkMemberAge, MIN_MEMBER_AGE } from "./age.ts";
