// Step 2: GBV, paid-as rank, team gates (RR / ARC), qualified R3 and "qualified R3 above".
import { R3, type PlanParams } from "./params.ts";
import type { Attributed } from "./attribution.ts";
import { bottomUp, children } from "./tree.ts";

export interface Ranked {
  gbv: number[];
  /** Rank index, -1 = not active (PV below the BO gate). */
  rk: number[];
  teamOk: boolean[];
  isR3: boolean[];
  /** A qualified R3 exists somewhere above in the sponsor line. */
  hasUp: boolean[];
  kids: number[][];
}

export function ranks(A: Attributed, P: PlanParams): Ranked {
  const T = P.ranks;
  const n = A.ids.length; const parent = A.parent; const pcv = A.pcv;
  const kids = children(parent);
  const order = bottomUp(parent);
  const gbv = pcv.slice();
  for (const i of order) if (parent[i] >= 0) gbv[parent[i]] += gbv[i];
  const rk = new Array<number>(n).fill(-1);
  const maxr = new Array<number>(n).fill(-1);
  const teamOk = new Array<boolean>(n).fill(false);
  const isR3 = new Array<boolean>(n).fill(false);
  for (const i of order) {
    let r = -1;
    for (let j = T.thr.length - 1; j >= 0; j--) {
      if (pcv[i] < 10 * T.gatePv[j]) continue;              // PV = PCV / 10
      let cnt = pcv[i]; let nleg = 0;
      const capv = (T.legPct[j] * T.thr[j] - ((T.legPct[j] * T.thr[j]) % 100)) / 100;
      for (const c of kids[i]) {
        let v = gbv[c];
        if (T.legPct[j] > 0 && v > capv) v = capv;
        cnt += v;
        if (T.legN[j] > 0 && maxr[c] >= T.legRank[j]) nleg++;
      }
      if (cnt < T.thr[j]) continue;
      if (T.legN[j] > 0 && nleg < T.legN[j]) continue;
      r = j; break;
    }
    rk[i] = r;
    maxr[i] = Math.max(r, ...kids[i].map((c) => maxr[c]));
    let ok = false;
    if (r >= 0) {
      const rrOk = pcv[i] > 0 ? A.cust[i] * 100 >= T.rrMinPct[r] * pcv[i] : T.rrMinPct[r] === 0;
      ok = rrOk && A.arc[i] >= T.arcMin[r];
    }
    teamOk[i] = ok;
    isR3[i] = ok && r === R3;
  }
  const hasUp = new Array<boolean>(n).fill(false);
  // parents before children: reverse bottom-up order
  for (const i of [...order].reverse()) {
    const p = parent[i];
    hasUp[i] = p >= 0 && (isR3[p] || hasUp[p]);
  }
  return { gbv, rk, teamOk, isR3, hasUp, kids };
}
