// Step 5: per-person total cap D + Override + L <= ฿2M. Cut order: team D -> PVB -> Override.
// L is never cut. CAP_CUT rows carry the negative amount actually cut.
import { minBig } from "./money.ts";

export interface CapCut { src: "DIFF" | "PVB" | "OVERRIDE"; satang: bigint }

export function totalCap(pvb: bigint[], td: bigint[], ov: bigint[], L: bigint[], capSatang: bigint) {
  const P = pvb.slice(), D = td.slice(), O = ov.slice();
  const cuts: CapCut[][] = P.map(() => []);
  for (let i = 0; i < P.length; i++) {
    let over = D[i] + P[i] + O[i] + L[i] - capSatang;
    for (const [src, arr] of [["DIFF", D], ["PVB", P], ["OVERRIDE", O]] as const) {
      if (over <= 0n) break;
      const c = minBig(arr[i], over);
      if (c > 0n) { arr[i] -= c; over -= c; cuts[i].push({ src, satang: -c }); }
    }
  }
  return { pvb: P, td: D, ov: O, cuts };
}
