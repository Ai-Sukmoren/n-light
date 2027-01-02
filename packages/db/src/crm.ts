import type { Role } from "./staff.ts";
import { type Db, nowIso, tx } from "./connection.ts";
import { formatMemberCode, normalizeCode, normalizePhone } from "./members.ts";

/**
 * CRM-0: manager-only customer history. Reads members, bills, returns and marketing consent with
 * read-only queries; the only writes are rows in member_contact_logs. Nothing here touches checkout,
 * stock, points, BV/PV or credits.
 *
 * Every list or detail view appends a row to crm_access_audit (append-only); if that insert fails the
 * data is not returned. Contact logs older than 12 months are purged on every CRM read and write;
 * the do-not-contact status lives in member_do_not_contact and is never purged.
 *
 * A "purchase" is a bill of the member as buyer (sales.customer_member_id) that is not voided and not
 * fully returned (every line's quantity returned). Bills waiting for verification count; this schema
 * has no pending status, every stored bill is a completed checkout. Bills before NLIGHT_CRM_SINCE
 * (alpha/test period) are ignored.
 */

export class CrmError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

/** The signed-in staff user, as resolved from the session cookie by the POS app. */
export type CrmActor = { id: number; role: Role } | null | undefined;

/** Server-side guard: only managers may read CRM data or write contact logs. */
export function assertCrmManager(actor: CrmActor): asserts actor is { id: number; role: "manager" } {
  if (!actor || actor.role !== "manager") throw new CrmError("หน้าประวัติลูกค้าสำหรับผู้จัดการเท่านั้น", "forbidden");
  if (!Number.isSafeInteger(actor.id) || actor.id < 1) {
    throw new CrmError("ไม่พบบัญชีพนักงานที่เข้าสู่ระบบ จึงไม่แสดงข้อมูลลูกค้า", "no_staff");
  }
}

export type CrmAuditAction = "list" | "view";

/**
 * Appends one audit row: who (session staff user), what (list or view), which customer (null for the
 * list) and when. Throws CrmError "audit_failed" if the row cannot be written, so callers never
 * return customer data that was not audited.
 */
export function auditCrmAccess(db: Db, actor: { id: number }, action: CrmAuditAction, memberId: number | null, now: Date = new Date()) {
  try {
    db.prepare("INSERT INTO crm_access_audit (staff_user_id, action, member_id, created_at) VALUES (?, ?, ?, ?)")
      .run(actor.id, action, action === "list" ? null : memberId, now.toISOString());
  } catch {
    throw new CrmError("บันทึกประวัติการเข้าดูข้อมูลลูกค้าไม่สำเร็จ จึงไม่แสดงข้อมูล กรุณาลองใหม่หรือแจ้งผู้ดูแลระบบ", "audit_failed");
  }
}

export const CONTACT_LOG_RETENTION_MONTHS = 12;

/** The moment 12 calendar months before `now` (UTC). Contact logs created before it are purged. */
export function contactLogRetentionStart(now: Date = new Date()): string {
  const d = new Date(now.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - CONTACT_LOG_RETENTION_MONTHS);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString();
}

/**
 * Deletes contact log entries older than 12 months. The do-not-contact status is stored in
 * member_do_not_contact and is not touched. Returns the number of deleted rows.
 */
export function purgeExpiredCrmContactLogs(db: Db, now: Date = new Date()): number {
  const r = db.prepare("DELETE FROM member_contact_logs WHERE created_at < ?").run(contactLogRetentionStart(now));
  return Number(r.changes);
}

export const CRM_LABELS = ["new30", "never", "lapsed"] as const;
export type CrmLabel = (typeof CRM_LABELS)[number];
export type CrmTierFilter = "all" | "MEMBER" | "BO";
export type CrmPeriod = "all" | "30" | "90" | "365";
export const CRM_PAGE_SIZE = 25;
const DAY_MS = 24 * 3600_000;

export const CONTACT_TYPES = ["service", "promotion"] as const;
export const CONTACT_CHANNELS = ["phone", "line", "in_store", "email", "other"] as const;
export const CONTACT_OUTCOMES = ["reached", "no_answer", "line_sent", "do_not_contact", "other"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];
export type ContactOutcome = (typeof CONTACT_OUTCOMES)[number];
export const CONTACT_NOTE_MAX = 200;

/**
 * NLIGHT_CRM_SINCE: bills created before this moment are ignored by CRM (alpha/test bills).
 * Accepts an ISO date ("2027-03-01", read as 00:00 Bangkok time) or an ISO date-time with zone.
 * Required: an empty or unset value fails closed with CrmError "missing_cutoff" so alpha/test bills can
 * never be counted by accident. Tests and demos set it explicitly. An invalid value also fails closed.
 */
export function crmSinceCutoff(raw: string | undefined = process.env.NLIGHT_CRM_SINCE): string {
  const v = (raw ?? "").trim();
  if (!v) {
    throw new CrmError(
      "ยังไม่ได้ตั้งค่า NLIGHT_CRM_SINCE หน้าประวัติลูกค้าจึงยังไม่เปิดใช้ กรุณาตั้งเป็นวันเริ่มนับบิลจริง เช่น 2027-03-01",
      "missing_cutoff",
    );
  }
  let iso: string;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) iso = `${v}T00:00:00+07:00`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v)) iso = v;
  else throw new CrmError("NLIGHT_CRM_SINCE ไม่ถูกต้อง ใช้รูปแบบ 2027-03-01 หรือ 2027-03-01T00:00:00+07:00", "bad_cutoff");
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new CrmError("NLIGHT_CRM_SINCE ไม่ถูกต้อง", "bad_cutoff");
  return new Date(t).toISOString();
}

export type CrmCustomerRow = {
  id: number;
  member_code: string;
  display_code: string;
  display_name: string;
  tier: "MEMBER" | "BO" | "NONE";
  status: "active" | "inactive";
  joined_at: string;
  last_purchase_at: string | null;
  purchase_count: number;
  net_spend_satang: number;
  marketing_opt_in: boolean;
  has_consent_record: boolean;
  do_not_contact: boolean;
  labels: CrmLabel[];
};

export type CrmListQuery = {
  labels?: string[];
  tier?: string;
  q?: string;
  period?: string;
  page?: string | number;
};

export type CrmListResult = {
  rows: CrmCustomerRow[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
  labels: CrmLabel[];
  tier: CrmTierFilter;
  period: CrmPeriod;
  q: string;
  /** True when the list is a contact list (never bought / lapsed) that hides do-not-contact members. */
  contactList: boolean;
  hiddenDoNotContact: number;
  cutoff: string;
};

type RawRow = {
  id: number;
  member_code: string;
  display_name: string;
  tier: string;
  status: "active" | "inactive";
  joined_at: string;
  phone_normalized: string | null;
  last_purchase_at: string | null;
  lifetime_count: number;
  purchase_count: number;
  net_spend_satang: number;
  marketing_opt_in: number | null;
  do_not_contact: number;
};

/**
 * Per-bill facts: refunded satang and whether every line was returned in full.
 * Fully returned = the bill has lines and no line still has unreturned quantity.
 */
const BILL_FACTS = `
  SELECT s.id, s.customer_member_id, s.created_at, s.total_satang, s.voided_at,
         COALESCE((SELECT SUM(r.refund_total_satang) FROM returns r WHERE r.sale_id = s.id), 0) AS refunded_satang,
         (EXISTS (SELECT 1 FROM sale_lines l WHERE l.sale_id = s.id)
          AND NOT EXISTS (
            SELECT 1 FROM sale_lines l WHERE l.sale_id = s.id
              AND l.qty > COALESCE((SELECT SUM(rl.qty) FROM return_lines rl WHERE rl.sale_line_id = l.id), 0)
          )) AS fully_returned
  FROM sales s
  WHERE s.customer_member_id IS NOT NULL`;

function customerRows(db: Db, opts: { now: Date; cutoff: string; periodFrom: string | null }): RawRow[] {
  const cutoff = opts.cutoff;
  const periodFrom = opts.periodFrom ?? "";
  return db
    .prepare(
      `WITH bills AS (${BILL_FACTS}),
       counted AS (
         SELECT * FROM bills WHERE voided_at IS NULL AND fully_returned = 0 AND created_at >= ?
       )
       SELECT m.id, m.member_code, m.display_name, m.tier, m.status, m.joined_at, m.phone_normalized,
         (SELECT MAX(c.created_at) FROM counted c WHERE c.customer_member_id = m.id) AS last_purchase_at,
         (SELECT COUNT(*) FROM counted c WHERE c.customer_member_id = m.id) AS lifetime_count,
         (SELECT COUNT(*) FROM counted c WHERE c.customer_member_id = m.id AND c.created_at >= ?) AS purchase_count,
         COALESCE((SELECT SUM(c.total_satang - c.refunded_satang) FROM counted c
                   WHERE c.customer_member_id = m.id AND c.created_at >= ?), 0) AS net_spend_satang,
         (SELECT mc.marketing_opt_in FROM member_consents mc WHERE mc.member_id = m.id ORDER BY mc.id DESC LIMIT 1) AS marketing_opt_in,
         EXISTS (SELECT 1 FROM member_do_not_contact dnc WHERE dnc.member_id = m.id) AS do_not_contact
       FROM members m
       ORDER BY m.id`,
    )
    .all(cutoff, periodFrom, periodFrom) as RawRow[];
}

function labelsFor(r: { joined_at: string; lifetime_count: number; last_purchase_at: string | null }, now: Date): CrmLabel[] {
  const out: CrmLabel[] = [];
  const joined = Date.parse(r.joined_at);
  if (!Number.isNaN(joined) && now.getTime() - joined <= 30 * DAY_MS) out.push("new30");
  if (r.lifetime_count === 0) out.push("never");
  else if (r.last_purchase_at && now.getTime() - Date.parse(r.last_purchase_at) > 30 * DAY_MS) out.push("lapsed");
  return out;
}

function tierOf(t: string): CrmCustomerRow["tier"] {
  const u = (t ?? "").trim().toUpperCase();
  return u === "MEMBER" || u === "BO" ? u : "NONE";
}

function toRow(r: RawRow, now: Date): CrmCustomerRow {
  return {
    id: r.id,
    member_code: r.member_code,
    display_code: formatMemberCode(r.member_code),
    display_name: r.display_name,
    tier: tierOf(r.tier),
    status: r.status,
    joined_at: r.joined_at,
    last_purchase_at: r.last_purchase_at,
    purchase_count: r.purchase_count,
    net_spend_satang: r.net_spend_satang,
    marketing_opt_in: r.marketing_opt_in === 1,
    has_consent_record: r.marketing_opt_in !== null,
    do_not_contact: r.do_not_contact === 1,
    labels: labelsFor(r, now),
  };
}

function periodStart(period: CrmPeriod, now: Date): string | null {
  if (period === "all") return null;
  return new Date(now.getTime() - Number(period) * DAY_MS).toISOString();
}

/** Manager customer list with stackable labels, a Member/BO selector, search and pagination. */
export function listCrmCustomers(
  db: Db,
  actor: CrmActor,
  query: CrmListQuery = {},
  now: Date = new Date(),
  cutoffRaw?: string,
): CrmListResult {
  assertCrmManager(actor);
  const cutoff = crmSinceCutoff(cutoffRaw);
  purgeExpiredCrmContactLogs(db, now);
  const labels = CRM_LABELS.filter((l) => (query.labels ?? []).includes(l));
  const tier: CrmTierFilter = query.tier === "MEMBER" || query.tier === "BO" ? query.tier : "all";
  const period: CrmPeriod = query.period === "30" || query.period === "90" || query.period === "365" ? query.period : "all";
  const q = String(query.q ?? "").trim().slice(0, 40);

  let rows = customerRows(db, { now, cutoff, periodFrom: periodStart(period, now) }).map((r) => ({
    raw: r,
    row: toRow(r, now),
  }));
  if (tier !== "all") rows = rows.filter((x) => x.row.tier === tier);
  // Selected labels are combined with AND, so "new 30 days" + "never bought" shows the overlap.
  for (const l of labels) rows = rows.filter((x) => x.row.labels.includes(l));
  if (q) {
    const phone = normalizePhone(q);
    const code = normalizeCode(q);
    rows = rows.filter((x) =>
      phone ? x.raw.phone_normalized === phone : code.length > 0 && normalizeCode(x.row.member_code).includes(code),
    );
  }
  const contactList = labels.includes("never") || labels.includes("lapsed");
  let hiddenDoNotContact = 0;
  if (contactList) {
    const before = rows.length;
    rows = rows.filter((x) => !x.row.do_not_contact);
    hiddenDoNotContact = before - rows.length;
  }
  // Most recent buyers first, then never-bought members by newest join date.
  rows.sort((a, b) => {
    const la = a.row.last_purchase_at ?? "";
    const lb = b.row.last_purchase_at ?? "";
    if (la !== lb) return lb.localeCompare(la);
    return b.row.joined_at.localeCompare(a.row.joined_at) || b.row.id - a.row.id;
  });
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / CRM_PAGE_SIZE));
  const wanted = Math.floor(Number(query.page ?? 1)) || 1;
  const page = Math.min(Math.max(1, wanted), pages);
  const slice = rows.slice((page - 1) * CRM_PAGE_SIZE, page * CRM_PAGE_SIZE).map((x) => x.row);
  auditCrmAccess(db, actor, "list", null, now);
  return { rows: slice, total, page, pages, pageSize: CRM_PAGE_SIZE, labels, tier, period, q, contactList, hiddenDoNotContact, cutoff };
}

export type CrmBill = {
  id: number;
  receipt_no: string;
  created_at: string;
  total_satang: number;
  refunded_satang: number;
  status: "counted" | "voided" | "fully_returned" | "partially_returned" | "before_cutoff";
};

export type CrmContactLog = {
  id: number;
  contact_type: ContactType;
  channel: ContactChannel;
  outcome: ContactOutcome;
  note: string | null;
  created_at: string;
  staff_name: string;
};

export type CrmCustomerDetail = {
  customer: CrmCustomerRow & { sponsor_code: string | null };
  bills: CrmBill[];
  contacts: CrmContactLog[];
  cutoff: string;
};

/** Manager customer detail: profile summary, recent bills (latest 20) and the contact log. */
export function getCrmCustomer(
  db: Db,
  actor: CrmActor,
  memberId: number,
  now: Date = new Date(),
  cutoffRaw?: string,
): CrmCustomerDetail | null {
  assertCrmManager(actor);
  if (!Number.isSafeInteger(memberId) || memberId < 1) return null;
  const cutoff = crmSinceCutoff(cutoffRaw);
  purgeExpiredCrmContactLogs(db, now);
  const raw = customerRows(db, { now, cutoff, periodFrom: null }).find((r) => r.id === memberId);
  if (!raw) return null;
  const sponsor = db
    .prepare("SELECT s.member_code FROM members m LEFT JOIN members s ON s.id = m.sponsor_member_id WHERE m.id = ?")
    .get(memberId) as { member_code: string | null } | undefined;
  const bills = (
    db
      .prepare(
        `WITH bills AS (${BILL_FACTS})
         SELECT b.id, s.receipt_no, b.created_at, b.total_satang, b.refunded_satang, b.voided_at, b.fully_returned
         FROM bills b JOIN sales s ON s.id = b.id
         WHERE b.customer_member_id = ? ORDER BY b.created_at DESC, b.id DESC LIMIT 20`,
      )
      .all(memberId) as {
      id: number;
      receipt_no: string;
      created_at: string;
      total_satang: number;
      refunded_satang: number;
      voided_at: string | null;
      fully_returned: number;
    }[]
  ).map((b): CrmBill => ({
    id: b.id,
    receipt_no: b.receipt_no,
    created_at: b.created_at,
    total_satang: b.total_satang,
    refunded_satang: b.refunded_satang,
    status:
      cutoff && b.created_at < cutoff
        ? "before_cutoff"
        : b.voided_at
          ? "voided"
          : b.fully_returned
            ? "fully_returned"
            : b.refunded_satang > 0
              ? "partially_returned"
              : "counted",
  }));
  const contacts = db
    .prepare(
      `SELECT cl.id, cl.contact_type, cl.channel, cl.outcome, cl.note, cl.created_at, u.display_name AS staff_name
       FROM member_contact_logs cl JOIN users u ON u.id = cl.staff_user_id
       WHERE cl.member_id = ? ORDER BY cl.id DESC LIMIT 50`,
    )
    .all(memberId) as CrmContactLog[];
  auditCrmAccess(db, actor, "view", memberId, now);
  return {
    customer: { ...toRow(raw, now), sponsor_code: sponsor?.member_code ? formatMemberCode(sponsor.member_code) : null },
    bills,
    contacts,
    cutoff,
  };
}

/**
 * Appends a contact log entry. Promotional contact is refused for members whose latest marketing
 * consent is not "opted in", and for members who asked not to be contacted. Outcome "do_not_contact"
 * flags the member. Error messages never repeat the note text.
 */
export function addCrmContactLog(
  db: Db,
  actor: CrmActor,
  input: { memberId: number; contactType: string; channel: string; outcome: string; note?: string | null },
  now: Date = new Date(),
): { id: number; doNotContact: boolean } {
  assertCrmManager(actor);
  const memberId = Number(input.memberId);
  if (!Number.isSafeInteger(memberId) || memberId < 1) throw new CrmError("ไม่พบสมาชิก", "no_member");
  const contactType = String(input.contactType ?? "");
  const channel = String(input.channel ?? "");
  const outcome = String(input.outcome ?? "");
  if (!(CONTACT_TYPES as readonly string[]).includes(contactType)) throw new CrmError("กรุณาเลือกประเภทการติดต่อ", "bad_type");
  if (!(CONTACT_CHANNELS as readonly string[]).includes(channel)) throw new CrmError("กรุณาเลือกช่องทางติดต่อ", "bad_channel");
  if (!(CONTACT_OUTCOMES as readonly string[]).includes(outcome)) throw new CrmError("กรุณาเลือกผลการติดต่อ", "bad_outcome");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if ([...note].length > CONTACT_NOTE_MAX) {
    throw new CrmError(`หมายเหตุยาวเกิน ${CONTACT_NOTE_MAX} ตัวอักษร`, "note_too_long");
  }
  purgeExpiredCrmContactLogs(db, now);
  return tx(db, () => {
    const staffId = actor.id;
    const m = db.prepare("SELECT id FROM members WHERE id = ?").get(memberId) as { id: number } | undefined;
    if (!m) throw new CrmError("ไม่พบสมาชิก", "no_member");
    // Recording that a customer asked not to be contacted is always allowed, whatever the contact
    // type and whether or not the member opted in to marketing.
    if (contactType === "promotion" && outcome !== "do_not_contact") {
      const consent = db
        .prepare("SELECT marketing_opt_in FROM member_consents WHERE member_id = ? ORDER BY id DESC LIMIT 1")
        .get(memberId) as { marketing_opt_in: number } | undefined;
      if (consent?.marketing_opt_in !== 1) {
        throw new CrmError("สมาชิกนี้ไม่ได้ยินยอมรับข่าวสารการตลาด บันทึกได้เฉพาะการติดต่อเรื่องบริการ", "no_marketing_consent");
      }
      const dnc = db
        .prepare("SELECT 1 AS x FROM member_do_not_contact WHERE member_id = ? LIMIT 1")
        .get(memberId);
      if (dnc) throw new CrmError("สมาชิกนี้ขอไม่ให้ติดต่อ บันทึกการติดต่อโปรโมชันไม่ได้", "do_not_contact");
    }
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO member_contact_logs (member_id, staff_user_id, contact_type, channel, outcome, note, do_not_contact, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(memberId, staffId, contactType, channel, outcome, note || null, outcome === "do_not_contact" ? 1 : 0, now.toISOString());
    if (outcome === "do_not_contact") {
      db.prepare("INSERT OR IGNORE INTO member_do_not_contact (member_id, staff_user_id, created_at) VALUES (?, ?, ?)")
        .run(memberId, staffId, now.toISOString());
    }
    return { id: Number(lastInsertRowid), doNotContact: outcome === "do_not_contact" };
  });
}
