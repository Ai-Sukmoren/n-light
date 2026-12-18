#!/usr/bin/env python3
"""Gaming / bv-needed-to-unlock experiments for the GO-12 unlock rules. Uses go12_sim.py (validated engine)."""
import json, sys, numpy as np
import go12_sim as G
from go12_sim import SAT

def evaluate(state, obv, h11, q11, rules=G.RULES):
    n = state["n"]; W = G.Work(n)
    G.close_stage1(W, n, state["parent"], obv, state["active"], h11, q11)
    tb = int(obv.sum())
    res = G.close_L(W, n, obv, state["kidptr"], state["kids"], rules, tb)
    out = {}
    for r in rules:
        o = res[r]; Lf = np.zeros(n, np.int64)
        if len(o["A"]): Lf[o["A"]] = o["L"]
        out[r] = dict(L=Lf, Lgen=(lambda z: (z.__setitem__(o["A"], o["Lgen"]) or z))(np.zeros(n, np.int64)) if len(o["A"]) else np.zeros(n, np.int64))
    return W, out, tb

def subtree_mask(state, root):
    n = state["n"]; parent = state["parent"]; m = np.zeros(n, bool); m[root] = True
    for i in range(1, n):
        if parent[i] >= 0 and m[parent[i]]: m[i] = True
    return m

def gaming(shape="balanced", n=100000, churn=0.05, rho=3.0, seed=5):
    c, a, st = G.run_network(shape, n, churn, rho, seed, months=26, warm=14, keep_state=True)
    obv0, h0, q0 = st["obv"], st["h11"], st["q11"]
    W0, base, tb0 = evaluate(st, obv0, h0, q0)
    out = dict(shape=shape, n=n, churn=churn, rho=rho, base={}, scen={})
    for r in G.RULES:
        out["base"][r] = dict(Ltot_pct=100 * base[r]["L"].sum() / tb0, nA=int(W0.aur.sum()), Lgen_pct=100 * base[r]["Lgen"].sum() / tb0)
    r3q = (W0.isr3 == 1)
    is_aur = (W0.aur == 1)
    # top L Aurum under volB as the "attacker" (largest subtree)
    cand = is_aur.copy(); cand[0] = False
    att = int(np.argmax(np.where(cand, W0.gbv, -1)))
    att_sub = subtree_mask(st, att)
    def scenario(name, mask, forge_hist, minpv=True):
        obv = obv0.copy(); h = h0.copy(); q = q0.copy()
        sel = mask & r3q & (~is_aur)
        if minpv:
            new = np.maximum(obv[sel], 4000 * SAT); extra = int((new - obv[sel]).sum()); obv[sel] = new
        else:
            sel = sel & (obv < 4000 * SAT)  # PV 300..399 top-up only
            new = 4000 * SAT; extra = int((new - obv[sel]).sum()); obv[sel] = new
        if forge_hist: h[sel] = 0x7FF; q[sel] = 0x7FF
        W1, res, tb1 = evaluate(st, obv, h, q)
        d = dict(n_forged=int(sel.sum()), extra_bv_month=extra / SAT, nA_after=int(W1.aur.sum()), rules={})
        for r in G.RULES:
            Lb, La = base[r]["L"], res[r]["L"]
            honest = ~sel
            d["rules"][r] = dict(
                dL_total=float((La.sum() - Lb.sum()) / SAT), dL_total_pct_of_BV=float(100 * (La.sum() / tb1 - Lb.sum() / tb0)),
                L_forgers=float(La[sel].sum() / SAT), L_att=float((La[att] - Lb[att]) / SAT), L_att_after=float(La[att] / SAT),
                dL_honest=float((La[honest].sum() - Lb[honest].sum()) / SAT), Lgen_after_pct=float(100 * res[r]["Lgen"].sum() / tb1))
        return d
    out["scen"]["S1_global_minPV_forged_hist"] = scenario("S1", np.ones(n, bool), True)
    out["scen"]["S2_attacker_subtree_forged_hist"] = scenario("S2", att_sub, True)
    out["scen"]["S3_global_PV_topup_only"] = scenario("S3", np.ones(n, bool), False, minpv=False)
    out["attacker"] = dict(id=att, gbv=float(W0.gbv[att] / SAT), subtree=int(att_sub.sum()), L_base={r: float(base[r]["L"][att] / SAT) for r in G.RULES})
    return out

def synthetic_unlock_bv():
    """Cheapest explicit structure that unlocks Gen k for the top Aurum A, per rule (engine-checked).
    pow2: l disjoint nested chains of k Aurum hanging under A (each chain bottom has group 2.4M); volB: legs worth 1.2M x 2^k."""
    rows = []
    def build(l, k, bottom_bv, chain_len):
        parent = [-1]; obv = [4000]
        for c in range(l):
            prev = 0
            for d in range(chain_len):
                parent.append(prev); prev = len(parent) - 1
                obv.append(bottom_bv if d == chain_len - 1 else 4000)
        return parent, obv
    def unlocked(l, k, chain_len=None, bottom_bv=2_400_000 - 0):
        chain_len = chain_len or k
        parent, obv = build(l, k, bottom_bv, chain_len)
        n = len(parent); parent = np.array(parent, np.int64); obv = np.array(obv, np.int64) * SAT
        cnt = np.bincount(parent[1:], minlength=n); kidptr = np.zeros(n + 1, np.int64); kidptr[1:] = np.cumsum(cnt)
        kids = (np.argsort(parent[1:], kind="stable") + 1).astype(np.int64)
        h11 = np.full(n, 0x7FF, np.int64); q11 = np.full(n, 0x7FF, np.int64); act = np.ones(n, np.int64)
        W = G.Work(n); G.close_stage1(W, n, parent, obv, act, h11, q11)
        res = G.close_L(W, n, obv, kidptr, kids, ["pow2", "volB"], int(obv.sum()))
        out = {}
        for r in ("pow2", "volB"):
            A = res[r]["A"]; ia = int(np.nonzero(A == 0)[0][0]) if (A == 0).any() and W.aur[0] == 1 else -1
            out[r] = int(res[r]["maxgen"][ia]) if ia >= 0 else -1
        return out, int(W.aur[0]), int(obv.sum() // SAT)
    for k in range(1, 9):
        need_p = -(-(2 ** k) // k) if k > 1 else 2
        l = max(2, need_p)
        # find minimal l that unlocks gen k under pow2 (engine check), chains of length k, bottom group 2.4M
        lm = None
        for l_ in range(2, 600):
            u, aur, tot = unlocked(l_, k)
            if u["pow2"] >= k: lm = l_; break
        u, aur, tot = unlocked(lm, k)
        # volB needs legs worth 1.2M*2^k: chain bottoms of 2.4M each => ceil(1.2M*2^k / 2.4M) legs but each leg counted <= X_k/2
        lv = None
        for l_ in range(2, 5000):
            u2, a2, tot2 = unlocked(l_, 1, chain_len=1)  # single-Aurum legs of 2.4M (cheapest volume legs)
            if u2["volB"] >= k: lv = l_; tot_v = tot2; break
        rows.append(dict(k=k, pow2_leaves=lm, pow2_total_BV_M=tot / 1e6, pow2_aurum_accounts=lm * k + 1,
                         volB_legs=lv, volB_total_BV_M=tot_v / 1e6, volB_formula_M=1.2 * 2 ** k))
    return rows

if __name__ == "__main__":
    res = dict(demo=synthetic_unlock_bv())
    for r in res["demo"]: print(r)
    res["gaming"] = []
    for rho in (1.0, 3.0):
        g = gaming(rho=rho); res["gaming"].append(g)
        print(json.dumps(g, indent=1, default=float)[:3000])
    json.dump(res, open("go12_gaming.json", "w"), default=float)
