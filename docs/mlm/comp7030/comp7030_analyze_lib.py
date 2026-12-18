#!/usr/bin/env python3
"""Tables for the 70:30 sim report."""
import json, sys, numpy as np
R = []; BIG = []
def load(p):
    g = json.load(open(p)); R[:] = g["res"]; BIG[:] = g["big"]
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
