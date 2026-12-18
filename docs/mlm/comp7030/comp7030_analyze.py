#!/usr/bin/env python3
"""Tables for the 70:30 sim report."""
import json, sys, numpy as np
g = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "comp7030_grid.json"))
R = g["res"]; BIG = g["big"]
def sel(**kw):
    out = []
    for r in R:
        ok = True
        for k, v in kw.items():
            if k == "seg_p": continue
            if r.get(k) != v: ok = False; break
        if ok: out.append(r)
    return out
def m(rs, f):
    xs = [f(r) for r in rs]; xs = [x for x in xs if x == x]
    return float(np.mean(xs)) if xs else float("nan")
COLS = [("PS", lambda r: 100 * r["product_share"], "{:.1f}"), ("PSmin", lambda r: 100 * r["ps_month_min"], "{:.1f}"),
        ("PSmax", lambda r: 100 * r["ps_month_max"], "{:.1f}"),
        ("PVB", lambda r: r["pct_bv"]["pvb"], "{:.2f}"), ("teamD", lambda r: r["pct_bv"]["team_d"], "{:.2f}"),
        ("O", lambda r: r["pct_bv"]["O"], "{:.3f}"), ("L", lambda r: r["pct_bv"]["L"], "{:.2f}"),
        ("pool", lambda r: r["pct_bv"]["pool"], "{:.2f}"), ("poolMax", lambda r: r["pct_bv"]["pool_month_max"], "{:.2f}"),
        ("ret%GMV", lambda r: r["retail_pct_gmv"], "{:.2f}"), ("pay%GMV", lambda r: r["payout_pct_gmv"], "{:.2f}"),
       
        ("BV/list", lambda r: r["bv_per_list"], "{:.3f}"), ("custBV", lambda r: 100 * r["cust_bv_share"], "{:.0f}"),
        ("fail%", lambda r: r["fail_gate_pct_active"], "{:.1f}"), ("act%", lambda r: 100 * (1 - r["rank_dist"]["none"] / (r["months"] * r["nBO"])), "{:.1f}"),
        ("C1+", lambda r: r["n_C1plus_month"], "{:.1f}"), ("R3", lambda r: r["n_R3_month"], "{:.2f}"), ("Aur", lambda r: r["n_aurum_month"], "{:.2f}"),
        ("founder", lambda r: 100 * r["founder_share"], "{:.1f}"), ("top1%", lambda r: 100 * r["top1pct_share"], "{:.1f}"),
        ("med", lambda r: r["inc_median"], "{:.0f}"), ("p90", lambda r: r["inc_p90"], "{:.0f}"), ("p99", lambda r: r["inc_p99"], "{:.0f}"),
        ("top", lambda r: r["inc_top"], "{:.0f}"), (">0", lambda r: 100 * r["inc_share_gt0"], "{:.1f}"), (">5k", lambda r: 100 * r["inc_share_gt5k"], "{:.2f}"),
        ("actMed", lambda r: r["inc_active_median"], "{:.0f}"), ("actP90", lambda r: r["inc_active_p90"], "{:.0f}"),
        ("Lcap", lambda r: r["Lcap_hits"], "{:.1f}"), ("2Mcap", lambda r: r["cap2m_hits"], "{:.1f}")]
def row(lab, rs, cols=COLS):
    print(lab.ljust(34), " ".join(f"{c}={fmt.format(m(rs, f))}" for c, f, fmt in cols))
SH = ["balanced", "lopsided_0.9", "deep", "wide"]
print("## A spec: by size x shape (mean over churn 3/5/8 and seeds)")
for n in (1000, 10000, 100000):
    for sh in SH: row(f"n={n} {sh}", sel(tag="A", n=n, shape=sh))
    row(f"n={n} ALL", sel(tag="A", n=n))
print("\n## A spec: churn effect")
for n in (10000, 100000):
    for sh in ("balanced", "deep"):
        for ch in (0.03, 0.05, 0.08): row(f"n={n} {sh} churn={ch}", sel(tag="A", n=n, shape=sh, churn=ch))
print("\n## A spec: PS by paid-as rank and fail% by rank (100k, churn 5%)")
for sh in SH:
    rs = sel(tag="A", n=100000, shape=sh, churn=0.05)
    ps = np.nanmean([r["ps_by_rank"] for r in rs], axis=0); fr = np.nanmean([r["fail_gate_pct_by_rank"] for r in rs], axis=0)
    sh_ = np.nanmean([r["rank_share_active"] for r in rs], axis=0); inc = np.nanmean([r["income_by_rank_mean"] for r in rs], axis=0)
    print(sh, "PS%:", [round(100 * x) for x in ps]); print("   fail%:", [round(x) for x in fr])
    print("   share of active %:", [round(100 * x, 2) for x in sh_]); print("   mean income/BO-month:", [round(x) for x in inc])
print("\n## seg (0 sell-nothing,1 light,2 regular,3 pro): mean income / team-income share (100k spec, churn 5%)")
for sh in SH:
    rs = sel(tag="A", n=100000, shape=sh, churn=0.05)
    print(sh, [round(x) for x in np.mean([r["seg_inc_mean"] for r in rs], axis=0)], [round(100 * x, 1) for x in np.mean([r["seg_team_share"] for r in rs], axis=0)])
print("\n## B variants (churn 5%, 2 seeds)")
for n in (10000, 100000):
    for v in ["spec", "spec+F", "nogate", "noleg", "lockonly", "T1", "T1+F", "T2+F"]:
        for sh in SH:
            rs = sel(tag="A", n=n, shape=sh, churn=0.05, variant="spec") if v == "spec" else sel(tag="B", n=n, shape=sh, variant=v)
            row(f"n={n} {v} {sh}", rs)
print("\n## D gaming (family-account fake customers); compare with A seed 100")
for v in ["spec", "spec+F"]:
    for sh in ("balanced", "lopsided_0.9", "deep"):
        for n in (10000, 100000):
            base = sel(tag="A", n=n, shape=sh, churn=0.05, seed=100) if v == "spec" else sel(tag="B", n=n, shape=sh, variant=v, seed=100)
            row(f"base {v} n={n} {sh}", base)
            for fm in (2, 1): row(f"  fake{fm} {v} n={n} {sh}", sel(tag="D", n=n, shape=sh, variant=v, fake_mode=fm))
            fm = sel(tag="D", n=n, shape=sh, variant=v, fake_mode=2)
            if fm and base:
                print("    seg mean income base", [round(x) for x in base[0]["seg_inc_mean"]], "fake2", [round(x) for x in fm[0]["seg_inc_mean"]])
print("\n## E behaviour mix (100k, churn 5%)")
for t in ("E_pess", "E_opt"):
    for v in ["spec", "spec+F"]:
        for sh in ("balanced", "deep"): row(f"{t} {v} {sh}", sel(tag=t, shape=sh, variant=v))
print("\n## M 1M members")
for r in BIG: row(f"1M {r['shape']} {r['variant']}", [r])
print("\nMAX pool % BV over all runs:", max(r["pct_bv"]["pool_month_max"] for r in R + BIG), " max D+O %:", max(r["pct_bv"]["D_plus_O"] for r in R + BIG),
      " max L %:", max(r["pct_bv"]["L"] for r in R + BIG))
