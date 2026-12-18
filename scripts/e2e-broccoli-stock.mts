/** Run after npm run build -w @nlight/pos. Uses only temporary SQLite files. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readProducts, COLUMNS, SHEET, categories } from "@nlight/catalog";
import ExcelJS from "exceljs";
import { migrate, openDb, staffLogin, stockLevels, upsertStaffUser } from "@nlight/db";

const root = path.resolve(import.meta.dirname, "..");
const pos = path.join(root, "apps/pos");
const dir = mkdtempSync(path.join(tmpdir(), "nlight-mirror-e2e-"));
const workbook = path.join(dir, "synthetic-products.xlsx");
const book=new ExcelJS.Workbook(), sheet=book.addWorksheet(SHEET);
sheet.addRow(Object.values(COLUMNS));
for(const [sku,name,size] of [["QA-PIECE","QA Piece","1 ชิ้น"],["QA-GRAM","QA Gram","กรัม"]]){
  sheet.addRow(Object.keys(COLUMNS).map(key=>({sku,name,size,category:categories[0].slug,price:100,public:"no",sample:"no",cannabisFlower:"no",simulationOnly:"no"})[key]??""));
}
await book.xlsx.writeFile(workbook);
const { products } = await readProducts(workbook);
const piece = products.find(({ size, sample }) => size === "1 ชิ้น" && !sample);
const gram = products.find(({ size, sample }) => size === "กรัม" && !sample);
assert.ok(piece && gram, "fixture catalog contains piece and gram units");
const basePath: string = JSON.parse(readFileSync(path.join(pos, ".next/routes-manifest.json"), "utf8")).basePath ?? "";
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const addr = socket.address();
assert.ok(addr && typeof addr === "object");
await new Promise<void>((resolve, reject) => socket.close((err) => err ? reject(err) : resolve()));

const posDb = path.join(dir, "pos.db");
const mirrorDb = path.join(dir, "mirror.db");
const marker = "STOCK-MIRROR-ONLY-TEST";
const password = "synthetic-test-pass";
const auth = openDb(posDb);
migrate(auth);
const cookies = new Map<string, string>();
for (const role of ["manager", "cashier"] as const) {
  upsertStaffUser(auth, { username: role, displayName: role, role, password });
  const login = staffLogin(auth, role, password);
  assert.ok(login.ok);
  cookies.set(role, "nlight_staff=" + login.token);
}
auth.close();

const source = new DatabaseSync(mirrorDb);
source.exec("PRAGMA journal_mode=WAL; CREATE TABLE stock (sku TEXT PRIMARY KEY, qty INTEGER); CREATE TABLE stock_movements (created_at TEXT, operation TEXT);");
const insert = source.prepare("INSERT INTO stock VALUES (?, ?)");
insert.run(piece.sku, 0);
insert.run(gram.sku, 125);
insert.run(marker, 432100);
source.prepare("INSERT INTO stock_movements VALUES (?, ?)").run("2026-12-18T03:00:00.000Z", "test");

const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"),
  "start", "-H", "127.0.0.1", "-p", String(addr.port)], {
  cwd: pos, env: { ...process.env, NODE_ENV: "production", NLIGHT_DB: posDb,
    NLIGHT_BROCCOLI_STOCK_DB: mirrorDb, NLIGHT_PRODUCTS_XLSX: workbook }, stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk; });
server.stderr.on("data", (chunk) => { logs += chunk; });

const get = async (route: string, cookie?: string, rsc = false) => {
  const r = await fetch("http://127.0.0.1:" + addr.port + basePath + route + (rsc ? "?_rsc" : ""), {
    redirect: "manual", headers: { ...(cookie ? { Cookie: cookie } : {}), ...(rsc ? { RSC: "1" } : {}) },
  });
  return { status: r.status, cache: r.headers.get("cache-control"), location: r.headers.get("location") ?? "", content: await r.text() };
};
let sourceOpen = true;
try {
  for (let i = 0; ; i++) {
    try { await get("/login"); break; } catch { /* wait for server */ }
    if (i === 100) throw new Error("POS failed to start: " + logs);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  for (const rsc of [false, true]) {
    for (const [cookie, target] of [[undefined, "/login"], [cookies.get("cashier"), "?denied=1"]] as const) {
      const denied = await get("/stock/broccoli", cookie, rsc);
      assert.ok((denied.location + denied.content).includes(target), "role gate redirects: " + target + ", RSC=" + rsc + ", status=" + denied.status + ", location=" + denied.location);
      assert.ok(!denied.content.includes(marker) && !denied.content.includes("4,321"), "no stock data on unauthorized routes");
    }
  }
  const managerStock = await get("/stock", cookies.get("manager"));
  const cashierStock = await get("/stock", cookies.get("cashier"));
  assert.ok(managerStock.content.includes("/stock/broccoli"));
  assert.ok(!cashierStock.content.includes("/stock/broccoli"));

  const allowed = await get("/stock/broccoli", cookies.get("manager"));
  assert.equal(allowed.status, 200);
  assert.match(allowed.cache ?? "", /no-store/);
  assert.ok(allowed.content.includes(marker) && allowed.content.includes("4,321") && allowed.content.includes("1.25"));
  assert.ok(allowed.content.includes("ชิ้น") && allowed.content.includes("กรัม") && allowed.content.includes("ไม่ระบุ"));
  assert.ok(!allowed.content.includes("mirror.db"), "file path not rendered");

  source.prepare("UPDATE stock SET qty = ? WHERE sku = ?").run(543200, marker);
  const refreshed = await get("/stock/broccoli", cookies.get("manager"));
  assert.ok(refreshed.content.includes("5,432") && !refreshed.content.includes("4,321"));
  source.close();
  sourceOpen = false;
  renameSync(mirrorDb, mirrorDb + ".offline");
  const offline = await get("/stock/broccoli", cookies.get("manager"));
  assert.ok(offline.content.includes("อ่านสต็อก Broccoli ไม่ได้") && !offline.content.includes(marker));

  const conn = openDb(posDb);
  assert.equal(stockLevels(conn).size, 0, "mirror never seeds the N-Light stock");
  conn.close();
  console.log("Broccoli mirror HTTP checks passed: manager, cashier, no session, RSC, refresh, no-store, offline, no N-Light stock writes");
} finally {
  if (sourceOpen) source.close();
  if (server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
  }
  rmSync(dir, { recursive: true, force: true });
}
