/**
 * End-to-end check that BV/PV never reach anonymous visitors and do reach signed-in members.
 * Needs a finished build:  npm run build && npm run test:points
 *
 * It starts the real storefront (next start) on a throw-away database, then fetches pages as an anonymous
 * visitor (HTML and the RSC payload that carries component props) and as a member with a real session cookie.
 * Nothing here reads or writes data/nlight.db.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { memberProducts, readProducts } from "@nlight/catalog";
import { formatBv, formatPv } from "@nlight/catalog/points";
import { checkout, createMember, migrate, openDb, receiveStock, setMemberPassword, upsertStaffUser, type PricedItem } from "@nlight/db";
import { createCollection, memberLogin, saveCollection } from "@nlight/db/public";

const root = path.resolve(import.meta.dirname, "..");
const xlsx = path.join(root, "data/products.xlsx");
const sf = path.join(root, "apps/storefront");
const tmp = mkdtempSync(path.join(tmpdir(), "nlight-points-"));
const dbFile = path.join(tmp, "e2e.db");
process.env.NLIGHT_DB = dbFile;
process.env.NLIGHT_PRODUCTS_XLSX = xlsx;
const PORT = 4391;
const basePath: string = JSON.parse(readFileSync(path.join(sf, ".next/routes-manifest.json"), "utf8")).basePath ?? "";
const url = (p: string) => `http://127.0.0.1:${PORT}${p === "/" ? basePath || "/" : basePath + (p.startsWith("/?") ? p.slice(1) : p)}`;

// ---- seed: one member who sold something, one published collection ------------------------------
const { products } = await readProducts();
const listed = memberProducts(products, { includeSamples: false });
const flowers = products.filter((p) => p.simulationOnly);
assert.ok(listed.length > 10 && flowers.length > 0, "real catalog should have web products and simulation flowers");
const withPoints = listed.filter((p) => p.bv > 0 && p.pvDeci > 0);
assert.ok(withPoints.length > 10, "catalog must carry BV/PV for this check to mean anything");

const conn = openDb(dbFile);
migrate(conn);
upsertStaffUser(conn, { username: "e2e", displayName: "e2e", role: "cashier", password: "e2e-password-1" });
const me = createMember(conn, { displayName: "สมาชิกทดสอบ", createdByUserId: 1 });
setMemberPassword(conn, me.code, "member-password-1");
const sold = withPoints[0];
const toPriced = (sku: string): PricedItem | undefined => {
  const p = products.find((x) => x.sku === sku);
  return p && {
    name: p.name, size: p.size, priceSatang: p.priceSatang, bv: p.bv, pvDeci: p.pvDeci,
    memberCapPct: p.memberCapPct, boCapPct: p.boCapPct, simulationOnly: p.simulationOnly, allowFractionalQty: false,
  };
};
receiveStock(conn, sold.sku, 10, 1);
checkout(conn, {
  idempotencyKey: randomUUID(), cashier: { id: 1, role: "cashier" }, priceOf: toPriced, lines: [{ sku: sold.sku, qty: 3 }],
  payment: { method: "transfer" }, sellingMemberCode: me.code,
});
const colId = createCollection(conn, me.id, "ชุดทดสอบ");
saveCollection(conn, me.id, colId, { title: "ชุดทดสอบ", intro: "", skus: [sold.sku], status: "published" }, new Set(listed.map((p) => p.sku)));
const slug = (conn.prepare("SELECT slug FROM collections WHERE id = ?").get(colId) as { slug: string }).slug;
const login = memberLogin(conn, me.code, "member-password-1");
assert.ok(login.ok, "member login");
const cookie = `nlight_member=${login.ok ? login.token : ""}`;
conn.close();

// ---- start the real server ----------------------------------------------------------------------
const server = spawn(path.join(root, "node_modules/.bin/next"), ["start", "-H", "127.0.0.1", "-p", String(PORT)], {
  cwd: sf, env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));
const stop = () => { server.kill("SIGTERM"); rmSync(tmp, { recursive: true, force: true }); };
process.on("exit", stop);

for (let i = 0; ; i++) {
  try { if ((await fetch(url("/robots.txt"))).ok) break; } catch { /* not up yet */ }
  if (i > 100) { console.error(log); throw new Error("storefront did not start"); }
  await new Promise((r) => setTimeout(r, 300));
}

// ---- helpers ------------------------------------------------------------------------------------
const get = async (p: string, opts: { cookie?: string; rsc?: boolean } = {}) => {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.rsc) headers.rsc = "1";
  // Next serves the RSC payload (the props sent to components) when the request carries a bare _rsc query key.
  const target = opts.rsc ? `${p}${p.includes("?") ? "&" : "?"}_rsc` : p;
  const r = await fetch(url(target), { headers, redirect: "manual" });
  return { status: r.status, location: r.headers.get("location") ?? "", body: await r.text() };
};
const text = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
// Any trace of the points: labels, the explanation, or the data field names carried in page props.
const POINTS = /\bPV\b|\bBV\b|pvDeci|"bv"|"pv"|คะแนนสะสมจากการซื้อ/;
const leaks = (s: string) => POINTS.exec(s)?.[0];

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };

try {
  // 1. Anonymous: every public page, as HTML and as the RSC payload.
  const publicPaths = ["/", "/products", `/products?q=${encodeURIComponent(sold.name)}`, `/products/${encodeURIComponent(sold.sku)}`,
    "/about", "/contact", `/c/${slug}`, "/sitemap.xml", "/member/login"];
  for (const p of publicPaths) {
    for (const rsc of [false, true]) {
      const r = await get(p, { rsc });
      ok(r.status === 200, `anonymous ${p}${rsc ? " (rsc)" : ""} should load, got ${r.status}`);
      const hit = leaks(r.body);
      ok(!hit, `anonymous ${p}${rsc ? " (rsc)" : ""} leaks "${hit}"`);
    }
  }
  // The shared collection page does show the product, but with price only.
  const pub = await get(`/c/${slug}`);
  ok(text(pub.body).includes(sold.name), "public collection lists the product");

  // 2. Anonymous on member pages: sent to the login page, no points in the response.
  for (const p of ["/member", "/member/products", `/member/collections/${colId}`, "/member/collections"]) {
    for (const rsc of [false, true]) {
      const r = await get(p, { rsc });
      // HTML requests get an HTTP redirect; RSC requests get a 200 whose payload only says "go to the login page".
      const toLogin = r.status >= 300 && r.status < 400 ? /\/member\/login/.test(r.location) : rsc && r.status === 200 && /\/member\/login/.test(r.body);
      ok(toLogin, `anonymous ${p}${rsc ? " (rsc)" : ""} should be sent to login (got ${r.status} ${r.location})`);
      ok(!leaks(r.body), `anonymous ${p} redirect body leaks "${leaks(r.body)}"`);
    }
  }
  // A made-up session cookie is the same as no cookie.
  const fake = await get("/member/products", { cookie: "nlight_member=not-a-real-token" });
  ok(fake.status >= 300 && fake.status < 400 && !leaks(fake.body), "forged cookie gets nothing");

  // 3. Member: products page shows price, PV and BV for the same numbers the POS uses.
  const mp = await get("/member/products", { cookie });
  ok(mp.status === 200, `member products page loads (${mp.status})`);
  ok(/PV/.test(mp.body) && /BV/.test(mp.body) && mp.body.includes("คะแนนสะสมจากการซื้อ"), "member products page has PV, BV and the note");
  for (const p of withPoints.slice(0, 5)) {
    const row = mp.body.split("<tr").find((c) => c.includes(`>${p.name}</a>`));
    ok(row, `member products lists ${p.sku}`);
    const cells = text(row!);
    ok(cells.includes(` ${formatPv(p.pvDeci)} `) && cells.trim().endsWith(formatBv(p.bv)), `${p.sku} row shows PV ${formatPv(p.pvDeci)} / BV ${formatBv(p.bv)}: "${cells}"`);
  }
  // Simulation flowers are not on the web at all, not even for members.
  for (const f of flowers) {
    ok(!mp.body.includes(f.name), `flower "${f.name}" must not be listed for members`);
    ok(!pub.body.includes(f.name), `flower "${f.name}" must not be on public pages`);
  }

  // 4. Member home: own statement carries the snapshot BV/PV (3 × unit), and the totals.
  const home = text((await get("/member", { cookie })).body);
  ok(home.includes(`PV ${formatPv(sold.pvDeci * 3)} BV ${formatBv(sold.bv * 3)}`), `statement row shows 3 × PV/BV (${formatPv(sold.pvDeci * 3)}/${formatBv(sold.bv * 3)})`);
  ok(home.includes("คะแนนสะสมจากการซื้อ"), "member home explains the points");

  // 5. Collection editor: points beside each product for the member, none in the friend-facing preview.
  const ed = (await get(`/member/collections/${colId}`, { cookie })).body;
  ok(ed.includes("data-testid=\"points\""), "editor shows PV/BV badges");
  // The rendered preview ends where the page's trailing <script> data (the member's own props) begins.
  const from = ed.indexOf("ตัวอย่างที่เพื่อนจะเห็น");
  const preview = ed.slice(from, ed.indexOf("<script", from));
  ok(preview.length > 0 && !leaks(preview), `editor preview (what friends see) must carry no points, found "${leaks(preview)}"`);

  // 6. The public link stays clean even when the owner is signed in.
  const pubAsMember = await get(`/c/${slug}`, { cookie });
  ok(!leaks(pubAsMember.body), "public collection stays free of points for a signed-in member too");

  console.log(`e2e points: ${checks} checks passed`);
} catch (e) {
  console.error(log.split("\n").slice(-15).join("\n"));
  throw e;
} finally {
  stop();
}
