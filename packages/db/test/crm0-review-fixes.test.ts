import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  addCrmContactLog,
  contactLogRetentionStart,
  createMember,
  CrmError,
  getCrmCustomer,
  listCrmCustomers,
  migrate,
  migrations,
  openDb,
  purgeExpiredCrmContactLogs,
  upsertStaffUser,
} from "../src/index.ts";
import { recordMemberConsent } from "../src/consent.ts";

const DAY = 24 * 3600_000;
const NOW = new Date("2027-06-01T05:00:00.000Z");
const EARLY = "2000-01-01";
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const code = (c: string) => (e: unknown) => e instanceof CrmError && e.code === c;

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "Cashier One", role: "cashier", password: "password-cashier-1" });
  upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  upsertStaffUser(db, { username: "manager2", displayName: "Manager Two", role: "manager", password: "password-manager-2" });
  const user = (name: string) => db.prepare("SELECT id, role FROM users WHERE username = ?").get(name) as { id: number; role: "cashier" | "manager" };
  const member = (name: string) => createMember(db, { displayName: name, createdByUserId: user("manager1").id, tier: "MEMBER" });
  const audit = () => db.prepare("SELECT staff_user_id, action, member_id, created_at FROM crm_access_audit ORDER BY id").all() as
    { staff_user_id: number; action: string; member_id: number | null; created_at: string }[];
  return { db, cashier: user("cashier1"), manager: user("manager1"), manager2: user("manager2"), member, audit };
}

test("every list and detail view appends an audit row with the session staff user, action, customer and time", () => {
  const s = setup();
  const a = s.member("Audited A");
  const b = s.member("Audited B");
  listCrmCustomers(s.db, s.manager, {}, NOW, EARLY);
  getCrmCustomer(s.db, s.manager2, b.id, NOW, EARLY);
  listCrmCustomers(s.db, s.manager2, { labels: ["never"] }, NOW, EARLY);
  assert.deepEqual(s.audit().map((r) => ({ ...r })), [
    { staff_user_id: s.manager.id, action: "list", member_id: null, created_at: NOW.toISOString() },
    { staff_user_id: s.manager2.id, action: "view", member_id: b.id, created_at: NOW.toISOString() },
    { staff_user_id: s.manager2.id, action: "list", member_id: null, created_at: NOW.toISOString() },
  ]);
  // A missing member shows no customer data, so nothing is logged as viewed.
  assert.equal(getCrmCustomer(s.db, s.manager, 99999, NOW, EARLY), null);
  assert.equal(getCrmCustomer(s.db, s.manager, -1, NOW, EARLY), null);
  assert.equal(s.audit().length, 3);
  void a;
});

test("refused views (cashier, signed out, manager without a user id) write no audit row", () => {
  const s = setup();
  const m = s.member("Guarded");
  assert.throws(() => listCrmCustomers(s.db, s.cashier, {}, NOW, EARLY), code("forbidden"));
  assert.throws(() => getCrmCustomer(s.db, null, m.id, NOW, EARLY), code("forbidden"));
  assert.throws(() => listCrmCustomers(s.db, { role: "manager" } as unknown as { id: number; role: "manager" }, {}, NOW, EARLY), code("no_staff"));
  assert.equal(s.audit().length, 0);
});

test("audit table is append-only: UPDATE and DELETE are refused", () => {
  const s = setup();
  listCrmCustomers(s.db, s.manager, {}, NOW, EARLY);
  assert.throws(() => s.db.exec("UPDATE crm_access_audit SET staff_user_id = 1"), /append-only/);
  assert.throws(() => s.db.exec("DELETE FROM crm_access_audit"), /append-only/);
  assert.equal(s.audit().length, 1);
});

test("if the audit insert fails, no customer data is returned", () => {
  const s = setup();
  const m = s.member("Hidden When Unaudited");
  s.db.exec("DROP TABLE crm_access_audit");
  assert.throws(() => listCrmCustomers(s.db, s.manager, {}, NOW, EARLY), code("audit_failed"));
  assert.throws(() => getCrmCustomer(s.db, s.manager, m.id, NOW, EARLY), code("audit_failed"));
});

test("NLIGHT_CRM_SINCE is required: unset or blank refuses with a config error and logs nothing", () => {
  const s = setup();
  const m = s.member("Needs Cutoff");
  const saved = process.env.NLIGHT_CRM_SINCE;
  try {
    delete process.env.NLIGHT_CRM_SINCE;
    assert.throws(() => listCrmCustomers(s.db, s.manager, {}, NOW), code("missing_cutoff"));
    assert.throws(() => getCrmCustomer(s.db, s.manager, m.id, NOW), code("missing_cutoff"));
    process.env.NLIGHT_CRM_SINCE = "   ";
    assert.throws(() => listCrmCustomers(s.db, s.manager, {}, NOW), code("missing_cutoff"));
    assert.equal(s.audit().length, 0);
    process.env.NLIGHT_CRM_SINCE = "2027-03-01";
    assert.equal(listCrmCustomers(s.db, s.manager, {}, NOW).cutoff, "2027-02-28T17:00:00.000Z");
    assert.equal(s.audit().length, 1);
  } finally {
    if (saved === undefined) delete process.env.NLIGHT_CRM_SINCE;
    else process.env.NLIGHT_CRM_SINCE = saved;
  }
});

test("contact logs older than 12 months are purged on read and write; do-not-contact status is kept", () => {
  const s = setup();
  const old = s.member("Old DNC");
  const recent = s.member("Recent Contact");
  const add = (memberId: number, outcome: string, at: Date) =>
    addCrmContactLog(s.db, s.manager, { memberId, contactType: "service", channel: "phone", outcome }, at);
  add(old.id, "do_not_contact", new Date(NOW.getTime() - 400 * DAY));
  add(old.id, "reached", new Date(NOW.getTime() - 370 * DAY));
  add(recent.id, "reached", new Date(NOW.getTime() - 300 * DAY));
  const logs = () => (s.db.prepare("SELECT member_id, outcome FROM member_contact_logs ORDER BY id").all() as { member_id: number; outcome: string }[]);
  assert.equal(logs().length, 3);

  assert.equal(contactLogRetentionStart(NOW), new Date(NOW.getTime() - 365 * DAY).toISOString());
  // Reading the list purges the two entries older than 12 months.
  const rows = listCrmCustomers(s.db, s.manager, {}, NOW, EARLY).rows;
  assert.deepEqual(logs().map((l) => l.member_id), [recent.id]);
  assert.equal(rows.find((r) => r.id === old.id)!.do_not_contact, true, "do-not-contact survives the purge");

  // Detail view and contact lists also respect the kept status.
  const detail = getCrmCustomer(s.db, s.manager, old.id, NOW, EARLY)!;
  assert.equal(detail.customer.do_not_contact, true);
  assert.equal(detail.contacts.length, 0);
  const never = listCrmCustomers(s.db, s.manager, { labels: ["never"] }, NOW, EARLY);
  assert.ok(!never.rows.some((r) => r.id === old.id));
  assert.equal(never.hiddenDoNotContact, 1);

  // Exactly 12 months old is kept; writing also purges.
  const edge = new Date(contactLogRetentionStart(NOW));
  add(recent.id, "no_answer", edge);
  add(recent.id, "reached", NOW);
  assert.equal(logs().length, 3);
  assert.equal(purgeExpiredCrmContactLogs(s.db, new Date(NOW.getTime() + 2 * DAY)), 1, "the 300-day-old entry is now older than 12 months");
  assert.equal((s.db.prepare("SELECT COUNT(*) AS n FROM member_do_not_contact").get() as { n: number }).n, 1);
});

test("crm-audit-v1 carries existing do-not-contact flags over to member_do_not_contact", () => {
  const db = openDb(":memory:");
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT");
  const idx = migrations.findIndex((m) => m.id === "crm-audit-v1");
  for (const m of migrations.slice(0, idx)) {
    db.exec(m.sql);
    db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(m.id, new Date().toISOString());
  }
  upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  const mgr = db.prepare("SELECT id, role FROM users WHERE username = 'manager1'").get() as { id: number; role: "manager" };
  const m = createMember(db, { displayName: "Legacy DNC", createdByUserId: mgr.id });
  db.prepare(
    `INSERT INTO member_contact_logs (member_id, staff_user_id, contact_type, channel, outcome, note, do_not_contact, created_at)
     VALUES (?, ?, 'service', 'phone', 'do_not_contact', NULL, 1, ?)`,
  ).run(m.id, mgr.id, ago(500));
  assert.deepEqual(migrate(db), ["crm-audit-v1"]);
  assert.equal(getCrmCustomer(db, mgr, m.id, NOW, EARLY)!.customer.do_not_contact, true);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM member_contact_logs").get() as { n: number }).n, 0, "the 500-day-old log is purged on read");
  assert.equal(getCrmCustomer(db, mgr, m.id, NOW, EARLY)!.customer.do_not_contact, true);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("do-not-contact can be recorded even when the member did not opt in to marketing", () => {
  const s = setup();
  const no = s.member("Opted Out");
  const none = s.member("No Consent Record");
  recordMemberConsent(s.db, no.id, { privacyNoticeVersion: "v1.0-2026-12-25", marketingOptIn: false });
  for (const m of [no, none]) {
    const r = addCrmContactLog(s.db, s.manager, { memberId: m.id, contactType: "promotion", channel: "line", outcome: "do_not_contact" }, NOW);
    assert.equal(r.doNotContact, true);
    assert.equal(getCrmCustomer(s.db, s.manager, m.id, NOW, EARLY)!.customer.do_not_contact, true);
  }
  // Promotional contact itself is still refused without consent.
  assert.throws(
    () => addCrmContactLog(s.db, s.manager, { memberId: none.id, contactType: "promotion", channel: "line", outcome: "line_sent" }, NOW),
    (e: unknown) => e instanceof CrmError && (e.code === "do_not_contact" || e.code === "no_marketing_consent"),
  );
});

// ---- POS pages and server action, loaded with the real session code and a fake cookie jar ----

type Loaded = {
  list: (sp: Record<string, string>) => Promise<unknown>;
  detail: (id: string) => Promise<unknown>;
  action: (form: FormData) => Promise<{ ok: boolean; message: string } | null>;
  as: (username: string | null) => void;
};

class RedirectSignal extends Error {
  to: string;
  constructor(to: string) {
    super("redirect:" + to);
    this.to = to;
  }
}

function loadPos(s: ReturnType<typeof setup>): Loaded {
  const require = createRequire(import.meta.url);
  type TS = {
    ScriptTarget: { ES2022: number };
    ModuleKind: { CommonJS: number };
    JsxEmit: { ReactJSX: number };
    transpileModule(source: string, options: unknown): { outputText: string };
  };
  const ts = require("typescript") as TS;
  let token: string | undefined;
  const sessions = new Map<string, string>();
  const modules = new Map<string, Record<string, unknown>>();
  const root = new URL("../../../apps/pos/src/", import.meta.url);
  const load = (relative: string): Record<string, unknown> => {
    const cached = modules.get(relative);
    if (cached) return cached;
    let source = "";
    let file = "";
    for (const ext of [".ts", ".tsx"]) {
      try {
        source = readFileSync(new URL(relative + ext, root), "utf8");
        file = relative + ext;
        break;
      } catch {}
    }
    if (!file) throw new Error("Cannot find " + relative);
    const compiled = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const module = { exports: {} as Record<string, unknown> };
    modules.set(relative, module.exports);
    const dir = relative.includes("/") ? relative.slice(0, relative.lastIndexOf("/") + 1) : "";
    const localRequire = (name: string): unknown => {
      if (name === "@nlight/db") return { ...dbModule, db: () => s.db };
      if (name === "next/headers") {
        return { cookies: async () => ({ get: (key: string) => (key === "nlight_staff" && token ? { value: token } : undefined) }) };
      }
      if (name === "next/navigation") {
        return {
          redirect: (to: string) => { throw new RedirectSignal(to); },
          notFound: () => { throw new Error("notFound"); },
        };
      }
      if (name === "next/cache") return { revalidatePath: () => {} };
      if (name === "next/link") return { __esModule: true, default: "a" };
      if (name === "@/lib/session") return load("lib/session");
      if (name === "@/lib/staffPin" || name === "./staffPin") return load("lib/staffPin");
      if (name === "@/lib/format") return load("lib/format");
      if (name.startsWith("@/")) return load(name.slice(2));
      if (name.startsWith(".")) {
        const joined = new URL(dir + name, root).pathname.slice(new URL(root).pathname.length);
        return load(joined);
      }
      return require(name);
    };
    new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
    return module.exports;
  };
  const listPage = load("app/customers/page").default as (p: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
  const detailPage = load("app/customers/[id]/page").default as (p: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
  const action = load("app/customers/actions").addContactLogAction as (prev: unknown, form: FormData) => Promise<{ ok: boolean; message: string } | null>;
  return {
    list: (sp) => listPage({ searchParams: Promise.resolve(sp) }),
    detail: (id) => detailPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }),
    action: (form) => action(null, form),
    as: (username) => {
      token = undefined;
      if (!username) return;
      if (!sessions.has(username)) {
        const passwords: Record<string, string> = { cashier1: "password-cashier-1", manager1: "password-manager-1" };
        const login = dbModule.staffLogin(s.db, username, passwords[username]);
        assert.ok(login.ok);
        sessions.set(username, login.token);
      }
      token = sessions.get(username);
    },
  };
}

import * as dbModule from "../src/index.ts";

const redirectedTo = (to: string) => (e: unknown) => e instanceof RedirectSignal && e.to === to;

test("POS: a cashier and a signed-out user cannot open the CRM list or detail page or call addContactLogAction", async () => {
  const s = setup();
  process.env.NLIGHT_CRM_SINCE = EARLY;
  const m = s.member("Page Guarded");
  const pos = loadPos(s);
  const form = () => {
    const f = new FormData();
    f.set("memberId", String(m.id));
    f.set("contactType", "service");
    f.set("channel", "phone");
    f.set("outcome", "reached");
    return f;
  };
  const contactCount = () => (s.db.prepare("SELECT COUNT(*) AS n FROM member_contact_logs").get() as { n: number }).n;

  pos.as("cashier1");
  await assert.rejects(() => pos.list({}), redirectedTo("/?denied=1"));
  await assert.rejects(() => pos.detail(String(m.id)), redirectedTo("/?denied=1"));
  await assert.rejects(() => pos.action(form()), redirectedTo("/?denied=1"));

  pos.as(null);
  await assert.rejects(() => pos.list({}), redirectedTo("/login"));
  await assert.rejects(() => pos.detail(String(m.id)), redirectedTo("/login"));
  await assert.rejects(() => pos.action(form()), redirectedTo("/login"));

  assert.equal(contactCount(), 0);
  assert.equal(s.audit().length, 0, "refused page loads are not logged as views");

  pos.as("manager1");
  await pos.list({});
  await pos.detail(String(m.id));
  const saved = await pos.action(form());
  assert.equal(saved?.ok, true);
  assert.equal(contactCount(), 1);
  assert.deepEqual(s.audit().map((r) => [r.staff_user_id, r.action, r.member_id]), [
    [s.manager.id, "list", null],
    [s.manager.id, "view", m.id],
  ], "page views are audited under the signed-in manager");
});

test("POS: CRM pages show CrmError messages and a generic message for other errors", async () => {
  const s = setup();
  const m = s.member("Error Text");
  const pos = loadPos(s);
  pos.as("manager1");
  const text = (node: unknown) => JSON.stringify(node);

  const saved = process.env.NLIGHT_CRM_SINCE;
  try {
    delete process.env.NLIGHT_CRM_SINCE;
    assert.match(text(await pos.list({})), /ยังไม่ได้ตั้งค่า NLIGHT_CRM_SINCE/);
    assert.match(text(await pos.detail(String(m.id))), /ยังไม่ได้ตั้งค่า NLIGHT_CRM_SINCE/);
  } finally {
    if (saved === undefined) delete process.env.NLIGHT_CRM_SINCE;
    else process.env.NLIGHT_CRM_SINCE = saved;
  }

  s.db.exec("DROP TABLE crm_access_audit");
  process.env.NLIGHT_CRM_SINCE = EARLY;
  const listOut = text(await pos.list({}));
  assert.match(listOut, /บันทึกประวัติการเข้าดูข้อมูลลูกค้าไม่สำเร็จ/);
  assert.doesNotMatch(listOut, /no such table/);
  s.db.exec("ALTER TABLE members RENAME TO members_hidden");
  const broken = text(await pos.list({}));
  assert.match(broken, /โหลดหน้าประวัติลูกค้าไม่สำเร็จ/);
  assert.doesNotMatch(broken, /members|no such table/);
  const brokenDetail = text(await pos.detail(String(m.id)));
  assert.match(brokenDetail, /โหลดหน้าประวัติลูกค้าไม่สำเร็จ/);
  assert.doesNotMatch(brokenDetail, /members|no such table/);
});
