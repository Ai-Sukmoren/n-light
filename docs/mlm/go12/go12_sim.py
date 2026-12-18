#!/usr/bin/env python3
"""GO-12 Leadership generation-unlock comparison (N-light, 9 Dec 2026).

Engine = numba port of pool19_engine.py (LOCKS sections 36/37/39) for the case sponsor == placement
(N-light genealogy). Money in integer satang. Validated against pool19_engine.compute() by `python go12_sim.py validate`.
Rules compared on the SAME network state every month (L does not feed back into rank/churn):
  0 pow2   LOCKS 36: gen k unlocks with >= 2^k Aurum II+ across Gen1..k AND Gen1 Aurum in >= 2 legs
  1 volB   BRIEF10 option B: >= 2 QL legs and sum_legs min(leg group BV, X_k/2) >= X_k, X_k = 1.2M x 2^k BV
  2 AND    pow2 AND volB
  3 H_leg  volB AND Gen1 Aurum in >= 2 legs (volume test + structural two-leg guard)
  4 OR     pow2 OR volB
Dynamics: fixed tree shape, N members, each non-founder has a habit (monthly paid menu, mean ~3,500 baht), adherence 0.88,
monthly churn c: a churned member is replaced in the same slot by a new member (new habit, empty Aurum/QL history);
downline stays. BV = floor(paid * rho). rho = BV per baht of basket (D10 catalog mix / basket mix, see report).
Usage: python go12_sim.py validate | grid [outfile.json] | gaming
"""
from __future__ import annotations
import sys, os, json, math, time, itertools
import numpy as np
from numba import njit

SAT = 100
THR = np.array([0, 1000, 3000, 9000, 21000, 45000, 93000, 189000, 381000, 600000, 900000, 1500000, 2400000],
               dtype=np.int64) * SAT
GATEPV = np.array([95, 145] + [300] * 11, dtype=np.int64)
PCT = np.arange(3, 16, dtype=np.int64)
R1, R3, TOP, OVR = 10, 12, 15, 5
EARN_PV, AUR_PV = 95, 400
PATH_A = 120_000 * SAT
LCAP = 1_500_000 * SAT
TCAP = 2_000_000 * SAT
RULES = ["pow2", "volB", "AND", "H_leg", "OR"]

# ------------------------------------------------------------------ numba core
@njit(cache=True)
def ranks(n, parent, obv, active, thr, gate, gbv, rk, elig, isr3, hasup):
    for i in range(n): gbv[i] = obv[i]
    for i in range(n - 1, 0, -1):
        p = parent[i]
        if p >= 0: gbv[p] += gbv[i]
    for i in range(n):
        r = 0
        pvp = obv[i] // 10
        for j in range(13):
            if gbv[i] >= thr[j] and pvp >= gate[j] * 100: r = j
        rk[i] = r
        elig[i] = 1 if (active[i] == 1 and pvp >= 95 * 100) else 0
        isr3[i] = 1 if (elig[i] == 1 and r == 12) else 0
    for i in range(n):
        p = parent[i]
        hasup[i] = 0 if p < 0 else (1 if (isr3[p] == 1 or hasup[p] == 1) else 0)

@njit(cache=True)
def soft_ba(n, parent, obv, pv, elig, isr3, hasup, top, o1, St, G1, G2, out_d, out_o):
    T10 = 10 * top - o1
    nb = St.shape[1]
    for i in range(n):
        G1[i] = 0; G2[i] = 0
        for q in range(nb): St[i, q] = 0
    for i in range(n - 1, -1, -1):
        St[i, 0] += obv[i]
        d = 0; ov = 0
        if elig[i] == 1:
            p = pv[i]
            if isr3[i] == 1:
                ov = G1[i]; G1[i] = G2[i]; G2[i] = 0
            if isr3[i] == 1 and hasup[i] == 1:
                for m in range(top):
                    v = St[i, m]
                    if v != 0:
                        a = T10 - 10 * m
                        if a > 0: d += a * v
                        mm = 10 * m if 10 * m > T10 else T10
                        h = 10 * top - mm
                        g1 = o1 if o1 < h else h
                        G1[i] += g1 * v
                        St[i, m] = 0
            else:
                for m in range(p):
                    v = St[i, m]
                    if v != 0:
                        d += 10 * (p - m) * v; St[i, m] = 0; St[i, p] += v
        out_d[i] = d // 1000; out_o[i] = ov // 1000
        pp = parent[i]
        if pp >= 0:
            for q in range(nb): St[pp, q] += St[i, q]
            G1[pp] += G1[i]; G2[pp] += G2[i]

@njit(cache=True)
def aurum_stage(n, parent, obv, gbv, rk, elig, isr3, h11, q11, ql, aur, tier, h12o, q12o, qlm, pgv, sub, qlegs, w4, na, leg):
    for i in range(n): ql[i] = 0; sub[i] = 0; qlegs[i] = 0
    for i in range(1, n):
        s = parent[i]
        if s >= 0 and elig[i] == 1 and rk[i] >= 10: ql[s] += 1
    for i in range(n):
        r3a = 1 if (isr3[i] == 1 and obv[i] // 10 >= 400 * 100) else 0
        qs = 1 if (elig[i] == 1 and rk[i] >= 10) else 0
        h12 = ((h11[i] << 1) | r3a) & 0xFFF
        q12 = ((q11[i] << 1) | qs) & 0xFFF
        h12o[i] = h12; q12o[i] = q12
        cnt = 0; run = 0; best = 0
        for b in range(12):
            if (h12 >> b) & 1:
                cnt += 1; run += 1
                if run > best: best = run
            else: run = 0
        c2 = 0
        for b in range(12): c2 += (q12 >> b) & 1
        qlm[i] = c2
        aur[i] = 1 if (r3a == 1 and cnt >= 6 and best >= 3) else 0
        tier[i] = 2 if aur[i] == 1 else (1 if cnt >= 3 else 0)
    for i in range(n): pgv[i] = obv[i]
    for i in range(n - 1, 0, -1):
        p = parent[i]
        if p >= 0 and aur[i] == 0: pgv[p] += pgv[i]
    for i in range(1, n):
        s = parent[i]
        if s >= 0 and aur[s] == 1:
            if aur[i] == 1: sub[s] += gbv[i]
            if qlm[i] >= 6 and elig[i] == 1 and rk[i] >= 10: qlegs[s] += 1
    for i in range(n):
        if aur[i] == 1:
            pa = 1 if (gbv[i] - sub[i]) >= 120000 * 100 else 0
            pb = 1 if qlegs[i] >= 2 else 0
            w4[i] = 4 + pa + pb
            if pa + pb > 0: tier[i] = 3
        else: w4[i] = 0
    for i in range(n):
        p = parent[i]
        if p < 0: na[i] = -1; leg[i] = -1
        elif aur[p] == 1: na[i] = p; leg[i] = i
        else: na[i] = na[p]; leg[i] = leg[p]

@njit(cache=True)
def gen_stage(nA, A, aidx, na, leg, pgv, gbv, elig, rk, kidptr, kids, rule, maxk, Lgen, maxgen):
    """Lgen[a_i] for each Aurum (index into A). rule codes: 0 pow2, 1 volB, 2 AND, 3 H_leg, 4 OR"""
    genc = np.zeros((nA, 13), np.int64)
    leg1 = np.full(nA, -1, np.int64); nlegs = np.zeros(nA, np.int64)
    for t in range(nA):
        j = A[t]
        a = na[j]; k = 1
        while a >= 0 and k <= maxk:
            ia = aidx[a]
            genc[ia, k] += 1
            if k == 1:
                if leg1[ia] == -1: leg1[ia] = leg[j]; nlegs[ia] = 1
                elif leg1[ia] != leg[j]: nlegs[ia] = 2
            a = na[a]; k += 1
    unl = np.zeros((nA, 13), np.bool_)
    for t in range(nA):
        a = A[t]
        # QL legs = direct sponsored children with R1+ eligible
        nq = 0
        for e in range(kidptr[a], kidptr[a + 1]):
            c = kids[e]
            if elig[c] == 1 and rk[c] >= 10: nq += 1
        cum = 0
        for k in range(1, maxk + 1):
            cum += genc[t, k]
            p2 = (nlegs[t] >= 2) and (cum >= (1 << k))
            xk = 120000000 * (1 << k)
            half = xk // 2
            sm = 0
            for e in range(kidptr[a], kidptr[a + 1]):
                c = kids[e]
                if elig[c] == 1 and rk[c] >= 10:
                    v = gbv[c]
                    sm += v if v < half else half
            vb = (nq >= 2) and (sm >= xk)
            if rule == 0: u = p2
            elif rule == 1: u = vb
            elif rule == 2: u = p2 and vb
            elif rule == 3: u = vb and nlegs[t] >= 2
            else: u = p2 or vb
            unl[t, k] = u
        mg = 0
        for k in range(1, maxk + 1):
            if unl[t, k]: mg = k
        maxgen[t] = mg
    for t in range(nA): Lgen[t] = 0
    for t in range(nA):
        j = A[t]
        a = na[j]; k = 1
        while a >= 0 and k <= maxk:
            ia = aidx[a]
            if unl[ia, k]: Lgen[ia] += 30 * pgv[j] // 10000
            a = na[a]; k += 1

def lcap_reshare(Lraw, pts, cap, Lout):
    """L cap per person; excess re-shared by points among uncapped Aurum, repeated; rest to company.
    Python ints (products ex*pts overflow int64 on big networks)."""
    L = [int(x) for x in Lraw]; P = [int(x) for x in pts]; nA = len(L)
    ex = 0
    for i in range(nA):
        if L[i] > cap: ex += L[i] - cap; L[i] = cap
    tot = ex
    capped = [L[i] >= cap for i in range(nA)]
    redist = 0
    while ex > 0:
        U = [i for i in range(nA) if (not capped[i]) and P[i] > 0]
        Wt = sum(P[i] for i in U)
        if Wt == 0: break
        new_ex = given = 0
        for i in U:
            add = ex * P[i] // Wt
            if L[i] + add >= cap:
                give = cap - L[i]; new_ex += add - give; L[i] = cap; capped[i] = True
            else:
                give = add; L[i] += add
            given += give
        redist += given
        if new_ex == ex: break
        ex = new_ex
    Lout[:] = L
    return tot, redist

# ------------------------------------------------------------------ one close
class Work:
    def __init__(self, n):
        z = lambda dt=np.int64: np.zeros(n, dt)
        self.gbv, self.rk, self.elig, self.isr3, self.hasup = z(), z(), z(), z(), z()
        self.St = np.zeros((n, TOP + 1), np.int64); self.G1, self.G2 = z(), z()
        self.D, self.O = z(), z()
        self.ql, self.aur, self.tier, self.h12, self.q12, self.qlm = z(), z(), z(), z(), z(), z()
        self.pgv, self.sub, self.qlegs, self.w4, self.na, self.leg = z(), z(), z(), z(), z(), z()
        self.aidx = np.full(n, -1, np.int64)

def close_stage1(W, n, parent, obv, active, h11, q11):
    ranks(n, parent, obv, active, THR, GATEPV, W.gbv, W.rk, W.elig, W.isr3, W.hasup)
    pv = PCT[W.rk]
    soft_ba(n, parent, obv, pv, W.elig, W.isr3, W.hasup, TOP, OVR, W.St, W.G1, W.G2, W.D, W.O)
    aurum_stage(n, parent, obv, W.gbv, W.rk, W.elig, W.isr3, h11, q11, W.ql, W.aur, W.tier, W.h12, W.q12, W.qlm,
                W.pgv, W.sub, W.qlegs, W.w4, W.na, W.leg)

def close_L(W, n, obv, kidptr, kids, rules, total_bv, maxk=12):
    """returns dict rule -> dict(L (per Aurum, satang), A, ex, redist, Lbase, Lgen, maxgen, Dc, Oc, cut, pts)"""
    A = np.nonzero(W.aur[:n] == 1)[0].astype(np.int64)
    nA = len(A)
    out = {}
    if nA == 0:
        for r in rules: out[r] = dict(A=A, L=np.zeros(0, np.int64), Lbase=np.zeros(0, np.int64), Lgen=np.zeros(0, np.int64),
                                      maxgen=np.zeros(0, np.int64), ex=0, redist=0, pts=np.zeros(0, np.int64), Lraw=np.zeros(0, np.int64))
        return out
    W.aidx[:] = -1; W.aidx[A] = np.arange(nA)
    pts = (W.w4[A] * np.minimum(W.ql[A], 6) * obv[A]).astype(np.int64)
    Sp = int(pts.sum())
    if Sp > 0:
        Lbase = np.array([(40 * int(total_bv) * int(p)) // (10000 * Sp) for p in pts], dtype=np.int64)
    else:
        Lbase = np.zeros(nA, np.int64)
    for r in rules:
        Lgen = np.zeros(nA, np.int64); maxgen = np.zeros(nA, np.int64)
        gen_stage(nA, A, W.aidx, W.na, W.leg, W.pgv, W.gbv, W.elig, W.rk, kidptr, kids, RULES.index(r), maxk, Lgen, maxgen)
        Lraw = Lbase + Lgen
        L = np.zeros(nA, np.int64)
        ex, red = lcap_reshare(Lraw, pts, LCAP, L)
        out[r] = dict(A=A, L=L, Lbase=Lbase, Lgen=Lgen, maxgen=maxgen, ex=ex, redist=red, pts=pts, Lraw=Lraw)
    return out

def total_cap(D, O, Lfull):
    over = D + O + Lfull - TCAP
    m = over > 0
    Dc = D.copy(); Oc = O.copy()
    if m.any():
        cd = np.minimum(Dc[m], over[m]); Dc[m] -= cd
        over2 = over[m] - cd
        co = np.minimum(Oc[m], over2); Oc[m] -= co
    return Dc, Oc

# ------------------------------------------------------------------ networks
def build_tree(shape, n, rng):
    parent = np.full(n, -1, np.int64)
    idx = np.arange(1, n)
    if shape == "balanced":
        parent[1:] = (idx - 1) // 3
    elif shape == "wide":
        parent[1:] = (idx - 1) // 25
    elif shape == "deep":
        r = rng.random(n); back = rng.integers(2, 31, size=n)
        for i in range(1, n):
            parent[i] = i - 1 if r[i] < 0.6 else max(0, i - int(back[i]))
    elif shape.startswith("lopsided"):
        f = float(shape.split("_")[1]) if "_" in shape else 0.7
        legs = 4
        members = [[] for _ in range(legs)]
        draw = rng.random(n); alt = rng.integers(1, legs, size=n)
        for i in range(1, n):
            L = 0 if draw[i] < f else int(alt[i])
            lst = members[L]
            if not lst: parent[i] = 0
            else: parent[i] = lst[(len(lst) - 1) // 3]
            lst.append(i)
    else: raise ValueError(shape)
    cnt = np.bincount(parent[1:], minlength=n)
    kidptr = np.zeros(n + 1, np.int64); kidptr[1:] = np.cumsum(cnt)
    order = np.argsort(parent[1:], kind="stable") + 1
    kids = order.astype(np.int64)
    return parent, kidptr, kids

SPEND = np.array([0, 1000, 2000, 3500, 7000, 10000], np.int64)
SPEND_P = np.array([0.09, 0.18, 0.20, 0.30, 0.17, 0.06]); SPEND_P = SPEND_P / SPEND_P.sum()
ADHERE = 0.88
def draw_habit(rng, k):
    return rng.choice(SPEND, size=k, p=SPEND_P)

def gini(x):
    x = np.sort(np.asarray(x, np.float64))
    if len(x) == 0 or x.sum() == 0: return float("nan")
    n = len(x); c = np.cumsum(x)
    return float((n + 1 - 2 * (c / c[-1]).sum()) / n)

class Series:
    def __init__(self): self.rows = []; self.ids = []; self.m = []

def run_network(shape, n, churn, rho, seed, months=36, warm=14, rules=RULES, keep_state=False):
    rng = np.random.default_rng(seed)
    parent, kidptr, kids = build_tree(shape, n, rng)
    habit = draw_habit(rng, n); habit[0] = 10000
    h11 = np.zeros(n, np.int64); q11 = np.zeros(n, np.int64)
    active = np.ones(n, np.int64)
    W = Work(n)
    agg = {r: dict(Lpct=[], pool=[], nA=[], nA3=[], nLpos=[], nLcap=[], n2M=[], ex=[], redist=[], Lvals=[], founder_L=[],
                   founder_tot=[], top10=[], maxgen_mean=[], gen_share=[], series_ids=[], series_L=[], series_m=[],
                   nQL0=[], unlock_flip=[], pgv_share=[], gen_toggle=[]) for r in rules}
    common = dict(DO=[], totbv=[], nR3=[], nA=[], nelig=[], founder_DO=[], mean_paid=[])
    prev_mg = {r: {} for r in rules}; prev_gp = {r: {} for r in rules}
    for t in range(months):
        if churn > 0:
            ch = rng.random(n) < churn; ch[0] = False
            k = int(ch.sum())
            if k:
                habit[ch] = draw_habit(rng, k); h11[ch] = 0; q11[ch] = 0
        adh = rng.random(n) < ADHERE; adh[0] = True
        paid = np.where(adh, habit, 0)
        bv_baht = np.floor(paid * rho).astype(np.int64)
        obv = bv_baht * SAT
        if keep_state and t == months - 1:
            state = dict(n=n, parent=parent, kidptr=kidptr, kids=kids, obv=obv.copy(), active=active.copy(), h11=h11.copy(), q11=q11.copy(), paid=paid.copy())
        close_stage1(W, n, parent, obv, active, h11, q11)
        total_bv = int(obv.sum())
        if t >= warm and total_bv > 0:
            Dd, Oo = W.D, W.O
            res = close_L(W, n, obv, kidptr, kids, rules, total_bv)
            common["DO"].append((int(Dd.sum()) + int(Oo.sum())) / total_bv); common["totbv"].append(total_bv / SAT)
            common["nR3"].append(int(W.isr3.sum())); common["nA"].append(int(W.aur.sum())); common["nelig"].append(int(W.elig.sum()))
            common["mean_paid"].append(float(paid.mean()))
            for r in rules:
                o = res[r]; A = o["A"]
                Lfull = np.zeros(n, np.int64)
                if len(A): Lfull[A] = o["L"]
                Dc, Oc = total_cap(W.D, W.O, Lfull)
                a = agg[r]
                Ls = int(Lfull.sum()); DOs = int(Dc.sum() + Oc.sum())
                a["Lpct"].append(100 * Ls / total_bv); a["pool"].append(100 * (Ls + DOs) / total_bv)
                a["nA"].append(len(A)); a["nA3"].append(int((W.tier[A] == 3).sum()) if len(A) else 0)
                a["nLpos"].append(int((o["L"] > 0).sum()) if len(A) else 0)
                a["nLcap"].append(int((o["L"] >= LCAP).sum()) if len(A) else 0)
                a["n2M"].append(int(((W.D + W.O + Lfull) > TCAP).sum()))
                a["ex"].append(o["ex"] / SAT); a["redist"].append(o["redist"] / SAT)
                if len(A):
                    a["Lvals"].append(o["L"] / SAT)
                    a["maxgen_mean"].append(float(o["maxgen"].mean()))
                    a["gen_share"].append(float(o["Lgen"].sum()) / max(1.0, float(o["Lraw"].sum())))
                    srt = np.sort(o["L"])[::-1]
                    a["top10"].append(float(srt[:10].sum()) / max(1, int(o["L"].sum())))
                    a["series_ids"].append(A); a["series_L"].append(o["L"] / SAT); a["series_m"].append(np.full(len(A), t))
                    mg = dict(zip(A.tolist(), o["maxgen"].tolist()))
                    pm = prev_mg[r]
                    flips = sum(1 for k_, v_ in mg.items() if k_ in pm and pm[k_] != v_)
                    a["unlock_flip"].append(flips / max(1, sum(1 for k_ in mg if k_ in pm)))
                    prev_mg[r] = mg
                    gp = dict(zip(A.tolist(), (o["Lgen"] > 0).tolist())); pg = prev_gp[r]
                    both = [k_ for k_ in gp if k_ in pg]
                    a["gen_toggle"].append(sum(1 for k_ in both if gp[k_] != pg[k_]) / max(1, len(both)))
                    prev_gp[r] = gp
                a["founder_L"].append(float(Lfull[0]) / max(1, Ls))
                a["founder_tot"].append(float(Dc[0] + Oc[0] + Lfull[0]) / max(1, Ls + DOs))
        h11[:] = W.h12 & 0x7FF; q11[:] = W.q12 & 0x7FF
    if keep_state: return common, agg, state
    return common, agg

def summarize(common, agg, rules=RULES):
    out = {"DO_pct_mean": 100 * float(np.mean(common["DO"])), "totbv_mean": float(np.mean(common["totbv"])),
           "nR3": float(np.mean(common["nR3"])), "nAurum": float(np.mean(common["nA"])), "n_elig": float(np.mean(common["nelig"]))}
    for r in rules:
        a = agg[r]
        Lv = np.concatenate(a["Lvals"]) if a["Lvals"] else np.zeros(0)
        pos = Lv[Lv > 0]
        s = dict(Lpct_mean=float(np.mean(a["Lpct"])), Lpct_max=float(np.max(a["Lpct"])), pool_mean=float(np.mean(a["pool"])),
                 pool_max=float(np.max(a["pool"])), nA=float(np.mean(a["nA"])), nA3=float(np.mean(a["nA3"])),
                 frac_L_pos=float(len(pos) / len(Lv)) if len(Lv) else float("nan"),
                 L_median=float(np.median(pos)) if len(pos) else float("nan"),
                 L_p90=float(np.percentile(pos, 90)) if len(pos) else float("nan"),
                 L_max=float(pos.max()) if len(pos) else float("nan"),
                 gini_pos=gini(pos), gini_all=gini(Lv),
                 top10_share=float(np.mean(a["top10"])) if a["top10"] else float("nan"),
                 founder_L_share=float(np.mean(a["founder_L"])), founder_pool_share=float(np.mean(a["founder_tot"])),
                 Lcap_mm=float(np.sum(a["nLcap"])), cap2M_mm=float(np.sum(a["n2M"])),
                 maxgen_mean=float(np.mean(a["maxgen_mean"])) if a["maxgen_mean"] else float("nan"),
                 gen_share=float(np.mean(a["gen_share"])) if a["gen_share"] else float("nan"),
                 unlock_flip=float(np.mean(a["unlock_flip"])) if a["unlock_flip"] else float("nan"),
                 gen_toggle=float(np.mean(a["gen_toggle"])) if a["gen_toggle"] else float("nan"))
        # stability: per-member CV of L over their Aurum months, and month-to-month relative change
        if a["series_ids"]:
            ids = np.concatenate(a["series_ids"]); L = np.concatenate(a["series_L"]); m = np.concatenate(a["series_m"])
            o = np.lexsort((m, ids)); ids, L, m = ids[o], L[o], m[o]
            u, st, cnt = np.unique(ids, return_index=True, return_counts=True)
            cvs = []; chg = []
            for s0, c in zip(st, cnt):
                if c >= 6:
                    x = L[s0:s0 + c]
                    if x.mean() > 0: cvs.append(x.std() / x.mean())
                    mm = m[s0:s0 + c]
                    for q in range(1, c):
                        if mm[q] == mm[q - 1] + 1 and x[q - 1] > 0: chg.append(abs(x[q] - x[q - 1]) / x[q - 1])
            s["cv_median"] = float(np.median(cvs)) if cvs else float("nan")
            s["n_cv"] = len(cvs)
            s["mom_chg_median"] = float(np.median(chg)) if chg else float("nan")
        else: s["cv_median"] = s["mom_chg_median"] = float("nan"); s["n_cv"] = 0
        out[r] = s
    return out

# ------------------------------------------------------------------ validation vs pool19_engine
def validate(n_trees=30, seed=11):
    import random
    sys.path.insert(0, os.environ.get("POOL19_DIR", "."))
    import pool19_engine as P
    rnd = random.Random(seed); cmp_ = 0; naur = 0; ngen = 0; ncap = 0
    for t in range(n_trees):
        n = rnd.randint(40, 400); scale = rnd.choice([30, 300, 3000, 20000])
        parent = np.full(n, -1, np.int64)
        for i in range(1, n): parent[i] = rnd.randrange(max(0, i - 60), i)
        cnt = np.bincount(parent[1:], minlength=n); kidptr = np.zeros(n + 1, np.int64); kidptr[1:] = np.cumsum(cnt)
        kids = (np.argsort(parent[1:], kind="stable") + 1).astype(np.int64)
        bvb = np.array([rnd.choice([0, 500, 940, 1000, 1450, 3000, 3500, 4000, 5000, 9000]) * rnd.choice([1, 1, scale]) for _ in range(n)], np.int64)
        act = np.array([1 if rnd.random() > 0.1 else 0 for _ in range(n)], np.int64)
        hb = [[rnd.random() < 0.8 for _ in range(11)] for _ in range(n)]; qb = [[rnd.random() < 0.6 for _ in range(11)] for _ in range(n)]
        h11 = np.array([sum(int(b) << k for k, b in enumerate(reversed(x))) for x in hb], np.int64)   # bit0 = most recent
        q11 = np.array([sum(int(b) << k for k, b in enumerate(reversed(x))) for x in qb], np.int64)
        obv = bvb * SAT
        W = Work(n); close_stage1(W, n, parent, obv, act, h11, q11)
        win = P.window_cycles("2026-12", "rolling12")
        members = {f"m{i}": dict(sponsor=None if i == 0 else f"m{parent[i]}", placement=None if i == 0 else f"m{parent[i]}", active=bool(act[i])) for i in range(n)}
        own = {f"m{i}": int(obv[i]) for i in range(n)}
        hist = {f"m{i}": {c: (0, int(hb[i][k]), int(qb[i][k])) for k, c in enumerate(win[:-1])} for i in range(n)}
        for ul, rule in (("pow2", "pow2"), ("volB", "volB")):
            rows, comp = P.compute(members, own, "2026-12", hist, "rolling12", cfg=P.make_cfg(unlock=ul))
            total_bv = int(obv.sum())
            res = close_L(W, n, obv, kidptr, kids, [rule], total_bv)[rule]
            Lfull = np.zeros(n, np.int64); Lfull[res["A"]] = res["L"]
            Dc, Oc = total_cap(W.D, W.O, Lfull)
            Lr = np.zeros(n, np.int64); Lr[res["A"]] = res["Lraw"]
            Lb = np.zeros(n, np.int64); Lb[res["A"]] = res["Lbase"]
            Lg = np.zeros(n, np.int64); Lg[res["A"]] = res["Lgen"]
            for i in range(n):
                r = rows[f"m{i}"]
                assert W.D[i] == r["D_raw"] and W.O[i] == r["O_raw"], (t, i, "D/O")
                assert Lb[i] == r["L_base"] and Lg[i] == r["L_gen"], (t, i, rule, "Lbase/Lgen", Lb[i], r["L_base"], Lg[i], r["L_gen"])
                assert int(W.aur[i]) == int(bool(r["aur"])), (t, i, "aur")
                if r["earn_eligible"]: assert P.RANKS[int(W.rk[i])][0] == r["rank"], (t, i, "rank")
                assert r["aurum_tier"] == {0: "", 1: "I", 2: "II", 3: "III"}[int(W.tier[i])], (t, i, "tier")
                assert Lr[i] == r["L_raw"], (t, i, "Lraw")
                assert abs(int(Lfull[i]) - r["L"]) <= 0, (t, i, rule, "L after cap", Lfull[i], r["L"])
                assert Dc[i] == r["D"] and Oc[i] == r["O"], (t, i, "cap", rule)
                cmp_ += 1; naur += int(W.aur[i]); ngen += int(r["L_gen"] > 0); ncap += int(r["L"] >= P.L_CAP)
    print(f"VALIDATION PASSED vs pool19_engine.compute: {n_trees} random trees x 2 rules, {cmp_} member-rows "
          f"(D, O, rank, Aurum tier, L base, L gen, L after cap, D/O after cap all EXACT), Aurum rows {naur}, gen-payee rows {ngen}, L-capped rows {ncap}")

# ------------------------------------------------------------------ grid
def _job(args):
    shape, n, churn, rho, seed, months, warm = args
    c, a = run_network(shape, n, churn, rho, seed, months=months, warm=warm)
    return (shape, n, churn, rho, seed), summarize(c, a)

def grid(outfile="go12_grid.json"):
    from multiprocessing import Pool
    shapes = ["balanced", "lopsided_0.7", "lopsided_0.9", "wide", "deep"]
    churns = [0.03, 0.05, 0.08]; rhos = [0.27, 0.64, 1.0, 3.0]
    jobs = []
    for n, seeds in ((1000, 8), (10000, 5), (100000, 3)):
        for sh, ch, rh in itertools.product(shapes, churns, rhos):
            for sd in range(seeds): jobs.append((sh, n, ch, rh, 100 + sd, 38, 14))
    t0 = time.time()
    with Pool(6) as p: res = p.map(_job, jobs, chunksize=1)
    print(f"small/mid/100k grid: {len(jobs)} runs in {time.time()-t0:.0f}s")
    # 1M subset (sequential: memory)
    big = []
    for sh, ch, rh in [("balanced", 0.05, 1.0), ("balanced", 0.05, 3.0), ("lopsided_0.7", 0.05, 1.0), ("lopsided_0.7", 0.05, 3.0),
                       ("balanced", 0.03, 3.0), ("balanced", 0.08, 3.0), ("wide", 0.05, 3.0), ("deep", 0.05, 3.0)]:
        t1 = time.time()
        k, sm = _job((sh, 1_000_000, ch, rh, 7, 30, 14)); big.append((k, sm))
        print("1M", k, f"{time.time()-t1:.0f}s", flush=True)
    json.dump(dict(res=[(list(k), v) for k, v in res], big=[(list(k), v) for k, v in big]), open(outfile, "w"), default=float)
    print("saved", outfile)

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "validate"
    if cmd == "validate": validate()
    elif cmd == "grid": grid(*(sys.argv[2:3]))
