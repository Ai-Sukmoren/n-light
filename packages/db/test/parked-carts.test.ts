import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { openDb, migrate, upsertStaffUser, parkCart, listParkedCarts, claimParkedCart, validateParkLines, checkout, receiveStock, stockLevels } from "../src/index.ts";

test("park/resume is cashier scoped; one lease, safe retries, no stock mutation, old sale key blocked", () => {
  const db = openDb(":memory:"); migrate(db);
  try {
    for (const user of ["first", "second"]) upsertStaffUser(db, { username: user, displayName: user, role: "cashier", password: "fixture-pass-only" });
    const [owner, other] = (db.prepare("SELECT id FROM users ORDER BY id").all() as {id:number}[]).map(x => x.id);
    const id = randomUUID(), a = randomUUID(), b = randomUUID();
    const canSell = (sku: string) => sku === "DEMO-1" ? { name: "Demo", size: "1 unit", priceSatang: 500, bv: 0, pvDeci: 0, memberCapPct: 0, boCapPct: 0, allowFractionalQty: false, simulationOnly: false } : undefined;
    const clean = validateParkLines([{ sku: "demo-1", qty: 1, price: 0, member: "private" }], canSell);
    assert.deepEqual(clean,[{sku:"DEMO-1",qty:1}]);
    assert.equal(validateParkLines([{sku:"DEMO-1",qty:0.5}],canSell),null);
    assert.equal(validateParkLines([{sku:"DEMO-1",qty:1},{sku:"demo-1",qty:1}],canSell),null);
    assert.equal(validateParkLines([{sku:"UNLISTED",qty:1}],canSell),null);
    receiveStock(db,"DEMO-1",3,owner,"test stock");
    assert.equal(parkCart(db,{ owner,id,lines:clean! }),"parked");
    assert.equal(parkCart(db,{ owner,id,lines:clean! }),"parked");
    assert.equal(listParkedCarts(db,owner).length,1);
    assert.equal(listParkedCarts(db,other).length,0);
    assert.deepEqual(claimParkedCart(db,{ owner:other,id,claimant:b,canSell }),{ok:false,reason:"unavailable"});
    assert.deepEqual(claimParkedCart(db,{ owner,id,claimant:a,canSell:()=>undefined }),{ok:false,reason:"catalog"});
    assert.equal(listParkedCarts(db,owner).length,1);
    assert.deepEqual(claimParkedCart(db,{ owner,id,claimant:a,canSell }),{ok:true,lines:clean});
    assert.deepEqual(claimParkedCart(db,{ owner,id,claimant:b,canSell }),{ok:false,reason:"unavailable"});
    assert.deepEqual(claimParkedCart(db,{ owner,id,claimant:a,canSell }),{ok:true,lines:clean});
    assert.equal(stockLevels(db).get("DEMO-1"),3);
    assert.equal(listParkedCarts(db,owner).length,0);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sales").get() as { n:number }).n,0);
    const input={ idempotencyKey:id, expectedTotalSatang:500, lines:clean!, cashier:{ id:owner, role:"cashier" as const }, priceOf:canSell,costs:new Map(),payment:{method:"cash" as const,cashReceivedSatang:500} };
    assert.throws(()=>checkout(db,input), e => (e as {code?:string}).code === "cart_parked");
    const resumed=checkout(db,{...input,idempotencyKey:a});
    assert.equal(checkout(db,{...input,idempotencyKey:a}).receiptNo,resumed.receiptNo);
    assert.equal(parkCart(db,{ owner,id:a,lines:clean! }),"already_sold");
    assert.equal(stockLevels(db).get("DEMO-1"),2);
  } finally { db.close(); }
});
