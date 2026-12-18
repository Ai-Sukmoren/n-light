import assert from "node:assert/strict";
import {test} from "node:test";
import {decodeCartDraft} from "./cart-recovery.ts";
const now=Date.now(), key="4e091f96-83eb-445d-a0c5-7ed4f846ab68";
const base={key,lines:[{sku:"QA-123",qty:2}],submitted:false,savedAt:now};
test("valid stash preserves the attempt and ignores unapproved fields",()=>{
 const draft=decodeCartDraft(JSON.stringify({...base,cash:100,member:"M123",lines:[{...base.lines[0],note:"private"}]}),now);
 assert.deepEqual(draft,base);
});
test("rejects broken, expired, future, invalid, duplicate and unreasonably large storage",()=>{
 assert.equal(decodeCartDraft("[",now),null);
 for(const x of [{...base,savedAt:now-13*3600000},{...base,savedAt:now+1},{...base,key:"bad"},{...base,lines:[{sku:"AB",qty:0.0123}]},{...base,lines:[{sku:"AB",qty:1},{sku:"ab",qty:2}]},{...base,lines:[{sku:"AB?",qty:1}]},{...base,lines:[{sku:"AB",qty:1000}]},{...base,lines:[]}]) assert.equal(decodeCartDraft(JSON.stringify(x),now),null);
 assert.equal(decodeCartDraft("x".repeat(6145),now),null);
});
test("preserves a pending lookup after the product or working day changed",()=>{
 const pending={...base,lines:[],submitted:true,savedAt:now-48*3600000};
 assert.deepEqual(decodeCartDraft(JSON.stringify(pending),now),pending);
 assert.equal(decodeCartDraft(JSON.stringify({...pending,savedAt:now-8*86400000}),now),null);
});
