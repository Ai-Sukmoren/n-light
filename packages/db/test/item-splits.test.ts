import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { openDb, migrate, upsertStaffUser, createItemSplit, ownSplitChildren, allocateWholeLines, checkout, parkCart, receiveStock, stockLevels } from "../src/index.ts";

test("item split is durable, covers each line once and checks out only explicit child attempts", () => {
  const db=openDb(":memory:");migrate(db);
  try {
    for(const username of ["item-split-a","item-split-b"]) upsertStaffUser(db,{username,displayName:username,role:"cashier",password:"synthetic-only-phrase"});
    const [owner,other]=(db.prepare("SELECT id FROM users ORDER BY id").all() as {id:number}[]).map(x=>x.id);
    const lines=[{sku:"DEMO-A",qty:1},{sku:"DEMO-B",qty:2},{sku:"DEMO-C",qty:1}];
    const catalog=(sku:string)=> sku.startsWith("DEMO-") ? {name:sku,size:"1 unit",priceSatang:sku==="DEMO-A"?155:235,bv:0,pvDeci:0,memberCapPct:0,boCapPct:0,simulationOnly:sku==="DEMO-SIM",allowFractionalQty:false} : undefined;
    assert.throws(()=>allocateWholeLines(lines,[1,1,1],catalog));
    assert.throws(()=>allocateWholeLines(lines,[0,2,2],catalog));
    assert.throws(()=>allocateWholeLines(lines,[0,1],catalog));
    assert.throws(()=>allocateWholeLines([lines[0],lines[0]],[0,1],catalog));
    assert.throws(()=>allocateWholeLines([lines[0],{sku:"DEMO-SIM",qty:1}],[0,1],catalog));
    for(const l of lines) receiveStock(db,l.sku,3,owner,"item split test");
    const id=randomUUID();
    const args={staffId:owner,id,lines,groups:[0,1,0],priceOf:catalog};
    assert.equal(createItemSplit(db,args),id);
    assert.equal(createItemSplit(db,args),id);
    assert.deepEqual(ownSplitChildren(db,other,id),[]);
    const [a,b]=ownSplitChildren(db,owner,id);
    assert.deepEqual(a.lines,[lines[0],lines[2]]);
    assert.deepEqual(b.lines,[lines[1]]);
    assert.equal(a.total+b.total,860);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sales").get() as {n:number}).n,0);
    assert.equal(stockLevels(db).get("DEMO-A"),3);
    assert.equal(parkCart(db,{owner,id,lines}),"invalid");
    const sale={idempotencyKey:id,lines,priceOf:catalog,cashier:{id:owner,role:"cashier" as const},payment:{method:"transfer" as const}};
    assert.throws(()=>checkout(db,sale), e => (e as {code?:string}).code==="split_parent");
    assert.throws(()=>checkout(db,{...sale,idempotencyKey:a.key,lines:a.lines}), e => (e as {code?:string}).code==="split_child");
    const childA={...sale,idempotencyKey:a.key,itemSplitChild:{planId:id},expectedTotalSatang:a.total,lines:a.lines};
    assert.throws(()=>checkout(db,{...childA,cashier:{id:other,role:"cashier"}}), e => (e as {code?:string}).code==="split_child");
    assert.throws(()=>checkout(db,{...childA,priceOf:(sku)=>({...catalog(sku)!,priceSatang:catalog(sku)!.priceSatang+1})}), e => (e as {code?:string}).code==="price_changed");
    assert.throws(()=>checkout(db,{...childA,lines:b.lines}), e => (e as {code?:string}).code==="split_child");
    const one=checkout(db,childA);
    assert.equal(checkout(db,childA).receiptNo,one.receiptNo);
    assert.equal(stockLevels(db).get("DEMO-B"),3);
    const two=checkout(db,{...childA,idempotencyKey:b.key,expectedTotalSatang:b.total,lines:b.lines});
    assert.notEqual(one.receiptNo,two.receiptNo);
    const state=ownSplitChildren(db,owner,id);
    assert.deepEqual(state.map(c=>c.receipt),[one.receiptNo,two.receiptNo]);
    assert.deepEqual(lines.map(l=>stockLevels(db).get(l.sku)),[2,1,2]);
  } finally { db.close(); }
});
