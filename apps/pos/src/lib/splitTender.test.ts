import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveSplitTender, EMPTY_SPLIT_TENDER } from "./splitTender.ts";

test("transfer must be a strict partial amount and acknowledged; cash covers remaining amount", () => {
  assert.equal(deriveSplitTender(333, EMPTY_SPLIT_TENDER).payment, null);
  const draft = { transfer: "2.32", cashReceived: "1.05", transferConfirmed: true };
  for (const transfer of ["0", "3.33", "9", "2.321", "1e1"]) assert.equal(deriveSplitTender(333, { ...draft, transfer }).payment, null);
  assert.equal(deriveSplitTender(333, { ...draft, cashReceived: "1.00" }).payment, null);
  assert.equal(deriveSplitTender(333, { ...draft, transferConfirmed: false }).payment, null);
  assert.deepEqual(deriveSplitTender(333, draft), { cashAmountSatang: 101, changeSatang: 4,
    payment: { method: "split", cashAmountSatang: 101, transferAmountSatang: 232, cashReceivedSatang: 105, transferConfirmed: true } });
});