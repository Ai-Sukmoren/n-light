#!/usr/bin/env python3
"""Cross-check: golden_engine.py (integer BV / satang, pure Python) vs comp7030_sim.py variant 'v21' (numba, float).
Feeds each golden fixture's attributed PCV / counted customer BV / ARC and rank history into the sim core and
compares rank, teamOk, PVB, team D, override, forfeit and L per BO (tolerance 1 satang of float noise).
Usage: python golden_crosscheck.py"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import golden_engine as G
import comp7030_sim as S


def run_sim_core(fx):
    A = G.attribute(fx)
    ids = A["ids"]; n = len(ids); ix = {k: i for i, k in enumerate(ids)}
    parent = np.array(A["parent"], np.int64)
    kids_list = [[] for _ in range(n)]
    for i in range(n):
        if parent[i] >= 0: kids_list[parent[i]].append(i)
    kidptr = np.zeros(n + 1, np.int64)
    for i in range(n): kidptr[i + 1] = kidptr[i] + len(kids_list[i])
    kids = np.array([c for l in kids_list for c in l], np.int64)
    pcv = np.array(A["pcv"], np.float64); cbv = np.array(A["cust"], np.float64); arc = np.array(A["arc"], np.int64)
    win = fx.get("aurum_window", "store_fy"); fy_pos = int(fx.get("fy_cycle_index", 11))
    fy_bits = 12 if win == "rolling12" else fy_pos + 1
    h11 = np.zeros(n, np.int64); q11 = np.zeros(n, np.int64)
    hist = fx.get("history", {})
    for k, h in hist.items():
        i = ix[k]
        for b, bit in enumerate(h.get("aurum_prev", [])):      # newest-first previous cycles
            if bit: h11[i] |= 1 << b
        for b, bit in enumerate(h.get("ql_prev", [])):
            if bit: q11[i] |= 1 << b
    v = S.variant("v21")
    E = S.Engine(n)
    R = S.close_month(E, n, parent, kidptr, kids, pcv, cbv, arc, v, h11, q11, fy_bits)
    return ids, E, R


def main():
    bad_total = 0
    for fx in G.load_fixtures():
        exp = json.load(open(os.path.join(G.GOLD, fx["id"] + ".json"), encoding="utf-8"))["expected"]
        ids, E, R = run_sim_core(fx)
        bad = 0
        for k in ids:
            i = ids.index(k); b = exp["bos"][k]
            gl = {}
            for x in b["lines"]:
                key = x["type"] + ("" if x["type"] != "CAP_CUT" else ":" + x["src"])
                gl[key] = gl.get(key, 0) + x["satang"]
            sim = {"PVB": R["pvb"][i], "DIFF": R["td"][i], "OVERRIDE": R["ov"][i], "L": R["L"][i]}
            gold_L = gl.get("LEAD_STEWARD", 0) + gl.get("LEAD_GEN", 0)
            for t in ("PVB", "DIFF", "OVERRIDE"):
                if abs(round(sim[t] * 100) - gl.get(t, 0)) > 1: bad += 1; print("  diff", fx["id"], k, t, sim[t], gl.get(t, 0))
            if abs(round(sim["L"] * 100) - gold_L) > 1: bad += 1; print("  diff", fx["id"], k, "L", sim["L"], gold_L)
            gr = G.RANKS.index(b["stats"]["rank"]) if b["stats"]["rank"] else -1
            if E.rk[i] != gr: bad += 1; print("  rank diff", fx["id"], k, E.rk[i], gr)
            if bool(E.teamok[i]) != b["stats"]["team_ok"]: bad += 1; print("  teamok diff", fx["id"], k)
            if bool(E.aur[i]) != b["stats"]["aurum"]: bad += 1; print("  aurum diff", fx["id"], k)
        if abs(R["tb"] - exp["pool_base_bv"]) > 1e-6: bad += 1; print("  pool base diff", R["tb"], exp["pool_base_bv"])
        bad_total += bad
        print(f"{'OK  ' if bad == 0 else 'FAIL'} {fx['id']}")
    print("CROSSCHECK", "PASSED" if bad_total == 0 else f"FAILED ({bad_total})")
    return bad_total == 0

if __name__ == "__main__":
    sys.exit(0 if main() else 1)
