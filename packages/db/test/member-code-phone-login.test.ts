import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  openDb, migrate, migrations, upsertStaffUser, createMember, findMember, findMemberByIdentifier, listMembers,
  normalizeCode, normalizePhone, formatMemberCode, bangkokYear2, setMemberPassword, issueMemberActivation,
  checkout, quoteSale, receiveStock, grantFoundingWave1Coupons, foundingCouponSummaryForCode, getSale, type PricedItem,
} from "../src/index.ts";
import { memberLogin, memberFromSession, formatMemberCode as publicFormatMemberCode } from "../src/public.ts";

const password = "member-pass-123";
const ITEM: PricedItem = {
  name: "สบู่ขมิ้น", size: "100 ก.", priceSatang: 120_000, bv: 40, pvDeci: 40, memberCapPct: 10, boCapPct: 15,
  simulationOnly: false, allowFractionalQty: false,
};
const priceOf = (sku: string) => (sku === "SOAP" ? ITEM : undefined);

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "cashier1", displayName: "แคชเชียร์", role: "cashier", password: "password-1" });
  receiveStock(db, "SOAP", 100, 1);
  return { db, cashier: { id: 1, role: "cashier" as const } };
}

/** Inserts a legacy member row exactly as the old M-code scheme stored it. */
function legacyMember(db: ReturnType<typeof openDb>, code: string, name: string, phone: string | null = null) {
  const r = db.prepare(
    "INSERT INTO members (member_code, display_name, phone, joined_at, created_by_user_id, tier) VALUES (?, ?, ?, ?, 1, 'MEMBER')",
  ).run(code, name, phone, new Date().toISOString());
  return Number(r.lastInsertRowid);
}

const yy = bangkokYear2();

// ---- Membership Number format ----

test("new members get NL + YY + BBB + NNNNNN (store 001 by default, 000 for online), 13 chars, unique", () => {
  const { db } = setup();
  const a = createMember(db, { displayName: "หน้าร้าน", createdByUserId: 1 });
  const b = createMember(db, { displayName: "ออนไลน์", createdByUserId: 1, branchCode: "000" });
  assert.equal(a.code, "NL" + yy + "001" + "000001");
  assert.equal(b.code, "NL" + yy + "000" + "000002");
  assert.equal(a.code.length, 13);
  assert.match(a.code, /^NL\d{11}$/);
  assert.notEqual(a.code, b.code);
  assert.throws(() => createMember(db, { displayName: "x", createdByUserId: 1, branchCode: "01" }), /รหัสสาขา/);
});

test("YY uses the Asia/Bangkok calendar year, not UTC", () => {
  // 2026-12-31 18:00 UTC = 2027-01-01 01:00 Bangkok.
  assert.equal(bangkokYear2(new Date("2026-12-31T18:00:00Z")), "27");
  assert.equal(bangkokYear2(new Date("2026-12-31T16:00:00Z")), "26");
  const { db } = setup();
  const m = createMember(db, { displayName: "ปีใหม่", createdByUserId: 1, now: new Date("2026-12-31T18:00:00Z") });
  assert.equal(m.code, "NL27001000001");
});

test("NNNNNN is a global monotonic running number: no reset across years or branches", () => {
  const { db } = setup();
  const a = createMember(db, { displayName: "a", createdByUserId: 1, now: new Date("2026-06-01T00:00:00Z") });
  const b = createMember(db, { displayName: "b", createdByUserId: 1, branchCode: "000", now: new Date("2027-06-01T00:00:00Z") });
  const c = createMember(db, { displayName: "c", createdByUserId: 1, branchCode: "002", now: new Date("2028-06-01T00:00:00Z") });
  assert.deepEqual([a.code, b.code, c.code], ["NL26001000001", "NL27000000002", "NL28002000003"]);
});

test("running number continues after existing legacy M-code members", () => {
  const { db } = setup();
  legacyMember(db, "M0001", "เดิม 1");
  legacyMember(db, "M0002", "เดิม 2");
  const m = createMember(db, { displayName: "ใหม่", createdByUserId: 1 });
  assert.equal(m.code, "NL" + yy + "001" + "000003");
  assert.equal(findMember(db, "M0001")?.display_name, "เดิม 1");
});

test("normalizeCode strips spaces and hyphens and uppercases; formatMemberCode shows NL27-001-000001", () => {
  for (const v of ["NL27-001-000001", "nl27 001 000001", "NL27001000001", " nl27-001 000001 "]) {
    assert.equal(normalizeCode(v), "NL27001000001");
  }
  assert.equal(normalizeCode("m 0001"), "M0001");
  assert.equal(normalizeCode("m-0001"), "M0001");
  assert.equal(formatMemberCode("NL27001000001"), "NL27-001-000001");
  assert.equal(formatMemberCode("NL27000000042"), "NL27-000-000042");
  assert.equal(formatMemberCode("NL27-001-000001"), "NL27-001-000001");
  assert.equal(formatMemberCode("M0001"), "M0001");
  assert.equal(publicFormatMemberCode("NL27001000001"), "NL27-001-000001");
});

test("lookup accepts raw, hyphenated, spaced, lowercase Membership Numbers and legacy M0001", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "สมาชิก", createdByUserId: 1, now: new Date("2027-03-01T00:00:00Z") });
  legacyMember(db, "M0001", "เดิม");
  for (const v of [m.code, "NL27-001-000001", "nl27 001 000001", "NL27001000001"]) {
    assert.equal(findMember(db, v)?.id, m.id, v);
    assert.equal(findMemberByIdentifier(db, v)?.id, m.id, v);
  }
  assert.equal(findMember(db, "m0001")?.display_name, "เดิม");
  assert.equal(findMember(db, " M0001 ")?.display_name, "เดิม");
  assert.equal(findMember(db, "NL27-001-999999"), null);
});

// ---- Phone normalization and uniqueness ----

test("normalizePhone canonicalizes Thai mobile variants and rejects non-mobile strings", () => {
  for (const v of ["0812345678", "081-234-5678", "081 234 5678", "(081) 234.5678", "+66812345678", "+66 81 234 5678",
    "+66-81-234-5678", "66812345678", "66 81 234 5678", " 0812345678 "]) {
    assert.equal(normalizePhone(v), "0812345678", v);
  }
  assert.equal(normalizePhone("0912345678"), "0912345678");
  assert.equal(normalizePhone("+66612345678"), "0612345678");
  for (const v of ["", "021234567", "0212345678", "081234567", "08123456789", "0512345678", "+15551234567", "M0001",
    "NL27001000001", "NL27-001-000001", "abc", null, undefined]) {
    assert.equal(normalizePhone(v), null, String(v));
  }
});

test("createMember stores trimmed phone + canonical phone_normalized; invalid phones are rejected in Thai", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "a", phone: " +66 81-234-5678 ", createdByUserId: 1 });
  const row = db.prepare("SELECT phone, phone_normalized FROM members WHERE id = ?").get(m.id) as { phone: string; phone_normalized: string };
  assert.deepEqual({ ...row }, { phone: "+66 81-234-5678", phone_normalized: "0812345678" });
  assert.throws(() => createMember(db, { displayName: "b", phone: "02-123-4567", createdByUserId: 1 }), /เบอร์โทรไม่ถูกต้อง/);
  assert.throws(() => createMember(db, { displayName: "b", phone: "12345", createdByUserId: 1 }), /เบอร์โทรไม่ถูกต้อง/);
  // Blank phone = no phone.
  const c = createMember(db, { displayName: "c", phone: "   ", createdByUserId: 1 });
  assert.equal((db.prepare("SELECT phone_normalized FROM members WHERE id = ?").get(c.id) as { phone_normalized: null }).phone_normalized, null);
});

test("one phone = one account (UNIQUE across formats); multiple members without a phone are allowed", () => {
  const { db } = setup();
  createMember(db, { displayName: "a", phone: "0812345678", createdByUserId: 1 });
  for (const dup of ["081-234-5678", "+66812345678", "66812345678"]) {
    assert.throws(() => createMember(db, { displayName: "dup", phone: dup, createdByUserId: 1 }), /เบอร์โทรนี้ถูกใช้สมัครสมาชิกแล้ว/, dup);
  }
  createMember(db, { displayName: "n1", createdByUserId: 1 });
  createMember(db, { displayName: "n2", phone: null, createdByUserId: 1 });
  createMember(db, { displayName: "n3", phone: "", createdByUserId: 1 });
  assert.equal((db.prepare("SELECT COUNT(*) n FROM members").get() as { n: number }).n, 4);
  assert.throws(() => db.prepare("UPDATE members SET phone_normalized = '0812345678' WHERE display_name = 'n1'").run(), /UNIQUE/);
});

test("migration member-phone-unique-v1 backfills canonical phones, nulls invalid ones and survives duplicates", () => {
  const db = openDb(":memory:");
  // Apply every migration before member-phone-unique-v1.
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL) STRICT");
  db.exec("PRAGMA foreign_keys = OFF");
  for (const m of migrations) {
    if (m.id === "member-phone-unique-v1") break;
    db.exec(m.sql);
    db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, 'x')").run(m.id);
  }
  assert.ok(migrations.some((m) => m.id === "member-phone-unique-v1"));
  legacyMember(db, "M0001", "a", "081-111-1111");
  legacyMember(db, "M0002", "b", "+66 82 222 2222");
  legacyMember(db, "M0003", "c", "66833333333");
  legacyMember(db, "M0004", "d", "02-123-4567");
  legacyMember(db, "M0005", "e", null);
  legacyMember(db, "M0006", "f", "0811111111"); // duplicate of M0001 in another format
  legacyMember(db, "M0007", "g", "");
  assert.deepEqual(migrate(db), ["member-phone-unique-v1"]);
  const rows = db.prepare("SELECT member_code, phone_normalized FROM members ORDER BY id").all() as { member_code: string; phone_normalized: string | null }[];
  assert.deepEqual(rows.map((r) => [r.member_code, r.phone_normalized]), [
    ["M0001", "0811111111"], ["M0002", "0822222222"], ["M0003", "0833333333"], ["M0004", null],
    ["M0005", null], ["M0006", null], ["M0007", null],
  ]);
  assert.equal(findMember(db, "081 111 1111")?.member_code, "M0001");
  assert.equal(findMember(db, "M0006")?.member_code, "M0006");
  assert.deepEqual(migrate(db), []);
});

// ---- Dual-identifier lookup ----

test("findMember looks up by Thai mobile phone (any format) or by Membership Number", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "สมาชิก", phone: "089-555-1234", createdByUserId: 1 });
  for (const v of ["0895551234", "089 555 1234", "+66895551234", "66895551234", m.code, formatMemberCode(m.code)]) {
    assert.equal(findMember(db, v)?.id, m.id, v);
  }
  assert.equal(findMember(db, "0895550000"), null);
});

// ---- Login ----

test("login works with Membership Number (raw / hyphenated), mobile phone (08x / +668x) and legacy M0001", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "สมาชิก", phone: "0861112222", createdByUserId: 1 });
  setMemberPassword(db, m.code, password);
  const legacyId = legacyMember(db, "M0001", "เดิม", "0863334444");
  db.prepare("UPDATE members SET phone_normalized = '0863334444' WHERE id = ?").run(legacyId);
  setMemberPassword(db, "M0001", password);
  for (const v of [m.code, formatMemberCode(m.code), m.code.toLowerCase(), "0861112222", "086-111-2222", "+66861112222", "+66 86 111 2222", "66861112222"]) {
    const r = memberLogin(db, v, password);
    assert.ok(r.ok, v);
    assert.equal(memberFromSession(db, r.token)?.id, m.id, v);
  }
  for (const v of ["M0001", "m0001", "0863334444", "+66863334444"]) {
    const r = memberLogin(db, v, password);
    assert.ok(r.ok, v);
    assert.equal(memberFromSession(db, r.token)?.id, legacyId, v);
  }
});

test("login errors are generic: unknown identifier and wrong password look the same", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "สมาชิก", phone: "0861112222", createdByUserId: 1 });
  setMemberPassword(db, m.code, password);
  const wrongPw = memberLogin(db, m.code, "nope-nope");
  const unknownCode = memberLogin(db, "NL27001009999", "nope-nope");
  const unknownPhone = memberLogin(db, "0899999999", "nope-nope");
  const wrongPhonePw = memberLogin(db, "0861112222", "nope-nope");
  for (const r of [wrongPw, unknownCode, unknownPhone, wrongPhonePw]) assert.deepEqual(r, { ok: false, reason: "invalid" });
  // Phone of a member who has not set a password cannot log in, same generic error.
  const noPw = createMember(db, { displayName: "ยังไม่ตั้ง", phone: "0871112222", createdByUserId: 1 });
  assert.deepEqual(memberLogin(db, "0871112222", password), { ok: false, reason: "invalid" });
  assert.ok(noPw.id);
});

test("lockout is keyed on the canonical identifier (phone variants share one counter; code variants share one counter)", () => {
  const { db } = setup();
  const m = createMember(db, { displayName: "สมาชิก", phone: "0861112222", createdByUserId: 1 });
  setMemberPassword(db, m.code, password);
  const phones = ["0861112222", "086-111-2222", "+66861112222", "66861112222", "086 111 2222"];
  for (const p of phones) assert.deepEqual(memberLogin(db, p, "bad-password"), { ok: false, reason: "invalid" });
  assert.deepEqual(memberLogin(db, "+66-86-111-2222", password), { ok: false, reason: "locked" });
  const keys = (db.prepare("SELECT key FROM login_attempts ORDER BY key").all() as { key: string }[]).map((k) => k.key);
  assert.deepEqual(keys, ["member:0861112222"]);

  for (const c of [m.code, formatMemberCode(m.code), m.code.toLowerCase(), formatMemberCode(m.code), m.code]) {
    assert.deepEqual(memberLogin(db, c, "bad-password"), { ok: false, reason: "invalid" });
  }
  assert.deepEqual(memberLogin(db, formatMemberCode(m.code), password), { ok: false, reason: "locked" });
  const keys2 = (db.prepare("SELECT key FROM login_attempts ORDER BY key").all() as { key: string }[]).map((k) => k.key);
  assert.deepEqual(keys2, ["member:0861112222", "member:" + m.code]);
});

test("activation issuing accepts hyphenated NL codes and legacy M0001", () => {
  const { db } = setup();
  upsertStaffUser(db, { username: "manager", displayName: "Manager", role: "manager", password: "password-2" });
  const managerId = (db.prepare("SELECT id FROM users WHERE username = 'manager'").get() as { id: number }).id;
  const m = createMember(db, { displayName: "สมาชิก", createdByUserId: 1 });
  legacyMember(db, "M0001", "เดิม");
  assert.equal(issueMemberActivation(db, managerId, formatMemberCode(m.code))?.length, 43);
  assert.equal(issueMemberActivation(db, managerId, "M0001")?.length, 43);
  assert.equal(issueMemberActivation(db, managerId, "m 0001")?.length, 43);
});

// ---- POS quote / checkout / coupons by phone or formatted code ----

test("POS quote and checkout accept buyer and seller by mobile phone or formatted Membership Number", () => {
  const { db, cashier } = setup();
  const buyer = createMember(db, { displayName: "ผู้ซื้อ", phone: "0851112222", createdByUserId: 1, tier: "MEMBER" });
  const seller = createMember(db, { displayName: "ผู้ขาย", phone: "0853334444", createdByUserId: 1 });
  const lines = [{ sku: "SOAP", qty: 1 }];

  const byCode = quoteSale(db, { lines, customerMemberCode: buyer.code, priceOf });
  const byPhone = quoteSale(db, { lines, customerMemberCode: "+66 85 111 2222", priceOf });
  const byFormatted = quoteSale(db, { lines, customerMemberCode: formatMemberCode(buyer.code), priceOf });
  assert.equal(byPhone.total, byCode.total);
  assert.equal(byFormatted.total, byCode.total);
  assert.ok(byCode.discount > 0, "member price applied");
  const walkIn = quoteSale(db, { lines, priceOf });
  assert.ok(byCode.total < walkIn.total);

  const r = checkout(db, {
    idempotencyKey: randomUUID(), cashier, lines, priceOf, payment: { method: "cash" },
    customerMemberCode: "085-111-2222", sellingMemberCode: formatMemberCode(seller.code),
  });
  const saved = getSale(db, r.receiptNo)!;
  assert.equal(saved.customer_code, buyer.code);
  assert.equal(saved.seller_code, seller.code);

  const r2 = checkout(db, {
    idempotencyKey: randomUUID(), cashier, lines, priceOf, payment: { method: "cash" },
    customerMemberCode: formatMemberCode(buyer.code), sellingMemberCode: "0853334444",
  });
  const saved2 = getSale(db, r2.receiptNo)!;
  assert.equal(saved2.customer_code, buyer.code);
  assert.equal(saved2.seller_code, seller.code);
});

test("legacy M0001 buyers still get member pricing, and Founding coupons resolve by phone or formatted code", () => {
  const { db, cashier } = setup();
  const legacyId = legacyMember(db, "M0001", "เดิม", "0841112222");
  db.prepare("UPDATE members SET phone_normalized = '0841112222' WHERE id = ?").run(legacyId);
  const lines = [{ sku: "SOAP", qty: 1 }];
  const legacy = quoteSale(db, { lines, customerMemberCode: "M0001", priceOf });
  assert.ok(legacy.discount > 0);
  assert.equal(quoteSale(db, { lines, customerMemberCode: "0841112222", priceOf }).total, legacy.total);
  const r = checkout(db, { idempotencyKey: randomUUID(), cashier, lines, priceOf, payment: { method: "cash" }, customerMemberCode: "m0001" });
  assert.equal(getSale(db, r.receiptNo)!.customer_code, "M0001");

  grantFoundingWave1Coupons(db, "M0001");
  assert.equal(foundingCouponSummaryForCode(db, "084-111-2222")?.available, 4);
  const fresh = createMember(db, { displayName: "ใหม่", phone: "0843334444", createdByUserId: 1 });
  grantFoundingWave1Coupons(db, "+66843334444");
  assert.equal(foundingCouponSummaryForCode(db, formatMemberCode(fresh.code))?.available, 4);
  assert.equal(foundingCouponSummaryForCode(db, "0843334444")?.granted, 4);
});

// ---- PDPA ----

test("PDPA: phone and phone_normalized are never returned by findMember, listMembers, session or collections", () => {
  const { db } = setup();
  const sponsor = createMember(db, { displayName: "ผู้แนะนำ", phone: "0831112222", createdByUserId: 1 });
  const m = createMember(db, { displayName: "สมาชิก", phone: "0833334444", sponsorCode: sponsor.code, createdByUserId: 1 });
  setMemberPassword(db, m.code, password);
  const leak = (o: unknown) => {
    const s = JSON.stringify(o);
    assert.ok(!/phone/i.test(s), s);
    assert.ok(!s.includes("0833334444") && !s.includes("0831112222"), s);
  };
  leak(findMember(db, "0833334444"));
  leak(findMember(db, m.code));
  leak(listMembers(db));
  const login = memberLogin(db, "0833334444", password);
  assert.ok(login.ok);
  leak(memberFromSession(db, login.token));
  assert.equal(findMember(db, m.code)?.sponsor_code, sponsor.code);
});
