import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openDb, migrate, upsertStaffUser, createMember, findMember, listMembers,
  normalizeEmail, setMemberPassword,
} from "../src/index.ts";
import {
  memberLogin, memberFromSession, SESSION_IDLE_SECONDS, REMEMBER_ME_SECONDS,
} from "../src/public.ts";

const password = "shared-member-pass-123";

function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username: "staff1", displayName: "พนักงาน", role: "cashier", password: "password-1" });
  return { db, staffId: 1 };
}

test("normalizeEmail trims, lowercases, and rejects invalid formats", () => {
  assert.equal(normalizeEmail("  Alice.Test+1@Example.COM  "), "alice.test+1@example.com");
  assert.equal(normalizeEmail("user@nlight.co.th"), "user@nlight.co.th");
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail("   "), null);
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail("a@b"), null);
  assert.equal(normalizeEmail("a@b.c"), null);
  assert.equal(normalizeEmail("two words@example.com"), null);
  assert.equal(normalizeEmail(null), null);
});

test("createMember stores optional email, enforces case-insensitive uniqueness, leaves email_verified_at NULL", () => {
  const { db, staffId } = setup();
  const a = createMember(db, { displayName: "สมชาย", phone: "0812345678", email: "  Somchai@Example.COM ", createdByUserId: staffId });
  const row = db.prepare("SELECT email, email_normalized, email_verified_at FROM members WHERE id = ?").get(a.id) as {
    email: string | null; email_normalized: string | null; email_verified_at: string | null;
  };
  assert.equal(row.email, "Somchai@Example.COM");
  assert.equal(row.email_normalized, "somchai@example.com");
  assert.equal(row.email_verified_at, null);

  // Duplicate email (different case) rejected.
  assert.throws(
    () => createMember(db, { displayName: "สมหญิง", email: "SOMCHAI@example.com", createdByUserId: staffId }),
    /อีเมลนี้ถูกใช้สมัครสมาชิกแล้ว/,
  );

  // Invalid email rejected.
  assert.throws(
    () => createMember(db, { displayName: "สมปอง", email: "bad-email@", createdByUserId: staffId }),
    /อีเมลไม่ถูกต้อง/,
  );

  // Multiple members without email are allowed (partial UNIQUE index ignores NULL).
  const b = createMember(db, { displayName: "ไม่มีอีเมล 1", createdByUserId: staffId });
  const c = createMember(db, { displayName: "ไม่มีอีเมล 2", email: "   ", createdByUserId: staffId });
  assert.notEqual(b.id, c.id);
});

test("memberLogin accepts email, mobile phone, or membership number with the same password", () => {
  const { db, staffId } = setup();
  const m = createMember(db, {
    displayName: "กนก",
    phone: "089-111-2222",
    email: "Kanok@NLight.co.th",
    createdByUserId: staffId,
  });
  setMemberPassword(db, m.code, password);

  const byEmail = memberLogin(db, "  kanok@nlight.co.th ", password);
  assert.equal(byEmail.ok, true);
  if (byEmail.ok) {
    assert.equal(memberFromSession(db, byEmail.token)?.id, m.id);
  }

  const byPhone = memberLogin(db, "+66 89-111-2222", password);
  assert.equal(byPhone.ok, true);
  if (byPhone.ok) {
    assert.equal(memberFromSession(db, byPhone.token)?.id, m.id);
  }

  const byCode = memberLogin(db, m.code, password);
  assert.equal(byCode.ok, true);
  if (byCode.ok) {
    assert.equal(memberFromSession(db, byCode.token)?.id, m.id);
  }

  // Generic invalid error for unknown email, malformed email, or wrong password (no enumeration).
  assert.deepEqual(memberLogin(db, "unknown@nlight.co.th", password), { ok: false, reason: "invalid" });
  assert.deepEqual(memberLogin(db, "not-valid@", password), { ok: false, reason: "invalid" });
  assert.deepEqual(memberLogin(db, "kanok@nlight.co.th", "wrong-password"), { ok: false, reason: "invalid" });
});

test("session without Remember me expires after 3h of inactivity and slides on activity", () => {
  const { db, staffId } = setup();
  const m = createMember(db, { displayName: "วิทยา", email: "wit@example.com", createdByUserId: staffId });
  setMemberPassword(db, m.code, password);

  const t0 = new Date("2026-12-26T10:00:00.000Z");
  const login = memberLogin(db, "wit@example.com", password, { rememberMe: false, now: t0 });
  assert.equal(login.ok, true);
  if (!login.ok) return;
  assert.equal(login.rememberMe, false);
  assert.equal(login.ttlSeconds, SESSION_IDLE_SECONDS);
  assert.equal(SESSION_IDLE_SECONDS, 3 * 3600);

  // Active at +2h 30m: still valid AND slides expiry to t0 + 5h 30m.
  const t1 = new Date(t0.getTime() + (2.5 * 3600 * 1000));
  assert.equal(memberFromSession(db, login.token, t1)?.id, m.id);

  // Still valid at +5h 00m (2.5h after t1, even though >3h after t0!).
  const t2 = new Date(t0.getTime() + (5 * 3600 * 1000));
  assert.equal(memberFromSession(db, login.token, t2)?.id, m.id);

  // Idle for 3h 01m after t2 -> expired!
  const t3 = new Date(t2.getTime() + (3 * 3600 + 60) * 1000);
  assert.equal(memberFromSession(db, login.token, t3), null);
});

test("session with Remember me lasts 7 days and slides on activity", () => {
  const { db, staffId } = setup();
  const m = createMember(db, { displayName: "นภา", email: "napa@example.com", createdByUserId: staffId });
  setMemberPassword(db, m.code, password);

  const t0 = new Date("2026-12-26T10:00:00.000Z");
  const login = memberLogin(db, "napa@example.com", password, { rememberMe: true, now: t0 });
  assert.equal(login.ok, true);
  if (!login.ok) return;
  assert.equal(login.rememberMe, true);
  assert.equal(login.ttlSeconds, REMEMBER_ME_SECONDS);
  assert.equal(REMEMBER_ME_SECONDS, 7 * 24 * 3600);

  // Idle for 6 days -> still valid, slides to +7d from t1.
  const t1 = new Date(t0.getTime() + 6 * 24 * 3600 * 1000);
  assert.equal(memberFromSession(db, login.token, t1)?.id, m.id);

  // Idle for 6 more days after t1 (day 12 from t0) -> still valid.
  const t2 = new Date(t1.getTime() + 6 * 24 * 3600 * 1000);
  assert.equal(memberFromSession(db, login.token, t2)?.id, m.id);

  // Idle for 7d + 1m after t2 -> expired.
  const t3 = new Date(t2.getTime() + (7 * 24 * 3600 + 60) * 1000);
  assert.equal(memberFromSession(db, login.token, t3), null);
});

test("PDPA & POS boundary: email is never returned in member queries and POS findMember stays code/phone only", () => {
  const { db, staffId } = setup();
  const m = createMember(db, {
    displayName: "ปาริชาติ",
    phone: "0823334444",
    email: "private@example.com",
    createdByUserId: staffId,
  });
  setMemberPassword(db, m.code, password);

  // POS findMember does NOT resolve email.
  assert.equal(findMember(db, "private@example.com"), null);

  // findMember / listMembers / memberFromSession do not expose email columns.
  const found = findMember(db, m.code);
  assert.ok(found);
  assert.equal("email" in found, false);
  assert.equal("email_normalized" in found, false);
  assert.equal("email_verified_at" in found, false);

  const listed = listMembers(db)[0];
  assert.equal("email" in listed, false);
  assert.equal("email_normalized" in listed, false);

  const login = memberLogin(db, "private@example.com", password);
  assert.equal(login.ok, true);
  if (login.ok) {
    const sess = memberFromSession(db, login.token);
    assert.ok(sess);
    assert.equal("email" in sess, false);
    assert.equal("email_normalized" in sess, false);
  }
});
