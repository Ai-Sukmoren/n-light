import { randomBytes, randomInt } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPinDevice, migrate, openDb, pairPinDevice, revokePairedDevices, setStaffPin, staffFromSession,
  staffLogin, staffPinLogin, StaffPinError, upsertStaffUser } from "../src/index.ts";

const makePassword = () => randomBytes(12).toString("hex");
const fixture = () => {
  const db = openDb(":memory:");
  migrate(db);
  const password = makePassword(), managerPassword = makePassword(), otherPassword = makePassword();
  upsertStaffUser(db, { username: "manager", displayName: "Manager", role: "manager", password: managerPassword });
  upsertStaffUser(db, { username: "cashier", displayName: "Cashier", role: "cashier", password });
  upsertStaffUser(db, { username: "other", displayName: "Other", role: "cashier", password: otherPassword });
  const key = randomBytes(32).toString("hex");
  const seed = randomInt(9998);
  return { db, key, password, managerPassword, otherPassword, pin: String(seed).padStart(4,"0"),
    different: String(seed + 1).padStart(4,"0"), wrong: String(seed + 2).padStart(4,"0") };
};

test("pairing requires manager password; PIN only on paired tills, named cashier and unique keyed verifier", () => {
  const {db,key,password,managerPassword,otherPassword,pin} = fixture();
  assert.throws(() => pairPinDevice(db, 2, password), StaffPinError);
  assert.throws(() => pairPinDevice(db, 1, makePassword()), StaffPinError);
  const device = pairPinDevice(db, 1, managerPassword);
  assert.equal(isPinDevice(db, device), true);
  assert.throws(() => setStaffPin(db,2,password,undefined,pin,key), StaffPinError);
  assert.throws(() => setStaffPin(db,1,managerPassword,device,pin,key), StaffPinError);
  setStaffPin(db,2,password,device,pin,key);
  assert.throws(() => setStaffPin(db,3,otherPassword,device,pin,key), StaffPinError);
  assert.equal(staffPinLogin(db, undefined, "cashier", pin, key).ok, false);
  assert.equal(staffPinLogin(db, device, "manager", pin, key).ok, false);
  assert.equal(staffPinLogin(db, device, "other", pin, key).ok, false);
  const auth = staffPinLogin(db, device, "cashier", pin, key);
  assert(auth.ok);
  assert.equal(staffFromSession(db, auth.token)?.role, "cashier");
  assert.equal(staffFromSession(db, auth.token, false), null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pos_pin_devices WHERE token_hash = ?").get(device)?.n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pos_staff_pins WHERE pin_digest = ?").get(pin)?.n, 0);
  assert.equal(revokePairedDevices(db, 1, managerPassword), 1);
  assert.equal(staffFromSession(db, auth.token), null);
  assert.equal(staffPinLogin(db, device, "cashier", pin, key).ok, false);
  assert.equal(staffLogin(db,"cashier",password).ok,true);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  db.close();
});

test("rate limits target even if alternating valid sign-ins; PIN and password changes revoke applicable sessions", () => {
  const {db,key,password,managerPassword,otherPassword,pin,different,wrong} = fixture();
  const device = pairPinDevice(db,1,managerPassword);
  const spare = pairPinDevice(db,1,managerPassword);
  setStaffPin(db,2,password,device,pin,key);
  setStaffPin(db,3,otherPassword,device,different,key);
  for (let i = 0; i < 5; i++) {
    assert.equal(staffPinLogin(db,device,"cashier",wrong,key).ok,false);
    assert.equal(staffPinLogin(db,device,"other",different,key).ok,true);
  }
  assert.deepEqual(staffPinLogin(db,device,"cashier",pin,key), {ok:false,reason:"locked"});
  assert.equal(staffLogin(db,"cashier",password).ok,true);
  const auth = staffPinLogin(db,spare,"cashier",pin,key);
  assert(auth.ok);
  setStaffPin(db,2,password,undefined,null,key);
  assert.equal(staffFromSession(db,auth.token),null);
  setStaffPin(db,2,password,spare,pin,key);
  const auth2 = staffPinLogin(db,spare,"cashier",pin,key);
  assert(auth2.ok);
  upsertStaffUser(db,{username:"cashier",displayName:"Cashier",role:"cashier",password:makePassword()});
  assert.equal(staffFromSession(db,auth2.token),null);
  assert.equal(staffPinLogin(db,spare,"cashier",pin,key).ok,false);
  db.prepare("UPDATE pos_pin_devices SET expires_at = ?").run(new Date(0).toISOString());
  assert.equal(isPinDevice(db,spare),false);
  db.close();
});