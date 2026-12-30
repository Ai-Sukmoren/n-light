import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import * as m from "../src/index.ts";

function fixture(file = ":memory:") {
  const db = m.openDb(file);
  m.migrate(db);
  m.upsertStaffUser(db, { username: "cashier1", displayName: "Cashier One", role: "cashier", password: "password-cashier-1" });
  m.upsertStaffUser(db, { username: "cashier2", displayName: 'Cashier, "Two"', role: "cashier", password: "password-cashier-2" });
  m.upsertStaffUser(db, { username: "manager1", displayName: "Manager One", role: "manager", password: "password-manager-1" });
  const user = (name: string) => db.prepare("SELECT id, role FROM users WHERE username = ?").get(name) as { id: number; role: "cashier" | "manager" };
  const cashier = user("cashier1");
  const other = user("cashier2");
  const manager = user("manager1");
  m.receiveStock(db, "DEMO", 100, manager.id);
  const buyer = m.createMember(db, { displayName: "Demo Buyer", createdByUserId: manager.id, tier: "MEMBER" });
  m.grantFoundingWave1Coupons(db, buyer.code);

  const sell = (who: typeof cashier, price: number, payment: m.CheckoutInput["payment"], coupon = false) => {
    const total = coupon ? price - 25_000 : price;
    return m.checkout(db, {
      idempotencyKey: randomUUID(),
      cashier: who,
      requireOpenShift: true,
      expectedTotalSatang: total,
      lines: [{ sku: "DEMO", qty: 1 }],
      costs: new Map(),
      priceOf: () => ({
        name: "Demo product", size: "1", priceSatang: price, bv: 0, pvDeci: 0,
        memberCapPct: 0, boCapPct: 0, simulationOnly: false, allowFractionalQty: false,
      }),
      payment,
      ...(coupon ? { customerMemberCode: buyer.code, foundingCoupon: true } : {}),
    });
  };

  const previous = m.startShift(db, cashier.id, 100_000);
  sell(cashier, 12_300, { method: "cash" });
  m.endShift(db, cashier.id, previous, 112_300);

  const open = m.startShift(db, cashier.id, 234_500);
  const cash = sell(cashier, 145_600, { method: "cash", cashReceivedSatang: 150_000 });
  sell(cashier, 45_600, { method: "transfer" });
  sell(cashier, 67_800, { method: "card", terminalConfirmed: true, terminalTotalSatang: 67_800 });
  sell(cashier, 100_000, { method: "split", cashAmountSatang: 23_400, transferAmountSatang: 51_600, cashReceivedSatang: 23_400, transferConfirmed: true }, true);
  m.recordShiftCash(db, cashier.id, open, "paid_in", 31_200, "Demo paid in", randomUUID());
  m.recordShiftCash(db, cashier.id, open, "paid_out", 17_300, "Demo paid out", randomUUID());
  m.createReturn(db, {
    idempotencyKey: randomUUID(), receiptNo: cash.receiptNo, userId: cashier.id, requireOpenShift: true,
    reason: "Demo refund", refundMethod: "cash",
    lines: [{ saleLineId: m.getSale(db, cash.receiptNo)!.lines[0].id, qty: 1, restock: true }],
  });
  const voided = sell(cashier, 88_900, { method: "cash" });
  m.voidSale(db, { receiptNo: voided.receiptNo, userId: manager.id, reason: "Demo void" });
  sell(cashier, 150_000, { method: "cash" }, true);

  const managerShift = m.startShift(db, manager.id, 0);
  const otherShift = m.startShift(db, other.id, 0);
  m.endShift(db, other.id, otherShift, 0);

  db.prepare("UPDATE pos_shifts SET opened_at = '2026-01-15T02:00:00.000Z'").run();
  const get = (id: number) => m.getShiftById(db, id)!;
  return { db, cashier, other, manager, previous, open, managerShift, otherShift, get };
}


const header = "วันที่,กะ,พนักงาน,สถานะ,Cash (บาท),QR (บาท),Card (บาท),คูปอง Founding (บาท),คูปอง Founding (ใบ),คืนเงิน (บาท),Void (บาท),ยอดสุทธิ (บาท)";
const csv = (...rows: string[]) => "\uFEFF" + [header, ...rows].join("\r\n") + "\r\n";

// Literal golden output from before open-shift masking was introduced.
const previousClosed = "2026-01-15,กะ #1,Cashier One,ปิดกะแล้ว,123.00,0.00,0.00,0.00,0,0.00,0.00,123.00";
const demoClosed = "2026-01-15,กะ #2,Cashier One,ปิดกะแล้ว,2940.00,972.00,678.00,500.00,2,1456.00,889.00,3134.00";
const otherClosed = '2026-01-15,กะ #4,"Cashier, ""Two""",ปิดกะแล้ว,0.00,0.00,0.00,0.00,0,0.00,0.00,0.00';
const demoOpen = "2026-01-15,กะ #2,Cashier One,รอปิดกะ,,972.00,678.00,500.00,2,,,";
const managerOpen = "2026-01-15,กะ #3,Manager One,รอปิดกะ,,0.00,0.00,0.00,0,,,";

function setup(t: TestContext) {
  const f = fixture();
  t.after(() => f.db.close());
  return f;
}
const bytes = (s: string) => Buffer.from(s, "utf8");

test("open shift CSV hides cash figures across cash, QR, card, split tender, cash movements, refunds and voids", (t) => {
  const f = setup(t);
  const totals = m.shiftTotals(f.db, f.get(f.open));
  assert.equal(totals.cashSales, 294_000);
  assert.equal(totals.transferSales, 97_200);
  assert.equal(totals.cardSales, 67_800);
  assert.equal(totals.cashRefunds, 145_600);
  assert.equal(totals.paidIn, 31_200);
  assert.equal(totals.paidOut, 17_300);
  assert.equal(totals.expected, 396_800);

  const result = m.shiftSummaryCsv(f.db, [f.get(f.open)]);
  assert.deepEqual(bytes(result), bytes(csv(demoOpen)));
  const cells = result.split("\r\n")[1].split(",");
  assert.equal(cells.length, 12);
  for (const column of ["Cash (บาท)", "คืนเงิน (บาท)", "Void (บาท)", "ยอดสุทธิ (บาท)"]) {
    assert.equal(cells[header.split(",").indexOf(column)], "", column);
  }
  for (const hidden of [totals.cashSales, f.get(f.open).opening_satang, totals.cashRefunds, totals.paidIn,
    totals.paidOut, totals.expected, totals.netSales, totals.voidTotal]) {
    assert.ok(!result.includes((hidden / 100).toFixed(2)), "open CSV must not contain a hidden amount");
  }
  // An open shift with no sales is masked too, rather than reporting zero cash.
  assert.equal(m.shiftSummaryCsv(f.db, [f.get(f.managerShift)]), csv(managerOpen));
});

test("closed shift CSV is byte-identical to the previous export", (t) => {
  const f = setup(t);
  assert.deepEqual(bytes(m.shiftSummaryCsv(f.db, [f.get(f.previous)])), bytes(csv(previousClosed)));
  m.endShift(f.db, f.cashier.id, f.open, 300_000);
  assert.deepEqual(bytes(m.shiftSummaryCsv(f.db, [f.get(f.open)])), bytes(csv(demoClosed)));
  assert.deepEqual(bytes(m.shiftSummaryCsv(f.db, [f.get(f.otherShift)])), bytes(csv(otherClosed)));
  assert.deepEqual(bytes(m.shiftSummaryCsv(f.db, [])), bytes(csv()));
});

test("mixed history masks only open shifts and preserves row order", (t) => {
  const f = setup(t);
  assert.deepEqual(
    bytes(m.shiftSummaryCsv(f.db, m.shiftHistory(f.db))),
    bytes(csv(otherClosed, managerOpen, demoOpen, previousClosed)),
  );
  m.endShift(f.db, f.cashier.id, f.open, 300_000);
  assert.deepEqual(
    bytes(m.shiftSummaryCsv(f.db, m.shiftHistory(f.db))),
    bytes(csv(otherClosed, managerOpen, demoClosed, previousClosed)),
  );
});

type GetHandler = (req: Request) => Promise<Response>;

/** Loads the real export route and staff session code, replacing only the database and cookie jar. */
function loadRoute(f: ReturnType<typeof fixture>) {
  const require = createRequire(import.meta.url);
  type TS = {
    ScriptTarget: { ES2022: number };
    ModuleKind: { CommonJS: number };
    transpileModule(source: string, options: unknown): { outputText: string };
  };
  const ts = require("typescript") as TS;
  let token: string | undefined;
  const sessions = new Map<string, string>();
  const modules = new Map<string, Record<string, unknown>>();
  const load = (relative: string): Record<string, unknown> => {
    const cached = modules.get(relative);
    if (cached) return cached;
    const source = readFileSync(new URL("../../../apps/pos/src/" + relative + ".ts", import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const module = { exports: {} as Record<string, unknown> };
    const db = { ...m, db: () => f.db };
    const localRequire = (name: string): unknown => {
      if (name === "@nlight/db") return db;
      if (name === "@/lib/session") return load("lib/session");
      if (name === "./staffPin") return load("lib/staffPin");
      if (name === "next/headers") return {
        cookies: async () => ({ get: (key: string) => key === "nlight_staff" && token ? { value: token } : undefined }),
      };
      if (name === "next/navigation") return { redirect: () => { throw new Error("redirect"); } };
      throw new Error("Unexpected import: " + name);
    };
    new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
    modules.set(relative, module.exports);
    return module.exports;
  };
  const get = load("app/shifts/export/route").GET as GetHandler;
  return (username: string | null, query = "") => {
    token = undefined;
    if (username) {
      if (!sessions.has(username)) {
        const passwords: Record<string, string> = {
          cashier1: "password-cashier-1",
          cashier2: "password-cashier-2",
          manager1: "password-manager-1",
        };
        const login = m.staffLogin(f.db, username, passwords[username]);
        assert.ok(login.ok);
        sessions.set(username, login.token);
      }
      token = sessions.get(username);
    }
    return get(new Request("http://localhost/shifts/export" + query));
  };
}

async function body(res: Response): Promise<string> {
  // ignoreBOM keeps the leading BOM so the entire response can be compared.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await res.arrayBuffer());
}

test("export route applies open-shift masking to cashiers and managers and keeps existing permissions", async (t) => {
  const f = setup(t);
  const request = loadRoute(f);
  const own = "?id=" + f.open;

  for (const query of ["", own]) assert.equal((await request(null, query)).status, 401);

  const single = await request("cashier1", own);
  assert.equal(single.status, 200);
  assert.equal(await body(single), csv(demoOpen));
  assert.equal(single.headers.get("Content-Type"), "text/csv; charset=utf-8");
  assert.equal(single.headers.get("Content-Disposition"), 'attachment; filename="nlight-shift-' + f.open + '.csv"');
  assert.equal(single.headers.get("Cache-Control"), "no-store");

  const history = await request("cashier1");
  assert.equal(history.status, 200);
  assert.equal(await body(history), csv(demoOpen, previousClosed));
  assert.equal(history.headers.get("Content-Disposition"), 'attachment; filename="nlight-shifts-' + m.todayInBangkok() + '.csv"');

  // Extra query parameters cannot request the full figures.
  assert.equal(await body(await request("cashier1", own + "&full=1&role=manager")), csv(demoOpen));

  for (const id of [f.managerShift, f.otherShift]) {
    const denied = await request("cashier1", "?id=" + id);
    assert.equal(denied.status, 403);
    assert.equal(await body(denied), "Forbidden");
  }
  assert.equal((await request("cashier2", own)).status, 403);
  assert.equal(await body(await request("cashier2")), csv(otherClosed));

  assert.equal(await body(await request("manager1", own)), csv(demoOpen));
  assert.equal(await body(await request("manager1", "?id=" + f.managerShift)), csv(managerOpen));
  assert.equal(await body(await request("manager1")), csv(otherClosed, managerOpen, demoOpen, previousClosed));

  m.endShift(f.db, f.cashier.id, f.open, 300_000);
  for (const username of ["cashier1", "manager1"]) {
    assert.equal(await body(await request(username, own)), csv(demoClosed));
  }
  assert.equal(await body(await request("cashier1")), csv(demoClosed, previousClosed));
  assert.equal((await request("cashier2", own)).status, 403);
});
