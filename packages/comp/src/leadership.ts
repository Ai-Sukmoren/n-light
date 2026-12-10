// Step 4: Aurum qualification + Leadership GO-12 volB (Steward base, Gen 1..12), L cap 1.5M re-share.
// [D3] QL needs teamOk. [D12] Aurum month = R3 + teamOk + PCV >= 4,000; pool base = attributed PCV only.
// Aurum window = store FY (26 Dec -> 25 Dec, LOCKS §31) by default; 'rolling12' is comparison only.
import { mulBp } from "./money.ts";
import { R1, R3, type AurumWindow, type PlanParams } from "./params.ts";
import type { Attributed } from "./attribution.ts";
import type { Ranked } from "./rank.ts";
import type { PeriodInput } from "./types.ts";
import { bottomUp } from "./tree.ts";

export interface LeadResult {
  aur: boolean[]; w4: number[]; ql: number[];
  Ls: bigint[]; Lg: bigint[];
  poolBase: number; fyBits: number; aurumWindow: AurumWindow;
}

/** Cycles that count toward Aurum / QL history in the current cycle. */
export function aurumWindowCycles(win: AurumWindow, fyCycleIndex: number): number {
  if (!Number.isInteger(fyCycleIndex) || fyCycleIndex < 0 || fyCycleIndex > 11) throw new RangeError("fyCycleIndex must be 0..11");
  return win === "rolling12" ? 12 : fyCycleIndex + 1;
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

export function aurumL(fx: PeriodInput, A: Attributed, R: Ranked, P: PlanParams): LeadResult {
  const n = A.ids.length; const parent = A.parent; const pcv = A.pcv;
  const { gbv, rk, teamOk } = R;
  const win = fx.aurumWindow ?? P.aurumWindow;
  const fyBits = aurumWindowCycles(win, fx.fyCycleIndex ?? 11);
  const hist = fx.history ?? {};
  const aurBits: number[][] = []; const qlBits: number[][] = [];
  A.ids.forEach((k, i) => {
    const h = hist[k] ?? {};
    const curA = rk[i] === R3 && pcv[i] >= P.aurumMinPcv && teamOk[i] ? 1 : 0;    // [D12]
    const curQ = rk[i] >= R1 && teamOk[i] ? 1 : 0;                                // [D3]
    aurBits.push([curA, ...(h.aurumPrev ?? [])].slice(0, fyBits));
    qlBits.push([curQ, ...(h.qlPrev ?? [])].slice(0, fyBits));
  });
  const isQl = (i: number) => rk[i] >= R1 && teamOk[i];
  const ql = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) if (parent[i] >= 0 && isQl(i)) ql[parent[i]]++;

  const aur = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    let run = 0, best = 0;
    for (const b of aurBits[i]) { run = b ? run + 1 : 0; best = Math.max(best, run); }
    aur[i] = aurBits[i][0] === 1 && sum(aurBits[i]) >= 6 && best >= 3 && teamOk[i];
  }
  const order = bottomUp(parent);
  const pgv = pcv.slice();
  for (const i of order) { const p = parent[i]; if (p >= 0 && !aur[i]) pgv[p] += pgv[i]; }
  const sub = new Array<number>(n).fill(0); const qlegs = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const s = parent[i];
    if (s >= 0 && aur[s]) {
      if (aur[i]) sub[s] += gbv[i];
      if (sum(qlBits[i]) >= 6 && isQl(i)) qlegs[s]++;
    }
  }
  const w4 = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) if (aur[i]) w4[i] = 4 + (gbv[i] - sub[i] >= P.pathABv ? 1 : 0) + (qlegs[i] >= 2 ? 1 : 0);
  // nearest Aurum above, computed top-down
  const na = new Array<number>(n).fill(-1);
  for (const i of [...order].reverse()) { const p = parent[i]; na[i] = p < 0 ? -1 : (aur[p] ? p : na[p]); }

  const poolBase = sum(pcv);                                   // [D12] attributed PCV only
  const Ls = new Array<bigint>(n).fill(0n); const Lg = new Array<bigint>(n).fill(0n);
  const Aus = [...Array(n).keys()].filter((i) => aur[i]);
  if (Aus.length) {
    // points = weight x min(QL, 6) x PV/100, kept as an x100-scaled integer
    const pts = new Map<number, bigint>(Aus.map((a) => [a, (BigInt(w4[a]) * BigInt(Math.min(ql[a], 6)) * BigInt(pcv[a]) * 100n) / 4000n]));
    let sp = 0n; for (const v of pts.values()) sp += v;
    const basePool = mulBp(poolBase, P.stewardBp);
    const base = new Map<number, bigint>(Aus.map((a) => [a, sp > 0n ? (basePool * pts.get(a)!) / sp : 0n]));
    const unl = new Map<string, boolean>();
    for (const a of Aus) {
      for (let k = 1; k <= 12; k++) {
        const xk = BigInt(P.genBaseBv) * (1n << BigInt(k)); const half = xk / 2n;
        let sm = 0n, nq = 0;
        for (const c of R.kids[a]) if (isQl(c)) { nq++; const g = BigInt(gbv[c]); sm += g < half ? g : half; }   // [D3]
        unl.set(`${a}:${k}`, nq >= 2 && sm >= xk);
      }
    }
    const gen = new Map<number, bigint>(Aus.map((a) => [a, 0n]));
    for (const j of Aus) {
      let a = na[j], k = 1;
      while (a >= 0 && k <= 12) {
        if (unl.get(`${a}:${k}`)) gen.set(a, gen.get(a)! + mulBp(pgv[j], P.genBp));
        a = na[a]; k++;
      }
    }
    const tot = new Map<number, bigint>(Aus.map((a) => [a, base.get(a)! + gen.get(a)!]));
    // L cap, excess re-shared to uncapped Aurums by points; what cannot be placed returns to the company
    const cap = P.lCapSatang;
    let ex = 0n;
    for (const a of Aus) { const t = tot.get(a)!; if (t > cap) { ex += t - cap; tot.set(a, cap); } }
    while (ex > 0n) {
      const U = Aus.filter((a) => tot.get(a)! < cap && pts.get(a)! > 0n);
      if (!U.length) break;
      let pu = 0n; for (const a of U) pu += pts.get(a)!;
      let ex2 = 0n;
      for (const a of U) {
        let add = (ex * pts.get(a)!) / pu;
        const room = cap - tot.get(a)!;
        if (add > room) { ex2 += add - room; add = room; }
        tot.set(a, tot.get(a)! + add);
      }
      if (ex2 === ex) break;
      ex = ex2;
    }
    for (const a of Aus) {
      const b = base.get(a)!, g = gen.get(a)!, t = tot.get(a)!;
      Ls[a] = b; Lg[a] = g;
      if (b + g > 0n && t !== b + g) { Ls[a] = (t * b) / (b + g); Lg[a] = t - Ls[a]; }
    }
  }
  return { aur, w4, ql, Ls, Lg, poolBase, fyBits, aurumWindow: win };
}
