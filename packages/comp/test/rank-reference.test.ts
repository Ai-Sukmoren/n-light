import {test} from "node:test";
import assert from "node:assert/strict";
import {memberRankReference} from "../src/rank-reference.ts";

test("v2.1.3 staff reference keeps rank names and minimum retail ratio aligned", () => {
  assert.deepEqual(memberRankReference.map(x => x.label), [
    "Nigredo 0", "Nigredo 1", "Nigredo 2", "Nigredo 3", "Albedo 1", "Albedo 2", "Albedo 3",
    "Citrinitas 1", "Citrinitas 2", "Citrinitas 3", "Rubedo 1", "Rubedo 2", "Rubedo 3"
  ]);
  assert.ok(memberRankReference.slice(3).every(x => x.rr === 50));
  assert.deepEqual(memberRankReference.map(x => x.differentialPct), [3,4,5,6,7,8,9,10,11,12,13,14,15]);
  assert.deepEqual(memberRankReference.slice(-4).map(x => [x.qualifyingLegs,x.minimumLegRank]),
    [[2,"Albedo 1"],[2,"Albedo 3"],[2,"Citrinitas 1"],[3,"Citrinitas 1"]]);
});
