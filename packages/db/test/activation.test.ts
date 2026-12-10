import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb, migrate, upsertStaffUser, createMember, issueMemberActivation, setMemberPassword, setMemberStatus } from "../src/index.ts";
import { memberLogin, redeemMemberActivation } from "../src/public.ts";
const password = "a new strong passphrase";
function setup() {
  const db = openDb(":memory:");
  migrate(db);
  upsertStaffUser(db, { username:"manager", displayName:"Manager", role:"manager", password });
  upsertStaffUser(db, { username:"cashier", displayName:"Cashier", role:"cashier", password });
  const m = createMember(db, { displayName:"Test member", createdByUserId:1 });
  return {db,m};
}
test("only manager issues; hash at rest; no login before activation; code single use; password works", () => {
  const {db,m} = setup();
  assert.equal(issueMemberActivation(db,2,m.code),null);
  assert.equal(memberLogin(db,m.code,password).ok,false);
  const token = issueMemberActivation(db,1,m.code)!;
  assert.equal(token.length,43);
  assert.notEqual(db.prepare("SELECT token_hash FROM member_activations").get()?.token_hash,token);
  assert.equal(redeemMemberActivation(db,token,"012345678901"),false);
  assert.equal(redeemMemberActivation(db,token,password),true);
  assert.equal(redeemMemberActivation(db,token,"another passphrase"),false);
  assert.equal(memberLogin(db,m.code,password).ok,true);
  assert.equal(issueMemberActivation(db,1,m.code),null);
});
test("rotation, expiration and inactive accounts cannot activate", () => {
  const {db,m} = setup();
  const t = issueMemberActivation(db,1,m.code,0)!;
  const next = issueMemberActivation(db,1,m.code,0)!;
  assert.equal(redeemMemberActivation(db,t,password,1),false);
  assert.equal(redeemMemberActivation(db,next,password,30*60_000),false);
  const third = issueMemberActivation(db,1,m.code,0)!;
  setMemberStatus(db,m.code,"inactive");
  assert.equal(redeemMemberActivation(db,third,password,1),false);
  setMemberStatus(db,m.code,"active");
  assert.equal(redeemMemberActivation(db,third,password,1),false);
});
test("existing staff password invalidates the activation code", () => {
  const {db,m} = setup();
  const token = issueMemberActivation(db,1,m.code)!;
  setMemberPassword(db,m.code,password);
  assert.equal(redeemMemberActivation(db,token,"different passphrase"),false);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM member_activations").get()?.n,0);
});
