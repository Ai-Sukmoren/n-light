import assert from "node:assert/strict";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { readBroccoliStock } from "../src/broccoliStock.ts";

test("mirror reads current committed WAL balances, includes zero, and preserves source rows", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nlight-stock-mirror-"));
  const file = path.join(dir, "source.db");
  const writer = new DatabaseSync(file);
  try {
    writer.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE stock (sku TEXT PRIMARY KEY, qty INTEGER NOT NULL);
      CREATE TABLE stock_movements (created_at TEXT, operation TEXT);
      INSERT INTO stock VALUES ('TEST-EMPTY', 0), ('TEST-WEIGHT', 1234);
      INSERT INTO stock_movements VALUES ('2026-12-18T03:00:00.000Z', 'test');`);
    assert.ok(existsSync(file + "-wal"));
    const first = readBroccoliStock(file);
    assert.equal(first.status, "ready");
    assert.deepEqual(first.rows, [{ sku: "TEST-EMPTY", centiQty: 0 }, { sku: "TEST-WEIGHT", centiQty: 1234 }]);
    assert.equal(first.lastMovementAt, "2026-12-18T03:00:00.000Z");
    assert.ok(Date.parse(first.observedAt) > 0);

    writer.exec("BEGIN; UPDATE stock SET qty = 5678 WHERE sku = 'TEST-WEIGHT';");
    const during = readBroccoliStock(file);
    assert.equal(during.status, "ready");
    assert.equal(during.rows[1].centiQty, 1234);
    writer.exec("COMMIT;");
    const after = readBroccoliStock(file);
    assert.equal(after.status, "ready");
    assert.equal(after.rows[1].centiQty, 5678);
    assert.equal(writer.prepare("SELECT COUNT(*) AS n FROM stock_movements").get()?.n, 1);
  } finally {
    writer.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("mirror fails closed for missing, relative, wrong-schema or malformed stock", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nlight-stock-invalid-"));
  const file = path.join(dir, "source.db");
  try {
    assert.deepEqual(readBroccoliStock("  "), { status: "disabled" });
    assert.deepEqual(readBroccoliStock("relative.db"), { status: "unavailable" });
    assert.deepEqual(readBroccoliStock(file), { status: "unavailable" });
    assert.equal(existsSync(file), false);
    const writer = new DatabaseSync(file);
    try {
      writer.exec("CREATE TABLE stock (sku TEXT, qty); CREATE TABLE stock_movements (created_at TEXT);");
      assert.deepEqual(readBroccoliStock(file), { status: "unavailable" });
      writer.exec("ALTER TABLE stock_movements ADD COLUMN operation TEXT; INSERT INTO stock VALUES ('TEST', -1);");
      assert.deepEqual(readBroccoliStock(file), { status: "unavailable" });
    } finally {
      writer.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
