import { DEFAULT_RANKS, RANKS, type RankCode } from "./params.ts";

/** Labels only. Keep existing engine codes stable for fixtures and settlement records. */
const names = {
  BO: "Nigredo 0",
  N1: "Nigredo 1", N2: "Nigredo 2", N3: "Nigredo 3",
  A1: "Albedo 1", A2: "Albedo 2", A3: "Albedo 3",
  C1: "Citrinitas 1", C2: "Citrinitas 2", C3: "Citrinitas 3",
  R1: "Rubedo 1", R2: "Rubedo 2", R3: "Rubedo 3",
} as const satisfies Record<RankCode, string>;

export const memberRankReference = RANKS.map((code, index) => {
  const t = DEFAULT_RANKS;
  return {
    label: names[code], ppv: t.gatePv[index], gbv: t.thr[index],
    rr: t.rrMinPct[index], arc: t.arcMin[index], legCap: t.legPct[index],
    qualifyingLegs: t.legN[index],
    minimumLegRank: t.legN[index] ? names[RANKS[t.legRank[index]]] : null,
    differentialPct: t.dBp[index] / 100,
  };
});
