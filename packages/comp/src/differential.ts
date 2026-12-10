// Step 3: PVB + team Differential (bucket path-max, O(n x 16)) with +F forfeit, soft breakaway
// at 14.5% and the 0.5% one-generation override. Mirrors golden_engine.differential exactly.
import { mulBp } from "./money.ts";
import type { PlanParams } from "./params.ts";
import type { Attributed } from "./attribution.ts";
import type { Ranked } from "./rank.ts";
import { bottomUp } from "./tree.ts";

export interface DiffResult { pvb: bigint[]; td: bigint[]; ov: bigint[]; forfeit: bigint[] }

export function differential(A: Attributed, R: Ranked, P: PlanParams): DiffResult {
  const n = A.ids.length; const parent = A.parent; const pcv = A.pcv;
  const NB = 16;
  const St: number[][] = Array.from({ length: n }, () => new Array<number>(NB).fill(0));
  const G1 = new Array<number>(n).fill(0); const G2 = new Array<number>(n).fill(0);
  const pvb = new Array<bigint>(n).fill(0n); const td = new Array<bigint>(n).fill(0n);
  const ov = new Array<bigint>(n).fill(0n); const ff = new Array<bigint>(n).fill(0n);
  const baBp = BigInt(P.breakawayDBp);
  for (const i of bottomUp(parent)) {
    const r = R.rk[i];
    if (r < 0) {
      St[i][0] += pcv[i];
    } else {
      const p = P.ranks.dBp[r] / 100 | 0;                      // percent 3..15 (bucket index)
      const soft = R.teamOk[i] && R.isR3[i];
      if (soft) { ov[i] = mulBp(G1[i], P.overrideBp); G1[i] = G2[i]; G2[i] = 0; }
      if (soft && R.hasUp[i]) {
        // breakaway R3: path-max to 14.5%, own volume and collected D go to the override base
        pvb[i] = mulBp(pcv[i], baBp); G1[i] += pcv[i];
        for (let m = 0; m < 15; m++) {
          const v = St[i][m];
          if (v) { td[i] += mulBp(v, baBp - BigInt(100 * m)); G1[i] += v; St[i][m] = 0; }
        }
      } else {
        pvb[i] = mulBp(pcv[i], 100 * p); St[i][p] += pcv[i];
        for (let m = 0; m < p; m++) {
          const v = St[i][m];
          if (v) {
            const amt = mulBp(v, 100 * (p - m));
            if (R.teamOk[i]) td[i] += amt; else ff[i] += amt;   // +F: failed RR/ARC -> company
            St[i][m] = 0; St[i][p] += v;
          }
        }
      }
    }
    const pp = parent[i];
    if (pp >= 0) {
      for (let q = 0; q < NB; q++) St[pp][q] += St[i][q];
      G1[pp] += G1[i]; G2[pp] += G2[i];
    }
  }
  return { pvb, td, ov, forfeit: ff };
}
