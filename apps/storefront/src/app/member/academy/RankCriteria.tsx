"use client";

import { useState } from "react";
import type { GateKey, RankCardCopy, RankView } from "@/lib/academy";

const GATES: GateKey[] = ["ppv", "gbv", "rr", "arc", "legCap", "legs", "d"];

/**
 * Reference criteria for a chosen target rank, next to the rank below it. It never reads member data and
 * never states the member's own rank: the state line says plainly that no period has been closed.
 */
export function RankCriteria({ views, copy }: { views: RankView[]; copy: RankCardCopy }) {
  const [target, setTarget] = useState(Math.min(1, views.length - 1));
  const to = views[target];
  const from = target > 0 ? views[target - 1] : null;
  return (
    <section id="ranks" aria-labelledby="rank-criteria-title" className="scroll-mt-24 rounded-2xl border border-forest/10 bg-white/80 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="rank-criteria-title" className="text-xl font-bold text-forest">{copy.heading}</h2>
          <p className="mt-1 text-sm text-ink/70">{copy.intro}</p>
        </div>
        <p className="rounded-full border border-champagne bg-champagne-100 px-3 py-1 text-sm font-medium text-ink" data-testid="rank-state">{copy.state}</p>
      </div>
      <p className="mt-3 text-xs text-ink/65">{copy.stateNote}</p>

      <label className="mt-4 block text-sm font-medium text-forest">
        {copy.pick}
        <select
          value={target}
          onChange={(e) => setTarget(Number(e.target.value))}
          className="mt-1 block min-h-11 w-full rounded-xl border border-forest/30 bg-white px-3 text-ink sm:w-80"
          data-testid="rank-target"
        >
          {views.map((v, i) => <option key={v.label} value={i}>{v.label}</option>)}
        </select>
      </label>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[320px] text-sm" data-testid="rank-criteria">
          <caption className="sr-only">{`${copy.heading}: ${from ? from.label + " → " : ""}${to.label}`}</caption>
          <thead>
            <tr className="text-left text-ink/65">
              <th scope="col" className="p-2 font-normal">{copy.gate}</th>
              <th scope="col" className="p-2 text-right font-normal">{copy.from}<br /><span className="text-ink">{from?.label ?? copy.entry}</span></th>
              <th scope="col" className="p-2 text-right font-normal">{copy.to}<br /><span className="font-bold text-forest">{to.label}</span></th>
            </tr>
          </thead>
          <tbody>
            {GATES.map((g) => {
              const changed = !!from && from.gates[g] !== to.gates[g];
              return (
                <tr key={g} className="border-t border-ivory-300">
                  <th scope="row" className="p-2 text-left font-normal">{copy.gates[g]}</th>
                  <td className="p-2 text-right text-ink/65">{from?.gates[g] ?? copy.none}</td>
                  <td className={`p-2 text-right ${changed ? "font-bold text-forest" : ""}`}>
                    {to.gates[g]}
                    {changed && <span className="sr-only"> ({copy.changed})</span>}
                    {changed && <span aria-hidden className="ml-1 text-tagline">▲</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink/65"><span aria-hidden className="text-tagline">▲</span> {copy.changed} · {copy.dNote}</p>

      <div className="mt-4 rounded-xl border border-dashed border-champagne p-3 text-sm" data-testid="aurum-provisional">
        <p className="font-bold text-forest">{copy.aurumTitle}</p>
        <p className="mt-1 text-ink/75">{copy.aurumNote}</p>
      </div>
    </section>
  );
}
