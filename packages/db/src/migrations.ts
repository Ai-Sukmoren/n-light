import type { DatabaseSync } from "node:sqlite";

/**
 * Forward-only, numbered migrations. Each runs once inside a transaction and is recorded in
 * schema_migrations. To change the schema, append a new entry; never edit an applied one.
 * Rollback = restore the backup taken before migrating (see README).
 *
 * Money is integer satang (1 baht = 100 satang). Times are UTC ISO-8601 text.
 */
export const migrations: { id: string; sql: string }[] = [
  {
    id: "001_initial",
    sql: `
-- Staff who use the POS. A staff member may also be a member (users.member_id).
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('cashier', 'manager')),
  member_id INTEGER REFERENCES members(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE staff_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
) STRICT;

-- Members. sponsor_member_id records who introduced them; it never creates credit by itself.
CREATE TABLE members (
  id INTEGER PRIMARY KEY,
  member_code TEXT UNIQUE,
  display_name TEXT NOT NULL,
  phone TEXT,
  sponsor_member_id INTEGER REFERENCES members(id),
  password_hash TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  joined_at TEXT NOT NULL,
  created_by_user_id INTEGER REFERENCES users(id),
  CHECK (sponsor_member_id IS NULL OR sponsor_member_id <> id)
) STRICT;

CREATE TABLE member_sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  expires_at TEXT NOT NULL
) STRICT;

-- Failed sign-in counter for staff and member logins.
CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  locked_until TEXT
) STRICT;

-- Stock on hand per SKU (SKUs and prices live in data/products.xlsx).
CREATE TABLE stock (
  sku TEXT PRIMARY KEY,
  qty INTEGER NOT NULL CHECK (qty >= 0)
) STRICT;

CREATE TABLE sales (
  id INTEGER PRIMARY KEY,
  receipt_no TEXT UNIQUE,
  -- One key per cart: a retried or double-clicked checkout returns the first sale.
  idempotency_key TEXT NOT NULL UNIQUE,
  cashier_user_id INTEGER NOT NULL REFERENCES users(id),
  customer_member_id INTEGER REFERENCES members(id),  -- the buyer, when they are a member
  selling_member_id INTEGER REFERENCES members(id),   -- the member credited for this sale
  subtotal_satang INTEGER NOT NULL CHECK (subtotal_satang >= 0),
  discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
  total_satang INTEGER NOT NULL CHECK (total_satang >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer')),
  cash_received_satang INTEGER,
  change_satang INTEGER,
  created_at TEXT NOT NULL,
  CHECK (total_satang = subtotal_satang - discount_satang)
) STRICT;

-- Prices, names and discounts exactly as they were at checkout.
CREATE TABLE sale_lines (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  line_no INTEGER NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL,
  unit_price_satang INTEGER NOT NULL CHECK (unit_price_satang >= 0),
  qty INTEGER NOT NULL CHECK (qty > 0),
  discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
  line_total_satang INTEGER NOT NULL CHECK (line_total_satang >= 0),
  UNIQUE (sale_id, line_no),
  CHECK (line_total_satang = unit_price_satang * qty - discount_satang)
) STRICT;

CREATE TABLE returns (
  id INTEGER PRIMARY KEY,
  return_no TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  handled_by_user_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  refund_method TEXT NOT NULL CHECK (refund_method IN ('cash', 'transfer')),
  refund_total_satang INTEGER NOT NULL CHECK (refund_total_satang >= 0),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE return_lines (
  id INTEGER PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES returns(id),
  sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  restock INTEGER NOT NULL CHECK (restock IN (0, 1)),
  refund_satang INTEGER NOT NULL CHECK (refund_satang >= 0)
) STRICT;

CREATE TABLE stock_movements (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('sale', 'return', 'receive', 'count')),
  sale_line_id INTEGER REFERENCES sale_lines(id),
  return_line_id INTEGER REFERENCES return_lines(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT,
  created_at TEXT NOT NULL
) STRICT;

-- Owner-approved membership rules. Until one is approved, credits are attributed but not calculated.
CREATE TABLE membership_rules (
  id INTEGER PRIMARY KEY,
  version_label TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('approved', 'retired')),
  rate_bp INTEGER NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000), -- basis points of a line's net amount
  effective_from TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  notes TEXT
) STRICT;

-- One accrual per credited sale line; one reversal per returned line. amount is NULL until rules exist.
CREATE TABLE member_credits (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('accrual', 'reversal')),
  sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id),
  return_line_id INTEGER REFERENCES return_lines(id),
  basis_satang INTEGER NOT NULL,
  rule_id INTEGER REFERENCES membership_rules(id),
  amount_satang INTEGER,
  status TEXT NOT NULL CHECK (status IN ('awaiting_rules', 'calculated')),
  created_at TEXT NOT NULL,
  CHECK ((kind = 'accrual') = (return_line_id IS NULL)),
  CHECK ((status = 'calculated') = (rule_id IS NOT NULL AND amount_satang IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX member_credits_one_accrual ON member_credits(sale_line_id) WHERE kind = 'accrual';
CREATE UNIQUE INDEX member_credits_one_reversal ON member_credits(return_line_id) WHERE kind = 'reversal';

-- Member-curated product lists shared by link. Items are SKUs; only public SKUs are ever shown.
CREATE TABLE collections (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (collection_id, sku)
) STRICT;

CREATE INDEX sales_created_at ON sales(created_at);
CREATE INDEX sales_selling_member ON sales(selling_member_id);
CREATE INDEX returns_created_at ON returns(created_at);
CREATE INDEX member_credits_member ON member_credits(member_id);
`,
  },
  {
    id: "002_bv_tier_discounts_simulation",
    sql: `
-- Member discount tier (app fail-closed → NONE when missing/unknown).
ALTER TABLE members ADD COLUMN tier TEXT NOT NULL DEFAULT 'MEMBER';

-- Quantities become centi-units (×100) so gram SKUs keep 2 decimal places.
CREATE TABLE stock_v2 (
  sku TEXT PRIMARY KEY,
  qty INTEGER NOT NULL CHECK (qty >= 0)
) STRICT;
INSERT INTO stock_v2 (sku, qty) SELECT sku, qty * 100 FROM stock;
DROP TABLE stock;
ALTER TABLE stock_v2 RENAME TO stock;

-- Sale lines: list vs paid unit, BV/PV snapshot, simulation flag; qty in centi-units.
-- Legacy bill-level discount shares are kept as discount_satang; new sales use tier %.
CREATE TABLE sale_lines_v2 (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  line_no INTEGER NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL,
  list_price_satang INTEGER NOT NULL CHECK (list_price_satang >= 0),
  unit_price_satang INTEGER NOT NULL CHECK (unit_price_satang >= 0),
  qty INTEGER NOT NULL CHECK (qty > 0),
  discount_pct INTEGER NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 15),
  discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
  line_total_satang INTEGER NOT NULL CHECK (line_total_satang >= 0),
  bv INTEGER NOT NULL DEFAULT 0 CHECK (bv >= 0),
  pv_deci INTEGER NOT NULL DEFAULT 0 CHECK (pv_deci >= 0),
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  simulation INTEGER NOT NULL DEFAULT 0 CHECK (simulation IN (0, 1)),
  UNIQUE (sale_id, line_no)
) STRICT;
INSERT INTO sale_lines_v2 (
  id, sale_id, line_no, sku, name, size, list_price_satang, unit_price_satang, qty,
  discount_pct, discount_satang, line_total_satang, bv, pv_deci, points, simulation
)
SELECT id, sale_id, line_no, sku, name, size,
       unit_price_satang, unit_price_satang, qty * 100,
       0, discount_satang, line_total_satang, 0, 0, 0, 0
FROM sale_lines;
DROP TABLE sale_lines;
ALTER TABLE sale_lines_v2 RENAME TO sale_lines;

CREATE TABLE return_lines_v2 (
  id INTEGER PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES returns(id),
  sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  restock INTEGER NOT NULL CHECK (restock IN (0, 1)),
  refund_satang INTEGER NOT NULL CHECK (refund_satang >= 0),
  points_reversed INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT INTO return_lines_v2 (id, return_id, sale_line_id, qty, restock, refund_satang, points_reversed)
SELECT id, return_id, sale_line_id, qty * 100, restock, refund_satang, 0 FROM return_lines;
DROP TABLE return_lines;
ALTER TABLE return_lines_v2 RENAME TO return_lines;

CREATE TABLE stock_movements_v2 (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('sale', 'return', 'receive', 'count')),
  sale_line_id INTEGER REFERENCES sale_lines(id),
  return_line_id INTEGER REFERENCES return_lines(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT,
  created_at TEXT NOT NULL
) STRICT;
INSERT INTO stock_movements_v2 (id, sku, delta, reason, sale_line_id, return_line_id, user_id, note, created_at)
SELECT id, sku, delta * 100, reason, sale_line_id, return_line_id, user_id, note, created_at FROM stock_movements;
DROP TABLE stock_movements;
ALTER TABLE stock_movements_v2 RENAME TO stock_movements;
`,
  },
  { id: "member-activation-beta-v1", sql: `CREATE TABLE member_activations (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_ms INTEGER NOT NULL,
    manager_id INTEGER NOT NULL REFERENCES users(id)
  ) STRICT;` },
  { id: "pos-shifts-v1", sql: `
CREATE TABLE pos_shifts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  opened_at TEXT NOT NULL,
  opening_satang INTEGER NOT NULL CHECK (opening_satang >= 0),
  closed_at TEXT,
  counted_satang INTEGER CHECK (counted_satang >= 0),
  expected_at_close_satang INTEGER,
  CHECK ((closed_at IS NULL AND counted_satang IS NULL AND expected_at_close_satang IS NULL)
      OR (closed_at IS NOT NULL AND counted_satang IS NOT NULL AND expected_at_close_satang IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX one_open_pos_shift_per_user ON pos_shifts(user_id) WHERE closed_at IS NULL;
CREATE INDEX pos_shifts_user_history ON pos_shifts(user_id, id);
CREATE TABLE pos_shift_cash (
  id INTEGER PRIMARY KEY,
  pos_shift_id INTEGER NOT NULL REFERENCES pos_shifts(id),
  actor_user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('paid_in', 'paid_out')),
  amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 250),
  created_at TEXT NOT NULL,
  request_key TEXT NOT NULL,
  UNIQUE(pos_shift_id, request_key)
) STRICT;
ALTER TABLE sales ADD COLUMN pos_shift_id INTEGER REFERENCES pos_shifts(id);
ALTER TABLE returns ADD COLUMN pos_shift_id INTEGER REFERENCES pos_shifts(id);
CREATE INDEX sales_pos_shift ON sales(pos_shift_id);
CREATE INDEX returns_pos_shift ON returns(pos_shift_id);
` },
  { id: "pos-split-tender-v1", sql: `
-- Keep historical cash/transfer rows intact. For mixed tenders, payment_method is the
-- legacy cash marker; split_transfer_satang is the authoritative mixed-tender flag.
ALTER TABLE sales ADD COLUMN split_transfer_satang INTEGER CHECK (
  split_transfer_satang IS NULL OR (
    payment_method = 'cash' AND split_transfer_satang > 0 AND split_transfer_satang < total_satang
    AND cash_received_satang IS NOT NULL AND change_satang IS NOT NULL AND change_satang >= 0
    AND cash_received_satang - change_satang = total_satang - split_transfer_satang
  )
);
` },
  { id: "pos-paired-staff-pin-v1", sql: `
CREATE TABLE pos_pin_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  paired_by INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX pos_pin_devices_owner ON pos_pin_devices(paired_by);
CREATE TABLE pos_staff_pins (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pin_digest TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL
) STRICT;
ALTER TABLE staff_sessions ADD COLUMN pin_device_id INTEGER REFERENCES pos_pin_devices(id) ON DELETE CASCADE;
CREATE INDEX staff_sessions_pin_device ON staff_sessions(pin_device_id);
CREATE TRIGGER revoke_pin_device_attempts AFTER DELETE ON pos_pin_devices
BEGIN
  DELETE FROM login_attempts WHERE key = 'staff-pin-device:' || OLD.id
    OR key LIKE ('staff-pin-device:' || OLD.id || ':user:%');
END;
CREATE TRIGGER revoke_staff_pin_on_account_change AFTER UPDATE OF password_hash, role, active ON users
WHEN OLD.password_hash IS NOT NEW.password_hash OR OLD.role IS NOT NEW.role OR OLD.active IS NOT NEW.active
BEGIN
  DELETE FROM pos_staff_pins WHERE user_id = NEW.id;
  DELETE FROM pos_pin_devices WHERE paired_by = NEW.id;
  DELETE FROM staff_sessions WHERE user_id = NEW.id AND pin_device_id IS NOT NULL;
END;
` },
  { id: "pos-parked-carts-v1", sql: `CREATE TABLE parked_carts (
    id TEXT PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    basket TEXT NOT NULL CHECK (json_valid(basket)),
    created_ms INTEGER NOT NULL,
    claimant TEXT
  ) STRICT;
  CREATE INDEX parked_carts_owner ON parked_carts (owner_id, created_ms) WHERE claimant IS NULL;` },
  { id: "pos-card-tender-v1", sql: `
CREATE TABLE sales_card_v1 (
  id INTEGER PRIMARY KEY,
  receipt_no TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  cashier_user_id INTEGER NOT NULL REFERENCES users(id),
  customer_member_id INTEGER REFERENCES members(id),
  selling_member_id INTEGER REFERENCES members(id),
  subtotal_satang INTEGER NOT NULL CHECK (subtotal_satang >= 0),
  discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
  total_satang INTEGER NOT NULL CHECK (total_satang >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer', 'card')),
  cash_received_satang INTEGER,
  change_satang INTEGER,
  created_at TEXT NOT NULL,
  pos_shift_id INTEGER REFERENCES pos_shifts(id),
  split_transfer_satang INTEGER CHECK (
    split_transfer_satang IS NULL OR (
      payment_method = 'cash' AND split_transfer_satang > 0 AND split_transfer_satang < total_satang
      AND cash_received_satang IS NOT NULL AND change_satang IS NOT NULL AND change_satang >= 0
      AND cash_received_satang - change_satang = total_satang - split_transfer_satang
    )
  ),
  CHECK (total_satang = subtotal_satang - discount_satang),
  CHECK (payment_method <> 'card' OR (
    total_satang > 0 AND cash_received_satang IS NULL AND change_satang IS NULL AND split_transfer_satang IS NULL
  ))
) STRICT;
INSERT INTO sales_card_v1 (id, receipt_no, idempotency_key, cashier_user_id, customer_member_id, selling_member_id,
  subtotal_satang, discount_satang, total_satang, payment_method, cash_received_satang, change_satang,
  created_at, pos_shift_id, split_transfer_satang)
SELECT id, receipt_no, idempotency_key, cashier_user_id, customer_member_id, selling_member_id,
  subtotal_satang, discount_satang, total_satang, payment_method, cash_received_satang, change_satang,
  created_at, pos_shift_id, split_transfer_satang FROM sales;
DROP TABLE sales;
ALTER TABLE sales_card_v1 RENAME TO sales;
CREATE INDEX sales_created_at ON sales(created_at);
CREATE INDEX sales_selling_member ON sales(selling_member_id);
CREATE INDEX sales_pos_shift ON sales(pos_shift_id);
CREATE TEMP TABLE card_fk_guard (bad INTEGER CHECK (bad = 0));
INSERT INTO card_fk_guard SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE card_fk_guard;
` },
  { id: "pos-item-split-v1", sql: `CREATE TABLE pos_item_split_plans (
    id TEXT PRIMARY KEY,
    cashier_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE pos_item_split_children (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES pos_item_split_plans(id),
    ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 1 AND 10),
    basket TEXT NOT NULL CHECK (json_valid(basket)),
    total_satang INTEGER NOT NULL CHECK (total_satang > 0),
    UNIQUE(plan_id,ordinal)
  ) STRICT;
  CREATE INDEX pos_item_split_owner ON pos_item_split_plans(cashier_id,created_at);` },
  {
    // Website v1 compliance: date of birth for the age >= 20 check (nullable for members created before
    // this migration) and an append-only record of Privacy Notice acknowledgement and Marketing Consent.
    id: "website-v1-compliance-v1",
    sql: `
ALTER TABLE members ADD COLUMN date_of_birth TEXT
  CHECK (date_of_birth IS NULL OR date_of_birth GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');

CREATE TABLE member_consents (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  privacy_notice_version TEXT NOT NULL CHECK (length(privacy_notice_version) > 0),
  privacy_accepted_at TEXT NOT NULL,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (marketing_opt_in IN (0, 1)),
  marketing_updated_at TEXT,
  channel TEXT NOT NULL DEFAULT 'activate'
) STRICT;
CREATE INDEX member_consents_member ON member_consents(member_id, id);
`,
  },
  { id: "pos-founding-coupon-v1", sql: `
-- Founding Annual Pass Wave 1 coupons: 4 single-use coupons per member, ฿250 each, min spend ฿1,000.
-- Money columns are satang (discount_amount 25000 = ฿250, min_spend 100000 = ฿1,000).
CREATE TABLE member_coupons (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  campaign TEXT NOT NULL CHECK (campaign IN ('FOUNDING_WAVE_1')),
  member_id INTEGER NOT NULL REFERENCES members(id),
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 4),
  discount_amount INTEGER NOT NULL CHECK (discount_amount > 0),
  min_spend INTEGER NOT NULL CHECK (min_spend >= 0),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'REDEEMED', 'VOIDED')),
  sale_id INTEGER REFERENCES sales(id),
  redeemed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (member_id, campaign, slot),
  CHECK ((status = 'REDEEMED') = (sale_id IS NOT NULL)),
  CHECK ((status = 'REDEEMED') = (redeemed_at IS NOT NULL))
) STRICT;
CREATE INDEX member_coupons_member ON member_coupons(member_id, campaign, status);
-- One bill can redeem at most one coupon.
CREATE UNIQUE INDEX member_coupons_one_per_sale ON member_coupons(sale_id) WHERE sale_id IS NOT NULL;

-- Additive columns; existing rows keep coupon_discount 0 and NULL codes.
-- sales.discount_satang includes the coupon, so total_satang = subtotal_satang - discount_satang still holds.
ALTER TABLE sales ADD COLUMN coupon_code TEXT;
ALTER TABLE sales ADD COLUMN coupon_discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (coupon_discount_satang >= 0);
-- Coupon share of each line (for reporting and later void/refund handling). Line money totals stay before the coupon.
ALTER TABLE sale_lines ADD COLUMN coupon_discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (coupon_discount_satang >= 0);
-- Line PV actually earned, in tenths, after any coupon scaling. NULL on older rows = unit pv_deci × qty.
ALTER TABLE sale_lines ADD COLUMN pv_earned_deci INTEGER CHECK (pv_earned_deci IS NULL OR pv_earned_deci >= 0);
` },
  { id: "pos-returns-void-v1", sql: `
-- Full-bill void audit columns on sales (never delete financial records).
ALTER TABLE sales ADD COLUMN voided_at TEXT;
ALTER TABLE sales ADD COLUMN voided_by INTEGER REFERENCES users(id);
ALTER TABLE sales ADD COLUMN void_reason TEXT;

-- Allow 'card' refund_method on returns (alongside existing 'cash' and 'transfer').
CREATE TABLE returns_v2 (
  id INTEGER PRIMARY KEY,
  return_no TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  handled_by_user_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  refund_method TEXT NOT NULL CHECK (refund_method IN ('cash', 'transfer', 'card')),
  refund_total_satang INTEGER NOT NULL CHECK (refund_total_satang >= 0),
  created_at TEXT NOT NULL,
  pos_shift_id INTEGER REFERENCES pos_shifts(id)
) STRICT;
INSERT INTO returns_v2 (id, return_no, idempotency_key, sale_id, handled_by_user_id, reason, refund_method, refund_total_satang, created_at, pos_shift_id)
SELECT id, return_no, idempotency_key, sale_id, handled_by_user_id, reason, refund_method, refund_total_satang, created_at, pos_shift_id FROM returns;
DROP TABLE returns;
ALTER TABLE returns_v2 RENAME TO returns;
CREATE INDEX returns_created_at ON returns(created_at);
CREATE INDEX returns_pos_shift ON returns(pos_shift_id);

-- Allow 'void' stock movement reason when full-bill void restores inventory.
CREATE TABLE stock_movements_v3 (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('sale', 'return', 'void', 'receive', 'count')),
  sale_line_id INTEGER REFERENCES sale_lines(id),
  return_line_id INTEGER REFERENCES return_lines(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT,
  created_at TEXT NOT NULL
) STRICT;
INSERT INTO stock_movements_v3 (id, sku, delta, reason, sale_line_id, return_line_id, user_id, note, created_at)
SELECT id, sku, delta, reason, sale_line_id, return_line_id, user_id, note, created_at FROM stock_movements;
DROP TABLE stock_movements;
ALTER TABLE stock_movements_v3 RENAME TO stock_movements;

-- Allow void reversals in member_credits (kind='reversal' with return_line_id IS NULL, at most one per sale_line).
CREATE TABLE member_credits_v2 (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('accrual', 'reversal')),
  sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id),
  return_line_id INTEGER REFERENCES return_lines(id),
  basis_satang INTEGER NOT NULL,
  rule_id INTEGER REFERENCES membership_rules(id),
  amount_satang INTEGER,
  status TEXT NOT NULL CHECK (status IN ('awaiting_rules', 'calculated')),
  created_at TEXT NOT NULL,
  CHECK (kind <> 'accrual' OR return_line_id IS NULL),
  CHECK ((status = 'calculated') = (rule_id IS NOT NULL AND amount_satang IS NOT NULL))
) STRICT;
INSERT INTO member_credits_v2 (id, member_id, kind, sale_line_id, return_line_id, basis_satang, rule_id, amount_satang, status, created_at)
SELECT id, member_id, kind, sale_line_id, return_line_id, basis_satang, rule_id, amount_satang, status, created_at FROM member_credits;
DROP TABLE member_credits;
ALTER TABLE member_credits_v2 RENAME TO member_credits;
CREATE INDEX member_credits_member ON member_credits(member_id);
CREATE UNIQUE INDEX member_credits_one_accrual ON member_credits(sale_line_id) WHERE kind = 'accrual';
CREATE UNIQUE INDEX member_credits_one_reversal ON member_credits(return_line_id) WHERE kind = 'reversal' AND return_line_id IS NOT NULL;
CREATE UNIQUE INDEX member_credits_one_void_reversal ON member_credits(sale_line_id) WHERE kind = 'reversal' AND return_line_id IS NULL;

CREATE TEMP TABLE void_fk_guard (bad INTEGER CHECK (bad = 0));
INSERT INTO void_fk_guard SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE void_fk_guard;
` },
  { id: "member-phone-unique-v1", sql: `
-- Canonical Thai mobile number per member, so one phone number maps to one account.
-- The phone itself is never returned to uplines, downlines or public pages (PDPA).
ALTER TABLE members ADD COLUMN phone_normalized TEXT;

-- Backfill: strip spaces / hyphens / parentheses / dots, then 0[689]XXXXXXXX, +66[689]XXXXXXXX
-- and 66[689]XXXXXXXX all become 0[689]XXXXXXXX. Anything else stays NULL.
UPDATE members SET phone_normalized = (
  SELECT CASE WHEN c GLOB '0[689][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' THEN c END
  FROM (SELECT CASE
      WHEN replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), '') LIKE '+66%' THEN '0' || substr(replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), ''), 4)
      WHEN length(replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), '')) = 11 AND replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), '') LIKE '66%' THEN '0' || substr(replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), ''), 3)
      ELSE replace(replace(replace(replace(replace(replace(trim(phone), ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), char(9), '')
    END AS c)
)
WHERE phone IS NOT NULL;

-- If older rows share one number, only the earliest member keeps it; the others stay NULL for staff to review.
UPDATE members SET phone_normalized = NULL
WHERE phone_normalized IS NOT NULL
  AND id <> (SELECT MIN(m2.id) FROM members m2 WHERE m2.phone_normalized = members.phone_normalized);

CREATE UNIQUE INDEX IF NOT EXISTS idx_members_phone_normalized ON members(phone_normalized) WHERE phone_normalized IS NOT NULL;
` },
  { id: "member-email-session-ttl-v1", sql: `
-- Member email for storefront login (1 email = 1 account) and future email verification.
-- Email is never returned to uplines, downlines, public pages, or POS lookup (PDPA).
ALTER TABLE members ADD COLUMN email TEXT;
ALTER TABLE members ADD COLUMN email_normalized TEXT;
ALTER TABLE members ADD COLUMN email_verified_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_email_normalized ON members(email_normalized) WHERE email_normalized IS NOT NULL;

-- Per-session sliding idle TTL in seconds (3h default, 7d when Remember me is checked).
ALTER TABLE member_sessions ADD COLUMN ttl_seconds INTEGER;
` },
  {
    // CRM-0: manager customer-history contact log. Append-only; notes are optional and never copied elsewhere.
    // do_not_contact is set when the outcome is "do_not_contact" (customer asked not to be contacted).
    id: "crm-core-v1",
    sql: `
CREATE TABLE member_contact_logs (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  staff_user_id INTEGER NOT NULL REFERENCES users(id),
  contact_type TEXT NOT NULL CHECK (contact_type IN ('service', 'promotion')),
  channel TEXT NOT NULL CHECK (channel IN ('phone', 'line', 'in_store', 'email', 'other')),
  outcome TEXT NOT NULL CHECK (outcome IN ('reached', 'no_answer', 'line_sent', 'do_not_contact', 'other')),
  note TEXT CHECK (note IS NULL OR length(note) <= 200),
  do_not_contact INTEGER NOT NULL DEFAULT 0 CHECK (do_not_contact IN (0, 1)),
  created_at TEXT NOT NULL,
  CHECK (do_not_contact = (outcome = 'do_not_contact'))
) STRICT;
CREATE INDEX member_contact_logs_member ON member_contact_logs(member_id, id);
CREATE INDEX IF NOT EXISTS sales_customer_member_created ON sales(customer_member_id, created_at);
` },
  {
    // CRM-0 review fixes: append-only audit of every manager view of customer data, and the
    // do-not-contact status kept apart from contact logs so the 12-month contact-log purge keeps it.
    id: "crm-audit-v1",
    sql: `
CREATE TABLE crm_access_audit (
  id INTEGER PRIMARY KEY,
  staff_user_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('list', 'view')),
  member_id INTEGER REFERENCES members(id),
  created_at TEXT NOT NULL,
  CHECK ((action = 'list' AND member_id IS NULL) OR (action = 'view' AND member_id IS NOT NULL))
) STRICT;
CREATE INDEX crm_access_audit_staff ON crm_access_audit(staff_user_id, id);
CREATE TRIGGER crm_access_audit_no_update BEFORE UPDATE ON crm_access_audit
BEGIN
  SELECT RAISE(ABORT, 'crm_access_audit is append-only');
END;
CREATE TRIGGER crm_access_audit_no_delete BEFORE DELETE ON crm_access_audit
BEGIN
  SELECT RAISE(ABORT, 'crm_access_audit is append-only');
END;

-- One row per member who asked not to be contacted. Never purged.
CREATE TABLE member_do_not_contact (
  member_id INTEGER PRIMARY KEY REFERENCES members(id),
  staff_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
) STRICT;
INSERT OR IGNORE INTO member_do_not_contact (member_id, staff_user_id, created_at)
  SELECT member_id, staff_user_id, MIN(created_at) FROM member_contact_logs WHERE do_not_contact = 1 GROUP BY member_id;
CREATE INDEX member_contact_logs_created ON member_contact_logs(created_at);
` },
];

function ensureTable(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT");
}

export function pendingMigrations(db: DatabaseSync) {
  ensureTable(db);
  const done = new Set((db.prepare("SELECT id FROM schema_migrations").all() as { id: string }[]).map((r) => r.id));
  return migrations.filter((m) => !done.has(m.id)).map((m) => m.id);
}

/** Applies pending migrations in order; each one is all-or-nothing. Returns the ids applied. */
export function migrate(db: DatabaseSync) {
  const pending = pendingMigrations(db);
  for (const id of pending) {
    const m = migrations.find((x) => x.id === id)!;
    // Table rebuilds may drop parents that children still reference; FK checks resume after commit.
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(id, new Date().toISOString());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      db.exec("PRAGMA foreign_keys = ON");
      throw new Error(`Migration ${id} failed and was rolled back: ${(e as Error).message}`);
    }
    db.exec("PRAGMA foreign_keys = ON");
  }
  return pending;
}
