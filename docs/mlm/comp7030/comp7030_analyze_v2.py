#!/usr/bin/env python3
"""Tables for the 70:30 spec v2 report. usage: comp7030_analyze_v2.py comp7030_grid_v2.json [comp7030_grid.json(v1)]"""
import json, sys, numpy as np
from comp7030_analyze_lib import *  # noqa
load(sys.argv[1] if len(sys.argv) > 1 else "comp7030_grid_v2.json")
V2 = list(R); BIG2 = list(BIG)
X = [("roll3min", lambda r: 100 * r["ps_roll3_min"], "{:.1f}"), ("roll3max", lambda r: 100 * r["ps_roll3_max"], "{:.1f}"),
     ("PSx", lambda r: 100 * r["ps_exroot"], "{:.1f}"), ("r3xmin", lambda r: 100 * r["ps_roll3_exroot_min"], "{:.1f}"), ("r3xmax", lambda r: 100 * r["ps_roll3_exroot_max"], "{:.1f}"),
     ("capBV%", lambda r: r["capped_bv_pct"], "{:.2f}"), ("capBO%", lambda r: r["capped_bo_pct_active"], "{:.1f}")]
C2 = [c for c in COLS if c[0] in ("PS", "PSmin", "PSmax", "PVB", "teamD", "O", "L", "pool", "poolMax", "ret%GMV", "fail%", "act%", "R3", "Aur", "founder", "top1%", "med", "actMed", "actP90", ">5k", "Lcap", "2Mcap")] + X
SH = ["balanced", "lopsided_0.9", "deep", "wide"]
def mm(rs, f): xs = [f(r) for r in rs]; return min(xs), max(xs)
print("## A2 v2: by size x shape (mean over churn 3/5/8 and seeds)")
for n in (1000, 10000, 20000, 100000):
    for sh in SH: row(f"n={n} {sh}", sel(tag="A2", n=n, shape=sh), C2)
    row(f"n={n} ALL", sel(tag="A2", n=n), C2)
print("\n## A2 v2: band check - min/max over EVERY run (all churn, seeds)")
for n in (1000, 10000, 20000, 100000):
    rs = sel(tag="A2", n=n)
    a = mm(rs, lambda r: 100 * r["product_share"]); b = mm(rs, lambda r: 100 * r["ps_roll3_min"]); c = mm(rs, lambda r: 100 * r["ps_roll3_max"])
    act = m(rs, lambda r: (1 - r["rank_dist"]["none"] / (r["months"] * r["nBO"])) * r["nBO"])
    pl = mm(rs, lambda r: r["pct_bv"]["pool_month_max"]);    fs = mm(rs, lambda r: 100 * r["founder_share"])
    bx = mm(rs, lambda r: 100 * r["ps_roll3_exroot_min"]); cx = mm(rs, lambda r: 100 * r["ps_roll3_exroot_max"])
    inb = sum(1 for r in rs if r["ps_roll3_min"] >= .65 and r["ps_roll3_max"] <= .85); inbx = sum(1 for r in rs if r["ps_roll3_exroot_min"] >= .65 and r["ps_roll3_exroot_max"] <= .85)
    print(f"n={n:7d} runs={len(rs)} all-months-in-band={inb} (ex-founder {inbx}) roll3-exfounder {bx[0]:.1f}-{cx[1]:.1f}")
    print(f"n={n:7d} activeBOs~{act:7.0f} PS12m {a[0]:.1f}-{a[1]:.1f} roll3 {b[0]:.1f}-{c[1]:.1f} poolMonthMax<= {pl[1]:.2f} founder {fs[0]:.1f}-{fs[1]:.1f}")
print("\n## A2 v2: churn effect")
for n in (10000, 100000):
    for sh in ("balanced", "deep"):
        for ch in (0.03, 0.05, 0.08): row(f"n={n} {sh} churn={ch}", sel(tag="A2", n=n, shape=sh, churn=ch), C2)
print("\n## A2 v2: fail% by rank (total / RR / ARC) and PS by rank, 100k churn 5%")
for sh in SH:
    rs = sel(tag="A2", n=100000, shape=sh, churn=0.05)
    for lab, k in (("fail", "fail_gate_pct_by_rank"), ("RRfail", "fail_rr_pct_by_rank"), ("ARCfail", "fail_arc_pct_by_rank")):
        print(sh, lab.ljust(8), [round(x) for x in np.nanmean([r[k] for r in rs], axis=0)])
    print(sh, "PS%".ljust(8), [round(100 * x) for x in np.nanmean([r["ps_by_rank"] for r in rs], axis=0)])
    print(sh, "inc".ljust(8), [round(x) for x in np.nanmean([r["income_by_rank_mean"] for r in rs], axis=0)])
print("\n## seg (sell-nothing, light, regular, pro) mean income, 100k v2 churn 5%")
for sh in SH:
    rs = sel(tag="A2", n=100000, shape=sh, churn=0.05)
    print(sh, [round(x) for x in np.mean([r["seg_inc_mean"] for r in rs], axis=0)])
print("\n## B2 alternatives (churn 5%, 2 seeds; v2 row = A2 churn 5% seeds 100/101)")
for n in (10000, 100000):
    for v in ["v2", "v2_arc888", "v2_arc10", "v2_arcv1", "v2_rr40", "v2_cap25", "v2_cap40", "v2_cap50", "v2_nocap", "spec+F"]:
        rs = [r for r in sel(tag="A2", n=n, churn=0.05) if r["seed"] in (100, 101)] if v == "v2" else sel(tag="B2", n=n, variant=v)
        row(f"n={n} {v} ALLSHAPES", rs, C2)
        a = mm(rs, lambda r: 100 * r["product_share"]); print(" " * 36, f"PS range {a[0]:.1f}-{a[1]:.1f}")
print("\n## D2 gaming with controls (v2, cap 30%; detect = share of fake accounts caught by verification/audit)")
print("   modes: 1 everyone splits customer spend into fake accounts; 2 sell-nothing only; 3 everyone 1 family account; 4 sell-nothing 1 account")
G = [c for c in C2 if c[0] in ("PS", "pool", "teamD", "fail%", "R3", "founder", "actMed", "capBO%")] + \
    [("segInc0", lambda r: r["seg_inc_mean"][0], "{:.0f}"), ("segInc1", lambda r: r["seg_inc_mean"][1], "{:.0f}")]
for n in (10000, 100000):
    for sh in ("balanced", "lopsided_0.9", "deep"):
        row(f"n={n} {sh} honest", sel(tag="A2", n=n, shape=sh, churn=0.05, seed=100), G)
        for fm in (1, 2, 3, 4):
            for det in (0.0, 0.7, 0.9):
                row(f"   fake{fm} detect={det}", sel(tag="D2", n=n, shape=sh, fake_mode=fm, detect=det), G)
            row(f"   fake{fm} detect=0.7 NOCAP", sel(tag="D2nocap", n=n, shape=sh, fake_mode=fm), G)
print("\n## E2 behaviour mix (100k, v2)")
for nm in ("pess", "opt"):
    for sh in ("balanced", "deep"): row(f"{nm} {sh}", sel(tag="E2_" + nm, shape=sh), C2)
print("\n## M2 1M BOs (v2)")
for r in BIG2: R[:] = [r]; row(f"1M {r['shape']}", [r], C2)
if len(sys.argv) > 2:
    load(sys.argv[2])
    print("\n## v1 (spec as written) vs v2 - same grid cells, mean over churn and seeds")
    for n in (1000, 10000, 100000):
        for sh in SH + [None]:
            kw = dict(n=n) if sh is None else dict(n=n, shape=sh)
            R1 = sel(tag="A", **kw); R[:] = V2; R2 = sel(tag="A2", **kw); load(sys.argv[2])
            row(f"v1 n={n} {sh or 'ALL'}", R1, C2[:-7]); row(f"v2 n={n} {sh or 'ALL'}", R2, C2)
    print("1M v1:"); [row(f"  {r['shape']} {r['variant']}", [r], C2[:-7]) for r in BIG]
