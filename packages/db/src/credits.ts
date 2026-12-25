import { type Db, nowIso } from "./connection.ts";

export type Rule = { id: number; version_label: string; rate_bp: number; effective_from: string };

/** The approved rule in force at `at`, or null when the owner has not approved any rule yet. */
export function ruleInForce(db: Db, at: string): Rule | null {
  return (
    (db.prepare(
      `SELECT id, version_label, rate_bp, effective_from FROM membership_rules
       WHERE status = 'approved' AND effective_from <= ? ORDER BY effective_from DESC, id DESC LIMIT 1`,
    ).get(at) as Rule | undefined) ?? null
  );
}

/** Credit for a basis under a rule; rounds half away from zero to the satang. */
const creditFor = (basis: number, rule: Rule) => Math.sign(basis) * Math.round((Math.abs(basis) * rule.rate_bp) / 10000);

/**
 * Called inside the checkout transaction: one accrual per non-simulation sale line for the selling member.
 * Simulation lines (flowers) are excluded from member credits. BV/PV on those lines stay as snapshots only.
 * Without an approved rule the line is attributed with amount NULL ("awaiting_rules").
 */
export function accrueForSale(db: Db, saleId: number, sellingMemberId: number, at: string) {
  const rule = ruleInForce(db, at);
  const lines = db
    .prepare("SELECT id, line_total_satang, simulation FROM sale_lines WHERE sale_id = ?")
    .all(saleId) as { id: number; line_total_satang: number; simulation: number }[];
  const ins = db.prepare(
    `INSERT INTO member_credits (member_id, kind, sale_line_id, basis_satang, rule_id, amount_satang, status, created_at)
     VALUES (?, 'accrual', ?, ?, ?, ?, ?, ?)`,
  );
  for (const l of lines) {
    if (l.simulation) continue;
    ins.run(
      sellingMemberId,
      l.id,
      l.line_total_satang,
      rule?.id ?? null,
      rule ? creditFor(l.line_total_satang, rule) : null,
      rule ? "calculated" : "awaiting_rules",
      at,
    );
  }
}

/**
 * Called inside the return transaction: reverses the refunded share of the original accrual,
 * under the same rule version the accrual used, linked to both the receipt line and the return line.
 * No-op when the sale line was simulation-only (no accrual was written).
 */
export function reverseForReturnLine(db: Db, saleLineId: number, returnLineId: number, refundSatang: number) {
  const accrual = db
    .prepare("SELECT member_id, rule_id FROM member_credits WHERE sale_line_id = ? AND kind = 'accrual'")
    .get(saleLineId) as { member_id: number; rule_id: number | null } | undefined;
  if (!accrual) return;
  const rule = accrual.rule_id
    ? (db.prepare("SELECT id, version_label, rate_bp, effective_from FROM membership_rules WHERE id = ?").get(accrual.rule_id) as Rule)
    : null;
  db.prepare(
    `INSERT INTO member_credits (member_id, kind, sale_line_id, return_line_id, basis_satang, rule_id, amount_satang, status, created_at)
     VALUES (?, 'reversal', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    accrual.member_id,
    saleLineId,
    returnLineId,
    -refundSatang,
    rule?.id ?? null,
    rule ? creditFor(-refundSatang, rule) : null,
    rule ? "calculated" : "awaiting_rules",
    nowIso(),
  );
}

/**
 * Called inside the full-bill void transaction: reverses every accrual created for `saleId`
 * in full (basis_satang and amount_satang), with return_line_id = NULL.
 */
export function reverseForVoidSale(db: Db, saleId: number, at: string) {
  const accruals = db
    .prepare(
      `SELECT c.member_id, c.sale_line_id, c.basis_satang, c.rule_id, c.amount_satang, c.status
       FROM member_credits c
       JOIN sale_lines l ON l.id = c.sale_line_id
       WHERE l.sale_id = ? AND c.kind = 'accrual'
       ORDER BY l.line_no`,
    )
    .all(saleId) as {
      member_id: number;
      sale_line_id: number;
      basis_satang: number;
      rule_id: number | null;
      amount_satang: number | null;
      status: "awaiting_rules" | "calculated";
    }[];
  const ins = db.prepare(
    `INSERT INTO member_credits (member_id, kind, sale_line_id, return_line_id, basis_satang, rule_id, amount_satang, status, created_at)
     VALUES (?, 'reversal', ?, NULL, ?, ?, ?, ?, ?)`,
  );
  for (const a of accruals) {
    ins.run(
      a.member_id,
      a.sale_line_id,
      -a.basis_satang,
      a.rule_id,
      a.amount_satang === null ? null : -a.amount_satang,
      a.status,
      at,
    );
  }
}

/** Owner approval of a rule version (from the CLI). Effective date must not be in the past for new sales to use it. */
export function approveRule(db: Db, r: { label: string; rateBp: number; effectiveFrom: string; approvedBy: string; notes?: string }) {
  if (!Number.isInteger(r.rateBp) || r.rateBp < 0 || r.rateBp > 10000) throw new Error("rate_bp must be an integer 0–10000");
  if (!/^\d{4}-\d{2}-\d{2}/.test(r.effectiveFrom)) throw new Error("effective date must be YYYY-MM-DD");
  if (!r.approvedBy.trim()) throw new Error("approved-by is required");
  db.prepare(
    `INSERT INTO membership_rules (version_label, status, rate_bp, effective_from, approved_by, approved_at, notes)
     VALUES (?, 'approved', ?, ?, ?, ?, ?)`,
  ).run(r.label, r.rateBp, new Date(`${r.effectiveFrom.slice(0, 10)}T00:00:00+07:00`).toISOString(), r.approvedBy, nowIso(), r.notes ?? null);
}

export function listRules(db: Db) {
  return db.prepare("SELECT * FROM membership_rules ORDER BY effective_from").all() as (Rule & {
    status: string; approved_by: string; approved_at: string; notes: string | null;
  })[];
}
