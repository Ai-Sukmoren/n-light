import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { migrate, openDb, upsertStaffUser, createMember, issueMemberActivation } from "../src/index.ts";
import {
  memberLogin, redeemMemberActivationWithCompliance, latestMemberConsent, checkMemberAge, PRIVACY_NOTICE_VERSION,
} from "../src/public.ts";

const repo = path.join(import.meta.dirname, "..", "..", "..");
const sf = (...p: string[]) => path.join(repo, "apps", "storefront", ...p);
const read = (p: string) => readFileSync(p, "utf8");
const password = "a new strong passphrase";

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "manager", displayName: "Manager", role: "manager", password });
  const m = createMember(db, { displayName: "Test member", createdByUserId: 1 });
  const token = issueMemberActivation(db, 1, m.code)!;
  return { db, m, token };
}

// ---- Age >= 20 (Asia/Bangkok calendar date) ----

// 2026-12-25 12:00 Bangkok = 05:00 UTC.
const noon = new Date("2026-12-25T05:00:00Z");

test("age: under 20 rejected, exactly 20 accepted, day-before boundary rejected", () => {
  assert.deepEqual(checkMemberAge("2006-12-25", noon), { ok: true, iso: "2006-12-25" });
  assert.deepEqual(checkMemberAge("2006-12-26", noon), { ok: false, error: "underage" });
  assert.deepEqual(checkMemberAge("2007-01-01", noon), { ok: false, error: "underage" });
  assert.deepEqual(checkMemberAge("1990-06-15", noon), { ok: true, iso: "1990-06-15" });
});

test("age: uses the Bangkok date, not UTC, around midnight", () => {
  // 2026-12-25 00:30 Bangkok = 2026-12-24 17:30 UTC: in Bangkok it is already the 20th birthday.
  const justAfterMidnightBkk = new Date("2026-12-24T17:30:00Z");
  assert.equal(checkMemberAge("2006-12-25", justAfterMidnightBkk).ok, true);
  // 2026-12-24 23:30 Bangkok = 16:30 UTC: still the day before the birthday.
  const beforeMidnightBkk = new Date("2026-12-24T16:30:00Z");
  assert.deepEqual(checkMemberAge("2006-12-25", beforeMidnightBkk), { ok: false, error: "underage" });
});

test("age: 29 February birthdays and invalid input", () => {
  // Born 2008-02-29: on 2028-02-29 the person turns 20.
  assert.equal(checkMemberAge("2008-02-29", new Date("2028-02-29T05:00:00Z")).ok, true);
  // Born 2007-02-28 turns 20 on 2027-02-28; 2027-02-27 is too early.
  assert.equal(checkMemberAge("2007-02-28", new Date("2027-02-27T05:00:00Z")).ok, false);
  assert.deepEqual(checkMemberAge("", noon), { ok: false, error: "required" });
  assert.deepEqual(checkMemberAge("25/12/2000", noon), { ok: false, error: "format" });
  assert.deepEqual(checkMemberAge("2001-02-30", noon), { ok: false, error: "invalid" });
  assert.deepEqual(checkMemberAge("2030-01-01", noon), { ok: false, error: "future" });
});

// ---- Migration safety ----

test("migration adds nullable date_of_birth and member_consents without rebuilding members", () => {
  const { db, m } = setup();
  const cols = db.prepare("PRAGMA table_info(members)").all() as { name: string; notnull: number }[];
  const dob = cols.find((c) => c.name === "date_of_birth");
  assert.ok(dob, "date_of_birth column exists");
  assert.equal(dob!.notnull, 0, "legacy rows may keep NULL");
  assert.equal((db.prepare("SELECT date_of_birth FROM members WHERE id = ?").get(m.id) as { date_of_birth: null }).date_of_birth, null);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  const refs = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE '%REFERENCES members%'").all() as { name: string }[];
  assert.ok(refs.some((r) => r.name === "member_consents"));
  assert.equal(migrate(db).length, 0, "migration is recorded and not re-applied");
});

// ---- Consent persistence ----

test("activation stores date of birth, privacy version + timestamp; marketing defaults to false", () => {
  const { db, m, token } = setup();
  const now = new Date("2026-12-25T05:00:00Z");
  const r = redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2000-01-01", privacyAccepted: true }, now);
  assert.deepEqual(r, { ok: true });
  assert.equal((db.prepare("SELECT date_of_birth FROM members WHERE id = ?").get(m.id) as { date_of_birth: string }).date_of_birth, "2000-01-01");
  const c = latestMemberConsent(db, m.id)!;
  assert.equal(c.privacy_notice_version, PRIVACY_NOTICE_VERSION);
  assert.equal(c.privacy_notice_version, "v1.0-2026-12-25");
  assert.equal(c.privacy_accepted_at, now.toISOString());
  assert.equal(c.marketing_opt_in, 0);
  assert.equal(memberLogin(db, m.code, password).ok, true);
});

test("marketing opt-in is stored separately only when explicitly chosen", () => {
  const { db, m, token } = setup();
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2000-01-01", privacyAccepted: true, marketingOptIn: true }), { ok: true });
  assert.equal(latestMemberConsent(db, m.id)!.marketing_opt_in, 1);
});

test("activation fails without privacy acknowledgement, without DOB, or when under 20; code stays usable", () => {
  const { db, m, token } = setup();
  const now = new Date("2026-12-25T05:00:00Z");
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2000-01-01", privacyAccepted: false, marketingOptIn: true }, now), { ok: false, reason: "privacy_required" });
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "", privacyAccepted: true }, now), { ok: false, reason: "dob_required" });
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2006-12-26", privacyAccepted: true }, now), { ok: false, reason: "underage" });
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2001-02-30", privacyAccepted: true }, now), { ok: false, reason: "dob_invalid" });
  assert.equal(latestMemberConsent(db, m.id), null);
  assert.equal(memberLogin(db, m.code, password).ok, false);
  // Exactly 20 on the Bangkok date succeeds with the same code.
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2006-12-25", privacyAccepted: true }, now), { ok: true });
  assert.deepEqual(redeemMemberActivationWithCompliance(db, token, password, { dateOfBirth: "2000-01-01", privacyAccepted: true }, now), { ok: false, reason: "invalid_token" });
});

test("consent rows require version and timestamp", () => {
  const { db, m } = setup();
  assert.throws(() => db.prepare("INSERT INTO member_consents (member_id, privacy_notice_version, privacy_accepted_at) VALUES (?, NULL, '2026-12-25T00:00:00Z')").run(m.id));
  assert.throws(() => db.prepare("INSERT INTO member_consents (member_id, privacy_notice_version, privacy_accepted_at) VALUES (?, '', '2026-12-25T00:00:00Z')").run(m.id));
  assert.throws(() => db.prepare("INSERT INTO member_consents (member_id, privacy_notice_version, privacy_accepted_at) VALUES (?, 'v1.0-2026-12-25', NULL)").run(m.id));
  db.prepare("INSERT INTO member_consents (member_id, privacy_notice_version, privacy_accepted_at) VALUES (?, 'v1.0-2026-12-25', '2026-12-25T00:00:00Z')").run(m.id);
  assert.equal(latestMemberConsent(db, m.id)!.marketing_opt_in, 0, "column default is not opted in");
});

// ---- Storefront compliance (source-level checks) ----

test("storefront: /catalog -> /products and /auth -> /member/login redirects", () => {
  const cfg = read(sf("next.config.ts"));
  assert.match(cfg, /source:\s*"\/catalog",\s*destination:\s*"\/products"/);
  assert.match(cfg, /source:\s*"\/auth",\s*destination:\s*"\/member\/login"/);
});

test("storefront: activation form asks DOB, requires privacy acknowledgement, marketing unchecked by default", () => {
  const form = read(sf("src", "app", "member", "activate", "ActivationForm.tsx"));
  assert.match(form, /name="dob"[^>]*required/);
  assert.match(form, /name="privacy" required/);
  assert.match(form, /href="\/privacy"/);
  assert.match(form, /name="marketing" defaultChecked=\{false\}/);
  assert.doesNotMatch(form, /name="marketing"[^>]*required/);
  const actions = read(sf("src", "app", "member", "activate", "actions.ts"));
  assert.match(actions, /redeemMemberActivationWithCompliance/);
});

test("storefront: Privacy Notice cites SQLite, PDPA s.23 / s.24(3), no health data or Por.Thor.33, no Neon/AWS", () => {
  const page = read(sf("src", "app", "privacy", "page.tsx")) + read(sf("src", "lib", "privacy.ts"));
  assert.match(page, /SQLite บนเซิร์ฟเวอร์ร้าน/);
  assert.match(page, /มาตรา 23/);
  assert.match(page, /มาตรา 24\(3\)/);
  assert.match(page, /ไม่เก็บข้อมูลสุขภาพหรือใบ ภ\.ท\.33/);
  assert.match(page, /PRIVACY_NOTICE_VERSION/);
  assert.equal(PRIVACY_NOTICE_VERSION, "v1.0-2026-12-25");
  assert.doesNotMatch(page, /neon|aws|amazon/i);
});

test("storefront: points terms page and links", () => {
  const page = read(sf("src", "app", "member", "points-terms", "page.tsx"));
  assert.match(page, /12 เดือน/);
  assert.match(page, /ปลดล็อกหลังยืนยันอีเมล/);
  assert.match(page, /คืนสินค้า/);
  assert.match(page, /ทุจริต/);
  assert.match(read(sf("src", "app", "member", "page.tsx")), /href="\/member\/points-terms"/);
  const about = read(sf("src", "app", "about", "page.tsx")) + read(sf("src", "lib", "i18n", "dict.ts"));
  assert.match(about, /href="\/member\/points-terms"/);
  assert.doesNotMatch(about, /อยู่ระหว่างจัดทำ/);
});

test("storefront: academy and member page show Comp Plan v2.1.6 5%-17%; engine params untouched", async () => {
  const academy = read(sf("src", "app", "member", "academy", "page.tsx"));
  assert.match(academy, /5%–17%/);
  assert.match(academy, /COMP_DISPLAY_VERSION/);
  const member = read(sf("src", "app", "member", "page.tsx"));
  assert.match(member, /COMP_DISPLAY_VERSION/);
  assert.match(member, /member-points/, "BV/PV summary stays on /member");
  assert.match(member, /academy-link/, "rank/academy link stays on /member");
  const disp = await import(pathToFileURL(sf("src", "lib", "comp-display-v216.ts")).href);
  assert.equal(disp.COMP_DISPLAY_VERSION, "v2.1.6");
  assert.deepEqual([...disp.COMP_V216_DIFFERENTIAL_PCT], [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.equal(disp.COMP_V216_BREAKAWAY_PCT, 16.5);
  assert.equal(disp.COMP_V216_D_PLUS_O_MAX_PCT, 17);
  assert.equal(disp.COMP_V216_LEADERSHIP_MAX_PCT, 4);
  assert.equal(disp.COMP_V216_POOL_MAX_PCT, 21);
  const rows = disp.compV216RankReference();
  assert.equal(rows[0].label, "Nigredo 0");
  assert.equal(rows[0].differentialPct, 5);
  assert.equal(rows[12].label, "Rubedo 3");
  assert.equal(rows[12].differentialPct, 17);
});

test("storefront: /member renders a local SVG QR of the member code", async () => {
  const member = read(sf("src", "app", "member", "page.tsx"));
  assert.match(member, /data-testid="member-qr"/);
  assert.match(member, /qrSvg\(m\.member_code/);
  const qr = await import(pathToFileURL(sf("src", "lib", "qr.ts")).href);
  const svg = qr.qrSvg("M0001", "QR");
  assert.match(svg, /^<svg /);
  assert.doesNotMatch(read(sf("src", "lib", "qr.ts")), /https?:\/\/(?!www\.w3\.org)/);
  const m = qr.qrMatrix("M0001");
  assert.equal(m.size, 21);
  // Finder pattern corners are dark.
  assert.equal(m.modules[0][0], true);
  assert.equal(m.modules[0][20], true);
  assert.equal(m.modules[20][0], true);
});

test("storefront: public pages have no flower ads, disease-treatment claims or online payment", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = path.join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx|ts)$/.test(n)) files.push(p);
    }
  };
  walk(sf("src", "app"));
  // Drop comments: code comments mention excluded flowers, and UI copy tells members NOT to make treatment claims.
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const pub = files.filter((f) => !f.includes(`${path.sep}member${path.sep}`)).map((f) => strip(read(f))).join("\n");
  assert.doesNotMatch(pub, /ช่อดอก|ดอกกัญชา|cannabis flower/i);
  const claims = pub.replace(/ไม่อ้างสรรพคุณรักษาโรค/g, "");
  assert.doesNotMatch(claims, /รักษาโรค|บำบัดโรค|หายจากโรค|cure[sd]? (disease|cancer)/i);
  assert.doesNotMatch(pub, /checkout|\bomise\b|\bstripe\b|ชำระเงินออนไลน์|ตะกร้าสินค้า/i);
});
