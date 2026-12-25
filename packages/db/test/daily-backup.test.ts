import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate, openDb } from "../src/index.ts";
import { dailyBackupTime, integrityResult, parseRetentionDays, pruneDailyBackups, runDailyBackup } from "../scripts/daily-backup-lib.ts";

const scripts = path.join(import.meta.dirname, "..", "scripts");

function tempDir() {
  return mkdtempSync(path.join(tmpdir(), "nlight-daily-backup-"));
}

function sampleDb(file: string) {
  const db = openDb(file);
  migrate(db);
  db.exec("CREATE TABLE backup_probe (id INTEGER PRIMARY KEY, label TEXT NOT NULL, qty INTEGER NOT NULL)");
  const ins = db.prepare("INSERT INTO backup_probe (label, qty) VALUES (?, ?)");
  for (const [label, qty] of [["alpha", 3], ["beta", 7], ["gamma", 11]] as const) ins.run(label, qty);
  return db;
}

const probeRows = (file: string) => {
  const db = openDb(file);
  try {
    return db.prepare("SELECT id, label, qty FROM backup_probe ORDER BY id").all().map((r) => ({ ...r }));
  } finally {
    db.close();
  }
};

test("daily backup writes a verified copy, prunes only expired daily backups, and restores identical data", () => {
  const dir = tempDir();
  try {
    const source = path.join(dir, "nlight.db");
    const backups = path.join(dir, "backups");
    const db = sampleDb(source);
    const original = probeRows(source);

    // Source stays open (like the running POS) while the online backup is taken.
    const now = new Date("2026-12-25T18:00:00Z"); // 2026-12-26 01:00 ICT
    mkdirSync(backups);
    const old = "nlight-20261120-010000-daily.db"; // 36 days before now
    const edge = "nlight-20261126-010000-daily.db"; // exactly 30 days before now: kept
    const recent = "nlight-20261224-010000-daily.db";
    const manual = "nlight-20260101-010000-backup.db"; // manual backup, old: untouched
    const preMigrate = "nlight-20260101-010000-pre-migrate.db"; // untouched
    const unrelated = "notes.txt";
    for (const f of [old, edge, recent, manual, preMigrate, unrelated]) writeFileSync(path.join(backups, f), "x");

    const r = runDailyBackup(db, backups, { now });
    db.close();

    assert.equal(path.basename(r.file), "nlight-20261226-010000-daily.db");
    assert.equal(integrityResult(r.file), "ok");
    assert.deepEqual(probeRows(r.file), original);

    assert.deepEqual(r.pruned, [old]);
    const left = readdirSync(backups).sort();
    assert.deepEqual(left, [edge, recent, manual, preMigrate, unrelated, "nlight-20261226-010000-daily.db"].sort());
    assert.equal(r.kept, 3);

    // Restore the daily backup into a fresh target with the existing restore script.
    const target = path.join(dir, "restored", "nlight.db");
    mkdirSync(path.dirname(target));
    const restore = spawnSync(process.execPath, [path.join(scripts, "restore.ts"), r.file], {
      env: { ...process.env, NLIGHT_DB: target }, encoding: "utf8",
    });
    assert.equal(restore.status, 0, restore.stderr);
    assert.equal(integrityResult(target), "ok");
    assert.deepEqual(probeRows(target), original);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI npm script backs up NLIGHT_DB into NLIGHT_BACKUP_DIR and honours BACKUP_RETENTION_DAYS", () => {
  const dir = tempDir();
  try {
    const source = path.join(dir, "nlight.db");
    sampleDb(source).close();
    const backups = path.join(dir, "custom-backups");
    mkdirSync(backups);
    const run = (env: Record<string, string>) => spawnSync(process.execPath, [path.join(scripts, "daily-backup.ts")], {
      env: { ...process.env, NLIGHT_DB: source, NLIGHT_BACKUP_DIR: backups, ...env }, encoding: "utf8",
    });
    const ok = run({ BACKUP_RETENTION_DAYS: "30" });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /integrity_check = ok/);
    const files = readdirSync(backups);
    assert.equal(files.length, 1);
    assert.notEqual(dailyBackupTime(files[0]), null);
    assert.deepEqual(probeRows(path.join(backups, files[0])), probeRows(source));

    const bad = run({ BACKUP_RETENTION_DAYS: "0" });
    assert.equal(bad.status, 1);
    assert.equal(readdirSync(backups).length, 1);

    const missing = spawnSync(process.execPath, [path.join(scripts, "daily-backup.ts")], {
      env: { ...process.env, NLIGHT_DB: path.join(dir, "missing.db"), NLIGHT_BACKUP_DIR: backups }, encoding: "utf8",
    });
    assert.equal(missing.status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("failed backup leaves no partial file and does not prune old backups", () => {
  const dir = tempDir();
  try {
    const backups = path.join(dir, "backups");
    mkdirSync(backups);
    const old = "nlight-20260101-010000-daily.db";
    writeFileSync(path.join(backups, old), "keep me");
    const db = openDb(":memory:");
    // A closed connection makes VACUUM INTO fail, like a copy error.
    db.close();
    assert.throws(() => runDailyBackup(db, backups, { now: new Date("2026-12-25T18:00:00Z") }));
    assert.deepEqual(readdirSync(backups), [old]);
    assert.equal(existsSync(path.join(backups, "nlight-20261226-010000-daily.db.partial")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("retention helpers: name parsing and configurable days", () => {
  assert.equal(dailyBackupTime("nlight-20261226-010000-daily.db"), Date.parse("2026-12-25T18:00:00Z"));
  assert.equal(dailyBackupTime("nlight-20261226-010000-backup.db"), null);
  assert.equal(dailyBackupTime("nlight-20261326-010000-daily.db"), null);
  assert.equal(parseRetentionDays(undefined), 30);
  assert.equal(parseRetentionDays(""), 30);
  assert.equal(parseRetentionDays("14"), 14);
  for (const v of ["0", "-3", "abc", "1.5"]) assert.throws(() => parseRetentionDays(v));

  const dir = tempDir();
  try {
    for (const f of ["nlight-20261210-010000-daily.db", "nlight-20261220-010000-daily.db"]) writeFileSync(path.join(dir, f), "x");
    const pruned = pruneDailyBackups(dir, 7, new Date("2026-12-25T18:00:00Z"));
    assert.deepEqual(pruned, ["nlight-20261210-010000-daily.db"]);
    assert.deepEqual(readdirSync(dir), ["nlight-20261220-010000-daily.db"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
