import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addCrmContactLog,
  checkout,
  createMember,
  createReturn,
  CrmError,
  crmSinceCutoff,
  getCrmCustomer,
  getSale,
  listCrmCustomers,
  migrate,
  migrations,
  openDb,
  receiveStock,

  setMemberStatus,
  upsertStaffUser,
  voidSale,
  type CheckoutInput,
} from "../src/index.ts";
import { recordMemberConsent } from "../src/consent.ts";

const DAY = 24 * 3600_000;
/** A cutoff before every bill in these tests, so nothing is cut unless a test sets its own. */
const EARLY = "2000-01-01";
const NOW = new Date("2027-06-01T05:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const code = (c: string) => (e: unknown) => e instanceof CrmError && e.code === c;

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "Cashier One", role: "cashier", password: "password-cashier-1" });
  upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  const cashier = db.prepare("SELECT id, role FROM users WHERE username = 'cashier1'").get() as { id: number; role: "cashier" };
  const manager = db.prepare("SELECT id, role FROM users WHERE username = 'manager1'").get() as { id: number; role: "manager" };
  receiveStock(db, "SKU-A", 500, manager.id);
  receiveStock(db, "SKU-B", 500, manager.id);
  const catalog: Record<string, NonNullable<ReturnType<CheckoutInput["priceOf"]>>> = {
    "SKU-A": { name: "Product A", size: "100ml", priceSatang: 100_000, bv: 100, pvDeci: 100, memberCapPct: 0, boCapPct: 0, simulationOnly: false, allowFractionalQty: false },
    "SKU-B": { name: "Product B", size: "50ml", priceSatang: 50_000, bv: 50, pvDeci: 50, memberCapPct: 0, boCapPct: 0, simulationOnly: false, allowFractionalQty: false },
  };
  const priceOf = (sku: string) => catalog[sku];

  const member = (name: string, tier: "MEMBER" | "BO", joinedDaysAgo: number, phone?: string) => {
    const m = createMember(db, { displayName: name, createdByUserId: manager.id, tier, phone });
    db.prepare("UPDATE members SET joined_at = ? WHERE id = ?").run(ago(joinedDaysAgo), m.id);
    return m;
  };
  const sell = (buyerCode: string | null, daysAgo: number, lines = [{ sku: "SKU-A", qty: 1 }]) => {
    const s = checkout(db, {
      idempotencyKey: randomUUID(),
      cashier,
      lines,
      costs: new Map(),
      priceOf,
      payment: { method: "transfer" },
      customerMemberCode: buyerCode,
    });
    db.prepare("UPDATE sales SET created_at = ? WHERE id = ?").run(ago(daysAgo), s.saleId);
    return s;
  };
  const ret = (receiptNo: string, lines: { sku: string; qty: number }[]) => {
    const d = getSale(db, receiptNo)!;
    createReturn(db, {
      idempotencyKey: randomUUID(),
      receiptNo,
      userId: manager.id,
      reason: "test return",
      refundMethod: "transfer",
      lines: lines.map((l) => ({ saleLineId: d.lines.find((x) => x.sku === l.sku)!.id, qty: l.qty, restock: true })),
    });
  };
  const consent = (memberId: number, marketing: boolean) =>
    recordMemberConsent(db, memberId, { privacyNoticeVersion: "v1.0-2026-12-25", marketingOptIn: marketing });
  return { db, cashier, manager, member, sell, ret, consent };
}

const list = (s: ReturnType<typeof setup>, q: Parameters<typeof listCrmCustomers>[2] = {}, actor: { id: number; role: "cashier" | "manager" } = s.manager) =>
  listCrmCustomers(s.db, actor, q, NOW, EARLY);
const byName = (rows: { display_name: string }[], name: string) => rows.find((r) => r.display_name === name) as ReturnType<typeof listCrmCustomers>["rows"][number] | undefined;

test("purchase definition: voided and fully returned bills do not count; partial returns count with net spend reduced", () => {
  const s = setup();
  const a = s.member("Voided Buyer", "MEMBER", 100);
  const b = s.member("Full Return Buyer", "MEMBER", 100);
  const c = s.member("Partial Return Buyer", "MEMBER", 100);
  const d = s.member("Two Step Return Buyer", "MEMBER", 100);
  const e = s.member("Normal Buyer", "MEMBER", 100);

  const va = s.sell(a.code, 5);
  voidSale(s.db, { receiptNo: va.receiptNo, userId: s.manager.id, reason: "wrong bill" });
  const fb = s.sell(b.code, 5, [{ sku: "SKU-A", qty: 1 }, { sku: "SKU-B", qty: 2 }]);
  s.ret(fb.receiptNo, [{ sku: "SKU-A", qty: 1 }, { sku: "SKU-B", qty: 2 }]);
  const pc = s.sell(c.code, 5, [{ sku: "SKU-A", qty: 1 }, { sku: "SKU-B", qty: 1 }]);
  s.ret(pc.receiptNo, [{ sku: "SKU-B", qty: 1 }]);
  const td = s.sell(d.code, 6, [{ sku: "SKU-A", qty: 2 }]);
  s.ret(td.receiptNo, [{ sku: "SKU-A", qty: 1 }]);
  s.ret(td.receiptNo, [{ sku: "SKU-A", qty: 1 }]);
  s.sell(e.code, 3);

  const rows = list(s).rows;
  assert.equal(byName(rows, "Voided Buyer")!.purchase_count, 0);
  assert.equal(byName(rows, "Voided Buyer")!.last_purchase_at, null);
  assert.ok(byName(rows, "Voided Buyer")!.labels.includes("never"));
  assert.equal(byName(rows, "Full Return Buyer")!.purchase_count, 0);
  assert.equal(byName(rows, "Full Return Buyer")!.net_spend_satang, 0);

  const partial = byName(rows, "Partial Return Buyer")!;
  assert.equal(partial.purchase_count, 1);
  assert.equal(partial.net_spend_satang, 100_000); // ฿1,500 bill minus ฿500 returned

  const twoStep = byName(rows, "Two Step Return Buyer")!;
  assert.equal(twoStep.purchase_count, 0, "returning every unit across several returns is a full return");

  assert.equal(byName(rows, "Normal Buyer")!.purchase_count, 1);
  assert.equal(byName(rows, "Normal Buyer")!.net_spend_satang, 100_000);

  const detail = getCrmCustomer(s.db, s.manager, c.id, NOW, EARLY)!;
  assert.equal(detail.bills[0].status, "partially_returned");
  assert.equal(getCrmCustomer(s.db, s.manager, a.id, NOW, EARLY)!.bills[0].status, "voided");
  assert.equal(getCrmCustomer(s.db, s.manager, b.id, NOW, EARLY)!.bills[0].status, "fully_returned");
});

test("pending_verification: schema has no pending status, so every stored completed bill counts", () => {
  const s = setup();
  const cols = (s.db.prepare("PRAGMA table_info(sales)").all() as { name: string }[]).map((c) => c.name);
  assert.ok(!cols.includes("status"), "sales has no status column; nothing is left pending");
  const m = s.member("Completed Buyer", "MEMBER", 50);
  s.sell(m.code, 1);
  assert.equal(byName(list(s).rows, "Completed Buyer")!.purchase_count, 1);
});

test("NLIGHT_CRM_SINCE cutoff ignores earlier (alpha) bills; invalid values fail closed", () => {
  const s = setup();
  const m = s.member("Alpha Buyer", "MEMBER", 200);
  s.sell(m.code, 120);
  s.sell(m.code, 10);
  const all = byName(listCrmCustomers(s.db, s.manager, {}, NOW, EARLY).rows, "Alpha Buyer")!;
  assert.equal(all.purchase_count, 2);
  const cut = listCrmCustomers(s.db, s.manager, {}, NOW, ago(60).slice(0, 10));
  const after = byName(cut.rows, "Alpha Buyer")!;
  assert.equal(after.purchase_count, 1);
  assert.equal(after.last_purchase_at, ago(10));
  assert.equal(cut.cutoff, new Date(`${ago(60).slice(0, 10)}T00:00:00+07:00`).toISOString());

  const onlyAlpha = s.member("Only Alpha", "MEMBER", 200);
  s.sell(onlyAlpha.code, 150);
  const r = byName(listCrmCustomers(s.db, s.manager, { labels: ["never"] }, NOW, ago(60)).rows, "Only Alpha")!;
  assert.ok(r, "a member whose only bills are before the cutoff counts as never bought");
  assert.equal(getCrmCustomer(s.db, s.manager, onlyAlpha.id, NOW, ago(60))!.bills[0].status, "before_cutoff");

  // Unset or blank NLIGHT_CRM_SINCE refuses to run instead of counting every bill.
  assert.throws(() => crmSinceCutoff(undefined), code("missing_cutoff"));
  assert.throws(() => crmSinceCutoff("  "), code("missing_cutoff"));
  assert.equal(crmSinceCutoff("2027-03-01T00:00:00+07:00"), "2027-02-28T17:00:00.000Z");
  assert.throws(() => crmSinceCutoff("March 2027"), code("bad_cutoff"));
  assert.throws(() => crmSinceCutoff("2027-03-01T00:00:00"), code("bad_cutoff"));
});

test("labels stack: new-30 and never-bought overlap; lapsed means bought before but not in the last 30 days", () => {
  const s = setup();
  const newNever = s.member("New Never", "MEMBER", 5);
  const newBought = s.member("New Bought", "MEMBER", 10);
  const oldNever = s.member("Old Never", "MEMBER", 90);
  const lapsed = s.member("Lapsed", "MEMBER", 200);
  const active = s.member("Active", "MEMBER", 200);
  const edge = s.member("Edge 30", "MEMBER", 200);
  s.sell(newBought.code, 2);
  s.sell(lapsed.code, 45);
  s.sell(active.code, 45);
  s.sell(active.code, 3);
  s.sell(edge.code, 30);

  const rows = list(s).rows;
  assert.deepEqual(byName(rows, "New Never")!.labels, ["new30", "never"]);
  assert.deepEqual(byName(rows, "New Bought")!.labels, ["new30"]);
  assert.deepEqual(byName(rows, "Old Never")!.labels, ["never"]);
  assert.deepEqual(byName(rows, "Lapsed")!.labels, ["lapsed"]);
  assert.deepEqual(byName(rows, "Active")!.labels, []);
  assert.deepEqual(byName(rows, "Edge 30")!.labels, [], "exactly 30 days ago is not 'over 30 days'");
  void newNever; void oldNever;

  const names = (q: Parameters<typeof listCrmCustomers>[2]) => list(s, q).rows.map((r) => r.display_name).sort();
  assert.deepEqual(names({ labels: ["new30"] }), ["New Bought", "New Never"]);
  assert.deepEqual(names({ labels: ["never"] }), ["New Never", "Old Never"]);
  assert.deepEqual(names({ labels: ["new30", "never"] }), ["New Never"]);
  assert.deepEqual(names({ labels: ["lapsed"] }), ["Lapsed"]);
  assert.deepEqual(names({ labels: ["never", "lapsed"] }), []);
  assert.deepEqual(names({ labels: ["bogus"] }).length, 6);
});

test("Member/BO selector combines with labels; suspended members carry inactive status; last purchase always present", () => {
  const s = setup();
  const mNew = s.member("Member New", "MEMBER", 3);
  const boNew = s.member("BO New", "BO", 3);
  const boOld = s.member("BO Old", "BO", 100);
  s.member("Member Old", "MEMBER", 100);
  setMemberStatus(s.db, boOld.code, "inactive");

  const names = (q: Parameters<typeof listCrmCustomers>[2]) => list(s, q).rows.map((r) => r.display_name).sort();
  assert.deepEqual(names({ tier: "BO" }), ["BO New", "BO Old"]);
  assert.deepEqual(names({ tier: "MEMBER" }), ["Member New", "Member Old"]);
  assert.deepEqual(names({ tier: "BO", labels: ["new30"] }), ["BO New"]);
  assert.deepEqual(names({ tier: "MEMBER", labels: ["new30", "never"] }), ["Member New"]);
  assert.deepEqual(names({ tier: "weird" }).length, 4);
  const suspended = byName(list(s, { tier: "BO" }).rows, "BO Old")!;
  assert.equal(suspended.status, "inactive");
  assert.equal(suspended.tier, "BO");
  for (const r of list(s).rows) assert.ok("last_purchase_at" in r);
  void mNew;
});

test("search matches member code (with or without hyphens) or normalised phone, without returning the phone", () => {
  const s = setup();
  const a = s.member("Phone Member", "MEMBER", 10, "081-234-5678");
  s.member("Other Member", "MEMBER", 10, "0899999999");
  const byPhone = list(s, { q: "+66 81 234 5678" }).rows;
  assert.deepEqual(byPhone.map((r) => r.display_name), ["Phone Member"]);
  assert.ok(!JSON.stringify(byPhone).includes("812345678"), "phone number is not returned");
  const dashed = a.code.replace(/^(NL\d{2})(\d{3})(\d{6})$/, "$1-$2-$3").toLowerCase();
  assert.deepEqual(list(s, { q: dashed }).rows.map((r) => r.display_name), ["Phone Member"]);
  assert.equal(list(s, { q: "0812345678" }).rows[0].display_code.includes("-"), true);
});

test("period limits bill count and net spend but not last purchase or labels", () => {
  const s = setup();
  const m = s.member("Period Buyer", "MEMBER", 300);
  s.sell(m.code, 100);
  s.sell(m.code, 10);
  const all = byName(list(s, { period: "all" }).rows, "Period Buyer")!;
  const p30 = byName(list(s, { period: "30" }).rows, "Period Buyer")!;
  assert.equal(all.purchase_count, 2);
  assert.equal(p30.purchase_count, 1);
  assert.equal(p30.net_spend_satang, 100_000);
  assert.equal(p30.last_purchase_at, all.last_purchase_at);
});

test("marketing consent is reported per row; promotional contact is refused without it, service contact is allowed", () => {
  const s = setup();
  const yes = s.member("Opted In", "MEMBER", 10);
  const no = s.member("Opted Out", "MEMBER", 10);
  const none = s.member("No Record", "MEMBER", 10);
  const withdrew = s.member("Withdrew", "MEMBER", 10);
  s.consent(yes.id, true);
  s.consent(no.id, false);
  s.consent(withdrew.id, true);
  s.consent(withdrew.id, false);

  const rows = list(s).rows;
  assert.equal(byName(rows, "Opted In")!.marketing_opt_in, true);
  assert.equal(byName(rows, "Opted Out")!.marketing_opt_in, false);
  assert.equal(byName(rows, "No Record")!.has_consent_record, false);
  assert.equal(byName(rows, "Withdrew")!.marketing_opt_in, false, "latest consent row wins");

  const promo = (memberId: number) => addCrmContactLog(s.db, s.manager, { memberId, contactType: "promotion", channel: "line", outcome: "line_sent" }, NOW);
  assert.ok(promo(yes.id).id > 0);
  assert.throws(() => promo(no.id), code("no_marketing_consent"));
  assert.throws(() => promo(none.id), code("no_marketing_consent"));
  assert.throws(() => promo(withdrew.id), code("no_marketing_consent"));
  assert.ok(addCrmContactLog(s.db, s.manager, { memberId: no.id, contactType: "service", channel: "phone", outcome: "reached" }, NOW).id > 0);
  const count = (s.db.prepare("SELECT COUNT(*) AS n FROM member_contact_logs").get() as { n: number }).n;
  assert.equal(count, 2);
});

test("outcome 'do not contact' flags the member and removes them from never-bought / lapsed contact lists only", () => {
  const s = setup();
  const never = s.member("Never DNC", "MEMBER", 100);
  const lapsed = s.member("Lapsed DNC", "MEMBER", 100);
  const keep = s.member("Never Keep", "MEMBER", 100);
  s.sell(lapsed.code, 60);
  s.consent(never.id, true);

  addCrmContactLog(s.db, s.manager, { memberId: never.id, contactType: "service", channel: "phone", outcome: "do_not_contact" }, NOW);
  addCrmContactLog(s.db, s.manager, { memberId: lapsed.id, contactType: "service", channel: "line", outcome: "do_not_contact" }, NOW);

  const neverList = list(s, { labels: ["never"] });
  assert.deepEqual(neverList.rows.map((r) => r.display_name), ["Never Keep"]);
  assert.equal(neverList.contactList, true);
  assert.equal(neverList.hiddenDoNotContact, 1);
  assert.deepEqual(list(s, { labels: ["lapsed"] }).rows.map((r) => r.display_name), []);
  const full = list(s).rows;
  assert.equal(byName(full, "Never DNC")!.do_not_contact, true);
  assert.equal(byName(full, "Never Keep")!.do_not_contact, false);
  assert.equal(byName(list(s, { labels: ["new30"] }).rows, "Never DNC"), undefined);
  assert.equal(getCrmCustomer(s.db, s.manager, never.id, NOW, EARLY)!.customer.do_not_contact, true);
  // Even an opted-in member who asked not to be contacted cannot get a promotional contact logged.
  assert.throws(
    () => addCrmContactLog(s.db, s.manager, { memberId: never.id, contactType: "promotion", channel: "line", outcome: "line_sent" }, NOW),
    code("do_not_contact"),
  );
  void keep;
});

test("note is optional, limited to 200 characters, and picklists are enforced", () => {
  const s = setup();
  const m = s.member("Note Member", "MEMBER", 10);
  const add = (note: string | null, extra: Partial<{ contactType: string; channel: string; outcome: string }> = {}) =>
    addCrmContactLog(s.db, s.manager, { memberId: m.id, contactType: "service", channel: "phone", outcome: "reached", note, ...extra }, NOW);
  assert.ok(add(null).id > 0);
  assert.ok(add("ก".repeat(200)).id > 0);
  assert.throws(() => add("a".repeat(201)), code("note_too_long"));
  assert.throws(() => add("x", { outcome: "whatever" }), code("bad_outcome"));
  assert.throws(() => add("x", { channel: "sms" }), code("bad_channel"));
  assert.throws(() => add("x", { contactType: "sales" }), code("bad_type"));
  assert.throws(() => addCrmContactLog(s.db, s.manager, { memberId: 99999, contactType: "service", channel: "phone", outcome: "reached" }), code("no_member"));
  const notes = s.db.prepare("SELECT note FROM member_contact_logs ORDER BY id").all() as { note: string | null }[];
  assert.deepEqual(notes.map((n) => n.note === null ? null : [...n.note].length), [null, 200]);
  const detail = getCrmCustomer(s.db, s.manager, m.id, NOW, EARLY)!;
  assert.equal(detail.contacts.length, 2);
  assert.equal(detail.contacts[0].staff_name, "Manager One");
});

test("cashiers are refused server-side for list, detail and contact log writes", () => {
  const s = setup();
  const m = s.member("Guarded", "MEMBER", 10);
  assert.throws(() => listCrmCustomers(s.db, s.cashier, {}, NOW, EARLY), code("forbidden"));
  assert.throws(() => listCrmCustomers(s.db, null, {}, NOW, EARLY), code("forbidden"));
  assert.throws(() => getCrmCustomer(s.db, s.cashier, m.id, NOW, EARLY), code("forbidden"));
  assert.throws(
    () => addCrmContactLog(s.db, s.cashier, { memberId: m.id, contactType: "service", channel: "phone", outcome: "reached" }, NOW),
    code("forbidden"),
  );
  assert.equal((s.db.prepare("SELECT COUNT(*) AS n FROM member_contact_logs").get() as { n: number }).n, 0);
});

test("crm-core-v1 migration applies to an old database, keeps data, and is idempotent", () => {
  const db = openDb(":memory:");
  const idx = migrations.findIndex((m) => m.id === "crm-core-v1");
  assert.equal(migrations[idx + 1]?.id, "crm-audit-v1", "crm-audit-v1 follows crm-core-v1");
  assert.equal(idx + 1, migrations.length - 1, "CRM migrations are appended last");
  // Build a database at the previous schema version.
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT");
  for (const m of migrations.slice(0, idx)) {
    db.exec(m.sql);
    db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(m.id, new Date().toISOString());
  }
  upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  const mgr = db.prepare("SELECT id FROM users WHERE username = 'manager1'").get() as { id: number };
  const m = createMember(db, { displayName: "Old Member", createdByUserId: mgr.id });
  assert.deepEqual(migrate(db), ["crm-core-v1", "crm-audit-v1"]);
  assert.deepEqual(migrate(db), []);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM members WHERE id = ?").get(m.id) as { n: number }).n, 1);
  assert.equal(listCrmCustomers(db, { id: mgr.id, role: "manager" }, {}, NOW, EARLY).total, 1);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  // Fresh database migrated twice is also stable.
  const fresh = openDb(":memory:");
  migrate(fresh);
  assert.deepEqual(migrate(fresh), []);
});

test("CRM reads do not change bills, stock or credits", () => {
  const s = setup();
  const m = s.member("Read Only", "MEMBER", 10);
  s.sell(m.code, 1);
  const snap = () => JSON.stringify([
    s.db.prepare("SELECT * FROM sales").all(),
    s.db.prepare("SELECT * FROM sale_lines").all(),
    s.db.prepare("SELECT * FROM stock").all(),
    s.db.prepare("SELECT * FROM member_credits").all(),
  ]);
  const before = snap();
  list(s);
  getCrmCustomer(s.db, s.manager, m.id, NOW, EARLY);
  assert.equal(snap(), before);
});
