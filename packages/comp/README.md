# @nlight/comp — 70:30 compensation engine (P0, pure)

Spec: PetyrS710/n-light `docs/mlm/N-light-Comp-Plan-70-30-Spec.md` v2.1 + `MLM-Logic-Handbook.md` §3.10.
Reference: `docs/mlm/comp7030/golden_engine.py` / `comp7030_sim.py` variant `v21` (commit 2d9808c).
Where spec §4 sample code and the sim/golden disagree, **the golden fixtures and sim v2.1 win**.

No database, no clock, no randomness, no float in money: money is `bigint` satang, BV is an integer.
Every bonus line is floored to satang per person; the remainder stays with the company.

| file | what |
|---|---|
| `src/attribution.ts` | D2 order POS tag > My Shop > referral > sponsor, MEMBER → nearest BO upline, NONE → nobody; D17 walk-ins (`buyerId` may be null); customer check; D19 cap `floor(30% × PCV_raw)` single pass; ARC |
| `src/rank.ts` | GBV, paid-as rank, RR/ARC gates (`teamOk`), qualified R3 above |
| `src/differential.ts` | PVB + path-max team D, +F forfeit, soft breakaway 14.5% + 0.5% override |
| `src/leadership.ts` | Aurum (store FY default, D12 month = R3 + teamOk + PV ≥ 400), Steward 0.40%, Gen 0.30% (D3 QL teamOk), L cap ฿1.5M re-share |
| `src/caps.ts` | ฿2M total cap: team D → PVB → Override; L never cut; CAP_CUT negative |
| `src/compute.ts` | `computePeriod(input, params)` → per-BO stats + ledger lines |
| `src/period.ts` | LOCKS 26 → 25 cycle (close 25th, pay by 27th), store FY index, retail-carry window |
| `src/settle.ts` | payout netting: ฿500 minimum + carry, new-BO team hold, clawback carry ≤ 3 periods (never negative), recompute policy, retail-carry release |
| `src/assertions.ts` | close-time kill-switch assertions (D+O ≤ 15%, L ≤ 4%, per-person caps), D16 (ข) band status |
| `src/fixture.ts` | golden JSON ↔ engine types |

**P1 close boundary:** `computePeriod` calculates a preview and does not persist or approve a close. Call
`requirePeriodWithinCaps(result, params)` with the same plan parameters before any close writes or payouts;
an exception must abort the close, not just be logged. This checks the monetary invariants in `assertPeriod`;
any separate D16 product-share policy still needs its own integration. P0 has no production caller.
Only supply `whtSatang` when an actual payout is due; an amount outside zero through the gross payable balance
after holds and clawbacks is rejected rather than silently adjusted.

Tests: `npm test -w @nlight/comp` (golden g01–g08 must match to the satang, plus rule tests).
Fixtures: `test/golden/` (see `SOURCE.md`; never edit by hand).

## Keita answers applied (10 Dec 2026, afternoon)

- **D19 retail (spec v2.1.1):** the capped excess earns no Retail. Pro rata per (BO, customer), applied once to the
  "payable now" and the "carried" buckets: kept = `floor(retail × counted / customer BV)`, counted = min(customer BV, lim),
  lim = `floor(30% × PCV_raw)`. Fixture **g09** covers it (golden 9/9).
- **Aurum:** store FY window (cycles from 26 Dec up to the current cycle) by default.
- **Negative carry:** after 3 cycles it is flagged to the core team and keeps carrying. A write-off needs 4-eyes
  and is a positive `ADJUSTMENT` (`writeOffNegativeCarry`, pure hook; persistence in P1).
- **Recompute:** net CLAWBACK only; increases are reported in `companyRetained`, never paid.
- **New BO:** first cycle = month 1; held team income is released on the 27th of the next cycle; dashboard
  status `HELD → PENDING_RELEASE → RELEASED` via `newBoHoldStatus`.
- **dBp:** rank-table load (`validateParams`, spec §4 `assertRankTable`) rejects values that are not a multiple of 100 bp
  or are outside 3–15%. `breakawayDBp` 1450 and `overrideBp` 50 are fixed constants and are not checked.
