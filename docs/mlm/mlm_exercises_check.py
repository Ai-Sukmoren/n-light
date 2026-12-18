#!/usr/bin/env python3
"""N-light differential / rank / leadership reference engine + checks for MLM-Exercises-Differential.md.

Rules: LOCKS_2026-09-25.md §4, §32, §36, §37, §39, §40 (GO-12 volB unlock and Aurum window; GO-12 unlock = volB locked 2026-12-09 in LOCKS §36,
pow2 / 2^k kept only as a rejected reference alternative). Logic mirrors pool19_engine.py
(per-source path walk) with N-light extensions marked ASSUMPTION:
  * tier: only BO earns rank/D/L; MEMBER volume counts in group BV (rolls up to nearest eligible BO);
    NONE (and walk-in) BV is not commissionable and is excluded from the pool base.
  * simulationOnly lines never enter BV/PV/group BV of a real close.
  * returns / clawback: PROPOSAL (REPORT10 draft), not locked.
Money: exact Fractions; each pay stream floored to satang per person (as pool19_engine).
Run: python3 mlm_exercises_check.py   -> prints every exercise and asserts the numbers used in the .md file.
"""
from __future__ import annotations

import math, os
from fractions import Fraction as F
from collections import defaultdict

# ---------------------------------------------------------------- locked tables
RANKS = [  # name, D %, personal PV gate, group BV threshold (LOCKS §37)
    ("Nigredo 0", 3, 95, 0), ("Nigredo 1", 4, 145, 1_000), ("Nigredo 2", 5, 300, 3_000),
    ("Nigredo 3", 6, 300, 9_000), ("Albedo 1", 7, 300, 21_000), ("Albedo 2", 8, 300, 45_000),
    ("Albedo 3", 9, 300, 93_000), ("Citrinitas 1", 10, 300, 189_000), ("Citrinitas 2", 11, 300, 381_000),
    ("Citrinitas 3", 12, 300, 600_000), ("Rubedo 1", 13, 300, 900_000), ("Rubedo 2", 14, 300, 1_500_000),
    ("Rubedo 3", 15, 300, 2_400_000)]
R1, R3 = 10, 12
EARN_PV = 95                 # N0 gate = earn gate
TOP10, OVR10 = 150, 5        # tenths of a percent: D top 15.0%, override 0.5%
AURUM_PV = 400               # §37
PATH_A = 120_000             # §32
STEWARD = F(40, 10000)       # 0.40%
GEN = F(30, 10000)           # 0.30% per generation, 12 generations
GENS = 12
QL_CAP = 6
L_CAP = 1_500_000
TOTAL_CAP = 2_000_000
WEIGHT = {"II": F(1), "III1": F(5, 4), "III2": F(3, 2)}

def sat(x: F) -> F:
    """floor to satang"""
    return F(math.floor(x * 100), 100)

def fmt(x) -> str:
    x = F(x)
    if x.denominator == 1: return f"{int(x):,}"
    return f"{float(x):,.2f}"

# ---------------------------------------------------------------- D10 BV: fixed per SKU (stored value, not recomputed)
EMBEDDED = {  # rows used by the exercises: list price, fixed D10 BV, discount caps
    "NL-ACC-001": dict(sku="NL-ACC-001", name="Accessory A", category="Accessories", new_price="690", d10_bv="517", member_cap_pct="10", bo_cap_pct="10"),
    "NL-ACC-033": dict(sku="NL-ACC-033", name="Accessory B", category="Accessories", new_price="655", d10_bv="65", member_cap_pct="10", bo_cap_pct="10"),
    "NL-ACC-010": dict(sku="NL-ACC-010", name="Accessory C", category="Accessories", new_price="50", d10_bv="37", member_cap_pct="10", bo_cap_pct="10"),
    "NL-FNB-024": dict(sku="NL-FNB-024", name="Snickers", category="F&B", new_price="40", d10_bv="0", member_cap_pct="0", bo_cap_pct="0"),
    "NL-FNB-011": dict(sku="NL-FNB-011", name="Brownie Fudge", category="F&B", new_price="550", d10_bv="550", member_cap_pct="10", bo_cap_pct="15"),
    "NL-FNB-001": dict(sku="NL-FNB-001", name="Coca Cola", category="F&B", new_price="30", d10_bv="15", member_cap_pct="10", bo_cap_pct="10"),
    "NL-FNB-015": dict(sku="NL-FNB-015", name="Lays Original", category="F&B", new_price="7", d10_bv="0", member_cap_pct="0", bo_cap_pct="0"),
    "NL-FNB-021": dict(sku="NL-FNB-021", name="Pringles Original", category="F&B", new_price="35", d10_bv="0", member_cap_pct="5", bo_cap_pct="5"),
    "NL-ACC-039": dict(sku="NL-ACC-039", name="Accessory D", category="Accessories", new_price="250", d10_bv="250", member_cap_pct="10", bo_cap_pct="10"),
    "NL-SIM-001": dict(sku="NL-SIM-001", name="Simulation-only item", category="SimulationOnly", new_price="550", d10_bv="550", member_cap_pct="10", bo_cap_pct="15"),
}

def load_catalog():
    cat = {}
    for r in EMBEDDED.values():
        bv = int(r["d10_bv"])
        cat[r["sku"]] = dict(name=r["name"], list=F(r["new_price"]), bv=bv,
                             pv=F(bv, 10), mcap=int(r["member_cap_pct"]), bcap=int(r["bo_cap_pct"]),
                             sim=r["category"] == "SimulationOnly")
    return cat

TIER_CAP = {"NONE": 0, "MEMBER": 10, "BO": 15}

def price_line(c, tier, qty):
    """mirrors backend/src/modules/sales/sales-pricing.ts"""
    d = 0 if tier == "NONE" else min(TIER_CAP[tier], c["bcap"] if tier == "BO" else c["mcap"])
    unit = F(math.ceil(c["list"] * (1 - F(d, 100)) * 100), 100)
    return dict(disc=d, unit=unit, total=unit * qty, bv=c["bv"] * qty, pv=c["pv"] * qty, sim=c["sim"])

# ---------------------------------------------------------------- monthly close engine
def close(members, unlock="volB", company_bv=None):
    """members: dict id -> dict(sponsor, tier, active=True, bv=real own BV this month (baht),
         hist=list of 11 previous counted-R3 bits (oldest first), qlm=#months QL in window incl. now (Path B input))
    Returns (rows, company)."""
    ids = list(members)
    par = {i: members[i].get("sponsor") for i in ids}
    kids = defaultdict(list)
    for i in ids:
        if par[i] is not None: kids[par[i]].append(i)
    order = []
    for r in [i for i in ids if par[i] is None]:
        st = [r]
        while st:
            u = st.pop(); order.append(u); st.extend(reversed(kids[u]))
    assert len(order) == len(ids)
    post = order[::-1]
    tier = {i: members[i].get("tier", "BO") for i in ids}
    # commissionable own BV: NONE excluded (ASSUMPTION); simulation lines never passed in
    obv = {i: (F(members[i].get("bv", 0)) if tier[i] in ("BO", "MEMBER") else F(0)) for i in ids}
    pv = {i: (obv[i] / 10 if tier[i] == "BO" else F(0)) for i in ids}
    gbv = dict(obv)
    for u in post:
        if par[u] is not None: gbv[par[u]] += gbv[u]
    rk, elig = {}, {}
    for i in ids:
        r = None
        if tier[i] == "BO":
            for j, (_, _, gate, thr) in enumerate(RANKS):
                if gbv[i] >= thr and pv[i] >= gate: r = j
        rk[i] = r
        elig[i] = tier[i] == "BO" and members[i].get("active", True) and pv[i] >= EARN_PV
    isr3 = {i: elig[i] and rk[i] == R3 for i in ids}
    hasup = {}
    for u in order:
        p = par[u]; hasup[u] = False if p is None else (isr3[p] or hasup[p])
    # D + override: walk every baht up the sponsor line (path-max compression)
    d10 = defaultdict(F); o10 = defaultdict(F)
    T10 = TOP10 - OVR10
    for s in ids:
        v = obv[s]
        if v == 0: continue
        lv, u = 0, s
        while u is not None:
            if elig[u]:
                if isr3[u] and hasup[u]:          # soft breakaway
                    if T10 > lv: d10[u] += (T10 - lv) * v
                    g = min(OVR10, TOP10 - max(lv, T10))
                    a = par[u]
                    while not isr3[a]: a = par[a]
                    o10[a] += g * v
                    break                          # nothing further up from this baht
                p10 = 10 * RANKS[rk[u]][1]
                if p10 > lv: d10[u] += (p10 - lv) * v; lv = p10
            u = par[u]
    D = {i: sat(d10[i] / 1000) for i in ids}
    O = {i: sat(o10[i] / 1000) for i in ids}
    # QL + Aurum
    ql = defaultdict(int)
    for i in ids:
        s = par[i]
        if s is not None and elig[i] and rk[i] >= R1: ql[s] += 1
    r3a_now = {i: isr3[i] and pv[i] >= AURUM_PV for i in ids}
    aur, atier, cnt = {}, {}, {}
    for i in ids:
        bits = list(members[i].get("hist", [0] * 11)) + [1 if r3a_now[i] else 0]
        assert len(bits) == 12
        c = sum(bits); best = run = 0
        for b in bits:
            run = run + 1 if b else 0; best = max(best, run)
        cnt[i] = c
        aur[i] = bool(r3a_now[i] and c >= 6 and best >= 3)
        atier[i] = "II" if aur[i] else ("I" if c >= 3 else "")
    pgv = dict(obv)
    for u in post:
        if par[u] is not None and not aur[u]: pgv[par[u]] += pgv[u]
    # Path A: group BV minus group BV of personally sponsored Aurum II+ legs (top-most)
    sub = defaultdict(F)
    for i in ids:
        s = par[i]
        if s is not None and aur.get(s) and aur[i]: sub[s] += gbv[i]   # sponsor == placement in N-light
    w, pathA, pathB = {}, {}, {}
    for i in ids:
        if aur[i]:
            pathA[i] = gbv[i] - sub[i] >= PATH_A
            legs_b = sum(1 for k in kids[i] if elig[k] and rk[k] >= R1 and members[k].get("qlm", 0) >= 6)
            pathB[i] = legs_b >= 2
            n = int(pathA[i]) + int(pathB[i])
            w[i] = WEIGHT["II"] if n == 0 else (WEIGHT["III1"] if n == 1 else WEIGHT["III2"])
            if n: atier[i] = "III"
        else:
            w[i] = F(0)
    na, leg = {}, {}
    for u in order:
        p = par[u]
        if p is None: na[u] = None; leg[u] = None
        elif aur[p]: na[u] = p; leg[u] = u
        else: na[u] = na[p]; leg[u] = leg[p]
    A = [i for i in ids if aur[i]]
    total_bv = sum(obv.values()) if company_bv is None else F(company_bv)
    pts = {i: w[i] * min(ql[i], QL_CAP) * pv[i] / 100 for i in A}
    Sp = sum(pts.values())
    Lbase = {i: (sat(STEWARD * total_bv * pts[i] / Sp) if Sp else F(0)) for i in A}
    genc = {i: [0] * (GENS + 1) for i in A}; legs = {i: set() for i in A}; chains = {}
    for j in A:
        a, k, ch = na[j], 1, []
        while a is not None and k <= GENS:
            genc[a][k] += 1; ch.append(a)
            if k == 1: legs[a].add(leg[j])
            a = na[a]; k += 1
        chains[j] = ch
    cum = {i: [sum(genc[i][1:k + 1]) for k in range(GENS + 1)] for i in A}
    if unlock == "pow2":
        unl = lambda a, k: len(legs[a]) >= 2 and cum[a][k] >= 2 ** k
    else:
        qv = {}
        for a in A:
            qls = [q for q in kids[a] if elig[q] and rk[q] >= R1]   # sponsored QL legs (front line = top-most)
            qv[a] = [gbv[q] for q in qls]
        xk = lambda k: 1_200_000 * 2 ** k
        unl = lambda a, k: len(qv[a]) >= 2 and sum(min(v, F(xk(k), 2)) for v in qv[a]) >= xk(k)
    Lgen = {i: F(0) for i in A}
    for j in A:
        for k, a in enumerate(chains[j], start=1):
            if unl(a, k): Lgen[a] += sat(GEN * pgv[j])    # floored per contribution (as pool19_engine)
    Lraw = {i: Lbase[i] + Lgen[i] for i in A}
    L, l_excess = l_cap(Lraw, pts)
    Dc, Oc, cut = {}, {}, {}
    for i in ids:
        Dc[i], Oc[i], cut[i] = total_cap(D[i], O[i], L.get(i, F(0)))
    rows = {i: dict(tier=tier[i], obv=obv[i], pv=pv[i], gbv=gbv[i], rank=None if rk[i] is None else RANKS[rk[i]][0],
                    pct=None if rk[i] is None else RANKS[rk[i]][1], elig=elig[i], breakaway=isr3[i] and hasup[i],
                    D=Dc[i], O=Oc[i], Lbase=Lbase.get(i, F(0)), Lgen=Lgen.get(i, F(0)), L=L.get(i, F(0)),
                    ql=ql[i], aurum=atier[i], weight=w[i], pts=pts.get(i, F(0)), pgv=pgv[i],
                    pathA_vol=gbv[i] - sub[i], total=Dc[i] + Oc[i] + L.get(i, F(0)), cap_cut=cut[i]) for i in ids}
    DO = sum(Dc.values()) + sum(Oc.values()); Lt = sum(L.values())
    company = dict(total_bv=total_bv, DO=DO, L=Lt, pool=DO + Lt)
    assert_pool(company)
    return rows, company

def assert_pool(c):
    """LOCKS §37: D+O <= 15%, L <= 4%, pool <= 19% of BV."""
    tb = c["total_bv"]
    assert c["DO"] <= F(15, 100) * tb, c
    assert c["L"] <= F(4, 100) * tb, c
    assert c["pool"] <= F(19, 100) * tb, c

def l_cap(Lraw, pts, cap=L_CAP):
    """L cap per person; excess re-shared by points among uncapped Aurum; remainder -> company."""
    L = dict(Lraw); ex = F(0)
    for i in L:
        if L[i] > cap: ex += L[i] - cap; L[i] = F(cap)
    tot = ex; capped = {i for i in L if L[i] >= cap}
    while ex > 0:
        U = [i for i in L if i not in capped and pts[i] > 0]; W = sum(pts[i] for i in U)
        if W == 0: break
        new_ex = F(0)
        for i in U:
            add = sat(ex * pts[i] / W)
            if L[i] + add >= cap:
                new_ex += L[i] + add - cap; L[i] = F(cap); capped.add(i)
            else:
                L[i] += add
        if new_ex == ex: break
        ex = new_ex
    return L, tot

def total_cap(D, O, L, cap=TOTAL_CAP):
    """฿2M per person: cut D first, then override; L already <= 1.5M. Excess -> company."""
    over = D + O + L - cap
    if over <= 0: return D, O, F(0)
    cd = min(D, over); D -= cd; over -= cd
    co = min(O, over); O -= co; over -= co
    assert over <= 0
    return D, O, cd + co

def clawback(paid, recomputed):
    """PROPOSAL (REPORT10 draft): clawback_i = max(0, paid_i - recomputed_i)."""
    return {i: max(F(0), paid[i] - recomputed.get(i, F(0))) for i in paid}

# ---------------------------------------------------------------- helpers for exercises
results = []
def check(ex, label, got, want):
    got, want = F(got) if not isinstance(got, (str, bool, type(None))) else got, \
                F(want) if not isinstance(want, (str, bool, type(None))) else want
    ok = got == want
    results.append((ex, label, ok))
    print(f"  [{'OK ' if ok else 'BAD'}] Ex{ex} {label}: got {got if isinstance(got,(str,bool,type(None))) else fmt(got)}"
          f" want {want if isinstance(want,(str,bool,type(None))) else fmt(want)}")

def BO(bv, sponsor=None, **kw): return dict(tier="BO", bv=bv, sponsor=sponsor, **kw)
def MEM(bv, sponsor=None, **kw): return dict(tier="MEMBER", bv=bv, sponsor=sponsor, **kw)
def NONE(bv, sponsor=None, **kw): return dict(tier="NONE", bv=bv, sponsor=sponsor, **kw)
ALL = [1] * 11   # 11 earlier months all counted R3 (Aurum history)

def main():
    cat = load_catalog()
    print(f"catalog: {len(cat)} SKUs, fixed D10 BV per SKU")

    print("Ex1 D10 BV from real SKUs")
    exp = {"NL-ACC-001": 517, "NL-ACC-033": 65, "NL-ACC-010": 37,
           "NL-FNB-024": 0, "NL-FNB-011": 550, "NL-FNB-001": 15}
    for s, bv in exp.items():
        check(1, f"{s} BV", cat[s]["bv"], bv)
    basket = {"NL-ACC-001": 1, "NL-ACC-033": 1, "NL-ACC-010": 2, "NL-FNB-024": 3, "NL-FNB-011": 1}
    check(1, "basket BV", sum(cat[s]["bv"] * q for s, q in basket.items()), 1206)
    check(1, "basket PV", sum(cat[s]["pv"] * q for s, q in basket.items()), F(1206, 10))

    print("Ex2 discount does not change BV")
    cart = {"NL-FNB-011": 2, "NL-ACC-001": 1, "NL-FNB-015": 2, "NL-FNB-021": 1}
    want_paid = {"BO": F(160325, 100), "MEMBER": F(165825, 100), "NONE": F(1839)}
    for t in ("BO", "MEMBER", "NONE"):
        lines = [price_line(cat[s], t, q) for s, q in cart.items()]
        check(2, f"{t} paid", sum(l["total"] for l in lines), want_paid[t])
        check(2, f"{t} BV", sum(l["bv"] for l in lines), 1617)
    check(2, "BO brownie unit", price_line(cat["NL-FNB-011"], "BO", 1)["unit"], F(4675, 10))
    check(2, "MEMBER brownie unit", price_line(cat["NL-FNB-011"], "MEMBER", 1)["unit"], 495)
    check(2, "BO pringles unit", price_line(cat["NL-FNB-021"], "BO", 1)["unit"], F(3325, 100))
    check(2, "BO lays disc", price_line(cat["NL-FNB-015"], "BO", 1)["disc"], 0)

    print("Ex3 earn gate + PV gate caps rank")
    r, _ = close({"P1": BO(940)}); check(3, "P1 elig", r["P1"]["elig"], False); check(3, "P1 D", r["P1"]["D"], 0)
    r, _ = close({"P2": BO(1000)}); check(3, "P2 rank", r["P2"]["rank"], "Nigredo 0"); check(3, "P2 D", r["P2"]["D"], 30)
    r, _ = close({"P3": BO(2000), "c": MEM(498_000, "P3")})
    check(3, "P3 rank", r["P3"]["rank"], "Nigredo 1"); check(3, "P3 D", r["P3"]["D"], 20_000)
    r, _ = close({"P3": BO(3000), "c": MEM(498_000, "P3")})
    check(3, "P3' rank", r["P3"]["rank"], "Citrinitas 2"); check(3, "P3' D", r["P3"]["D"], 55_110)

    print("Ex4 two levels")
    m4 = {"A": BO(3500), "B": BO(3000, "A"), "cB": MEM(15_000, "B")}
    r, c = close(m4)
    check(4, "B rank", r["B"]["rank"], "Nigredo 3"); check(4, "A rank", r["A"]["rank"], "Albedo 1")
    check(4, "B D", r["B"]["D"], 1080); check(4, "A D", r["A"]["D"], 425); check(4, "total", c["DO"], 1505)

    print("Ex5 four levels same line")
    m5 = {"A": BO(4000), "cA": MEM(140_000, "A"), "B": BO(3000, "A"), "cB": MEM(33_000, "B"),
          "C": BO(3000, "B"), "cC": MEM(5_000, "C"), "D": BO(1000, "C")}
    r, c = close(m5)
    for k, rk_, d in (("D", "Nigredo 0", 30), ("C", "Nigredo 3", 510), ("B", "Albedo 2", 3060), ("A", "Citrinitas 1", 15300)):
        check(5, f"{k} rank", r[k]["rank"], rk_); check(5, f"{k} D", r[k]["D"], d)
    check(5, "A gbv", r["A"]["gbv"], 189_000); check(5, "line total", c["DO"], 18_900)

    print("Ex6 downline outranks upline")
    m6 = {"A": BO(2000), "cA": MEM(6000, "A"), "B": BO(3000, "A"), "cB": MEM(18_000, "B")}
    r, c = close(m6)
    check(6, "A rank", r["A"]["rank"], "Nigredo 1"); check(6, "B rank", r["B"]["rank"], "Albedo 1")
    check(6, "B D", r["B"]["D"], 1470); check(6, "A D", r["A"]["D"], 320); check(6, "total", c["DO"], 1790)
    check(6, "company keeps", F(7, 100) * c["total_bv"] - c["DO"], 240)

    print("Ex7 personal PV failure -> roll-up")
    m7 = {"A": BO(3500), "cA": MEM(50_000, "A"), "B": BO(900, "A"), "cB": MEM(30_000, "B"),
          "C": BO(3000, "B"), "cC": MEM(6000, "C")}
    r, c = close(m7)
    check(7, "B elig", r["B"]["elig"], False); check(7, "B gbv", r["B"]["gbv"], 39_900)
    check(7, "A gbv", r["A"]["gbv"], 93_400); check(7, "A rank", r["A"]["rank"], "Albedo 3")
    check(7, "C D", r["C"]["D"], 540); check(7, "B D", r["B"]["D"], 0); check(7, "A D", r["A"]["D"], 7866)
    check(7, "total", c["DO"], 8406)

    print("Ex8 dual membership")
    m8 = {"A": BO(3000), "M": MEM(8000, "A"), "N": NONE(1000, "M"), "C": BO(3000, "M"), "X": NONE(2000, "A")}
    r, c = close(m8)
    check(8, "A gbv", r["A"]["gbv"], 14_000); check(8, "A rank", r["A"]["rank"], "Nigredo 3")
    check(8, "C rank", r["C"]["rank"], "Nigredo 2"); check(8, "C D", r["C"]["D"], 150)
    check(8, "A D", r["A"]["D"], 690); check(8, "M D", r["M"]["D"], 0); check(8, "M rank", r["M"]["rank"], None)
    check(8, "pool base", c["total_bv"], 14_000)

    print("Ex9 simulation-only lines excluded")
    cart = {"NL-FNB-011": 2, "NL-ACC-001": 1, "NL-ACC-039": 1}
    real = [price_line(cat[s], "BO", q) for s, q in cart.items()]
    sim = [price_line(cat["NL-SIM-001"], "BO", 4)]
    rbv = sum(l["bv"] for l in real); sbv = sum(l["bv"] for l in sim)
    check(9, "real BV", rbv, 1867); check(9, "sim BV", sbv, 2200)
    check(9, "Sale.pvEarned (incl sim)", sum(l["pv"] for l in real + sim), F(4067, 10))
    check(9, "real PV", sum(l["pv"] for l in real), F(1867, 10))
    r, _ = close({"S": BO(rbv), "c": MEM(7133, "S")})
    check(9, "S rank (real)", r["S"]["rank"], "Nigredo 1"); check(9, "S D (real)", r["S"]["D"], 360)
    r, _ = close({"S": BO(rbv + sbv), "c": MEM(7133, "S")})
    check(9, "S rank (WRONG, sim counted)", r["S"]["rank"], "Nigredo 3"); check(9, "S D (WRONG)", r["S"]["D"], 672)

    print("Ex10 founder R3, no breakaway")
    m10 = {"X": BO(5000), "cX": MEM(95_000, "X"), "Y": BO(5000, "X"), "cY": MEM(1_595_000, "Y"),
           "Z": BO(5000, "X"), "cZ": MEM(895_000, "Z")}
    r, c = close(m10)
    check(10, "X rank", r["X"]["rank"], "Rubedo 3"); check(10, "Y rank", r["Y"]["rank"], "Rubedo 2")
    check(10, "Z rank", r["Z"]["rank"], "Rubedo 1"); check(10, "X breakaway", r["X"]["breakaway"], False)
    check(10, "Y D", r["Y"]["D"], 224_000); check(10, "Z D", r["Z"]["D"], 117_000); check(10, "X D", r["X"]["D"], 49_000)
    check(10, "total", c["DO"], 390_000)

    print("Ex11 soft breakaway + 0.5% override")
    m11 = dict(m10); m11["X"] = BO(5000, "F"); m11["F"] = BO(5000); m11["cF"] = MEM(2_395_000, "F")
    m11 = {"F": m11.pop("F"), **m11}
    r, c = close(m11)
    check(11, "F rank", r["F"]["rank"], "Rubedo 3"); check(11, "X breakaway", r["X"]["breakaway"], True)
    check(11, "X D", r["X"]["D"], 36_000); check(11, "F O", r["F"]["O"], 13_000); check(11, "F D", r["F"]["D"], 360_000)
    check(11, "Y D", r["Y"]["D"], 224_000); check(11, "Z D", r["Z"]["D"], 117_000)
    check(11, "leg total", r["X"]["D"] + r["Y"]["D"] + r["Z"]["D"] + r["F"]["O"], 390_000)
    check(11, "company D+O", c["DO"], 750_000); check(11, "total BV", c["total_bv"], 5_000_000)

    print("Ex12 R3 not qualified -> rolls up")
    m12 = dict(m11); m12["X"] = BO(2500, "F"); m12["cX"] = MEM(97_500, "X")
    r, c = close(m12)
    check(12, "X rank", r["X"]["rank"], "Nigredo 1"); check(12, "X breakaway", r["X"]["breakaway"], False)
    check(12, "X D", r["X"]["D"], 4000); check(12, "F D", r["F"]["D"], 405_000); check(12, "F O", r["F"]["O"], 0)
    check(12, "company D+O", c["DO"], 750_000)

    print("Ex13 nested R3, one-generation override")
    m13 = {"F": BO(5000), "cF": MEM(2_395_000, "F"), "X": BO(5000, "F"), "cX": MEM(2_395_000, "X"),
           "W": BO(5000, "X"), "cW": MEM(2_395_000, "W")}
    r, c = close(m13)
    check(13, "W D", r["W"]["D"], 348_000); check(13, "X D", r["X"]["D"], 348_000); check(13, "X O", r["X"]["O"], 12_000)
    check(13, "F D", r["F"]["D"], 360_000); check(13, "F O", r["F"]["O"], 12_000); check(13, "W O", r["W"]["O"], 0)
    check(13, "company D+O", c["DO"], 1_080_000)

    print("Ex14 Aurum classification")
    def one(bv, hist, extra=None):
        m = {"K": BO(bv, hist=hist), "cK": MEM(2_400_000 - bv, "K")}
        if extra: m.update(extra)
        return close(m)[0]["K"]
    h4 = [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0]            # 3 earlier + now = 4, no run of 3
    k1 = one(4500, h4); check(14, "K1 tier", k1["aurum"], "I"); check(14, "K1 L-eligible", k1["weight"], 0)
    h7 = [0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1]            # 6 earlier, runs of 3 -> + now = 7
    k2 = one(4500, h7); check(14, "K2 pathA vol", k2["pathA_vol"], 2_400_000)
    check(14, "K2 tier (path A automatic)", k2["aurum"], "III"); check(14, "K2 weight", k2["weight"], F(5, 4))
    k3 = one(3800, h7); check(14, "K3 tier (PV 380)", k3["aurum"], "I"); check(14, "K3 weight", k3["weight"], 0)
    check(14, "K3 still R3 D-rank", k3["rank"], "Rubedo 3")
    # K4: Aurum II with a personally sponsored Aurum II leg; path A volume = gbv - leg gbv
    ext = {"L1": BO(5000, "K", hist=ALL), "cL1": MEM(2_845_000, "L1")}
    m = {"K": BO(4500, hist=h7), "cK": MEM(145_500, "K"), **ext}
    k4 = close(m)[0]["K"]
    check(14, "K4 gbv", k4["gbv"], 3_000_000); check(14, "K4 pathA vol", k4["pathA_vol"], 150_000)
    check(14, "K4 tier", k4["aurum"], "III"); check(14, "K4 weight", k4["weight"], F(5, 4))
    m = {"K": BO(4500, hist=h7), "cK": MEM(145_500, "K"), **ext,
         "Q1": BO(5000, "K", qlm=7), "cQ1": MEM(895_000, "Q1"), "Q2": BO(5000, "K", qlm=6), "cQ2": MEM(895_000, "Q2")}
    k5 = close(m)[0]["K"]
    check(14, "K5 tier", k5["aurum"], "III"); check(14, "K5 weight", k5["weight"], F(3, 2))
    m = {"K": BO(4500, hist=h7), "cK": MEM(105_500, "K"), **ext}
    k6 = close(m)[0]["K"]
    check(14, "K6 gbv", k6["gbv"], 2_960_000); check(14, "K6 pathA vol", k6["pathA_vol"], 110_000)
    check(14, "K6 QL", k6["ql"], 1)
    check(14, "K6 tier", k6["aurum"], "II"); check(14, "K6 weight", k6["weight"], 1)

    print("Ex15 Steward base 0.40% by points (QL cap 6)")
    tb = 10_000_000
    pts = {"P": 1 * 2 * F(500, 100), "Q": F(5, 4) * min(8, 6) * F(400, 100), "R": F(3, 2) * 3 * F(1000, 100),
           "S": 1 * 0 * F(600, 100)}
    check(15, "P pts", pts["P"], 10); check(15, "Q pts", pts["Q"], 30); check(15, "R pts", pts["R"], 45)
    check(15, "S pts", pts["S"], 0)
    Sp = sum(pts.values()); base = {i: sat(STEWARD * tb * pts[i] / Sp) for i in pts}
    check(15, "P base", base["P"], F(470588, 100)); check(15, "Q base", base["Q"], F(1411764, 100))
    check(15, "R base", base["R"], F(2117647, 100)); check(15, "dust", STEWARD * tb - sum(base.values()), F(1, 100))
    # same via the engine (points computed from tree: QL counted from sponsored R1+ legs)
    m = {"R": BO(10_000, hist=ALL), "cR": MEM(2_390_000, "R")}
    for q in range(3):
        m[f"r{q}"] = BO(5000, "R", qlm=6); m[f"cr{q}"] = MEM(895_000, f"r{q}")
    rr = close(m)[0]["R"]
    check(15, "engine R QL", rr["ql"], 3); check(15, "engine R weight", rr["weight"], F(3, 2))
    check(15, "engine R pts", rr["pts"], 45)

    print("Ex16 GO-12 generation unlock: volB (locked 2026-12-09) vs pow2 (rejected reference)")
    m16 = {"A": BO(5000, hist=ALL), "cA": MEM(2_395_000, "A"),
           "B": BO(5000, "A", hist=ALL), "cB": MEM(2_395_000, "B"),
           "D": BO(5000, "B", hist=ALL), "cD": MEM(2_395_000, "D"),
           "C": BO(5000, "A", hist=ALL), "cC": MEM(2_395_000, "C")}
    for rule, gen_a in (("pow2", 14_400), ("volB", 21_600)):
        r, c = close(m16, unlock=rule)
        for k in "ABCD": check(16, f"{rule} {k} Aurum II+", r[k]["weight"] > 0, True)
        check(16, f"{rule} A gbv", r["A"]["gbv"], 9_600_000); check(16, f"{rule} A pgv", r["A"]["pgv"], 2_400_000)
        check(16, f"{rule} B pgv", r["B"]["pgv"], 2_400_000)
        check(16, f"{rule} A Lgen", r["A"]["Lgen"], gen_a); check(16, f"{rule} B Lgen", r["B"]["Lgen"], 0)
        check(16, f"{rule} L <= 4%", c["L"] <= F(4, 100) * c["total_bv"], True)

    print("Ex17 L cap 1.5M re-share")
    L, ex = l_cap({"A": F(2_400_000), "B": F(1_200_000), "C": F(400_000)}, {"A": 60, "B": 30, "C": 10})
    check(17, "excess", ex, 900_000); check(17, "A", L["A"], 1_500_000); check(17, "B", L["B"], 1_500_000)
    check(17, "C", L["C"], 1_000_000); check(17, "sum", sum(L.values()), 4_000_000)
    L, ex = l_cap({"A": F(2_400_000), "B": F(1_450_000)}, {"A": 60, "B": 30})
    check(17, "b: B", L["B"], 1_500_000); check(17, "b: to company", 2_400_000 + 1_450_000 - sum(L.values()), 850_000)

    print("Ex18 ฿2M total cap")
    d, o, cut = total_cap(F(1_700_000), F(150_000), F(400_000))
    check(18, "a D", d, 1_450_000); check(18, "a O", o, 150_000); check(18, "a cut", cut, 250_000)
    d, o, cut = total_cap(F(300_000), F(700_000), F(1_500_000))
    check(18, "b D", d, 0); check(18, "b O", o, 500_000); check(18, "b cut", cut, 500_000)
    check(18, "b total", d + o + 1_500_000, 2_000_000)

    print("Ex19 returns (PROPOSAL)")
    r_orig, _ = close(m4)
    m19 = dict(m4); m19["cB"] = MEM(9_000, "B")
    r_new, c_new = close(m19)
    check(19, "a B rank", r_new["B"]["rank"], "Nigredo 3"); check(19, "a A rank", r_new["A"]["rank"], "Nigredo 3")
    check(19, "a B D", r_new["B"]["D"], 720); check(19, "a A D", r_new["A"]["D"], 210); check(19, "a total", c_new["DO"], 930)
    paid = {k: r_orig[k]["total"] for k in ("A", "B")}
    cb = clawback(paid, {k: r_new[k]["total"] for k in ("A", "B")})
    check(19, "b claw A", cb["A"], 215); check(19, "b claw B", cb["B"], 360)
    nxt = {"A": F(150), "B": F(1000)}
    net = {k: max(F(0), nxt[k] - cb[k]) for k in nxt}; carry = {k: min(F(0), nxt[k] - cb[k]) for k in nxt}
    check(19, "b net A", net["A"], 0); check(19, "b carry A", carry["A"], -65)
    check(19, "b net B", net["B"], 640); check(19, "b carry B", carry["B"], 0)

    print("Ex20 19% pool assertion on a mini network")
    m20 = dict(m11); m20["F"] = BO(5000, hist=ALL)
    r, c = close(m20)
    check(20, "F Aurum", r["F"]["aurum"], "III"); check(20, "F QL", r["F"]["ql"], 1)
    check(20, "F pts", r["F"]["pts"], F(25, 4))
    check(20, "X Aurum (no history)", r["X"]["aurum"], "")
    check(20, "F L", r["F"]["L"], 20_000); check(20, "D+O", c["DO"], 750_000); check(20, "L", c["L"], 20_000)
    check(20, "pool", c["pool"], 770_000); check(20, "pool %BV", c["pool"] / c["total_bv"] * 100, F(154, 10))
    check(20, "F total", r["F"]["total"], 393_000)

    bad = [x for x in results if not x[2]]
    print(f"\n{len(results)} checks, {len(bad)} failed, exercises covered: {len({x[0] for x in results})}")
    if bad:
        for b in bad: print("FAILED:", b)
        raise SystemExit(1)
    print("ALL CHECKS PASSED")

def cross_validate(n_trees=40, seed=7):
    """Compare this engine with the reference calculator pool19_engine.py on random all-BO trees
    (sponsor == placement). Skipped if that file is not present (e.g. in the n-light repo)."""
    import random, sys
    sys.path.insert(0, os.environ.get("POOL19_DIR", "."))
    try:
        import pool19_engine as P
    except Exception:
        print("cross-validation skipped (pool19_engine.py not found)"); return
    rnd = random.Random(seed); n_cmp = 0
    for t in range(n_trees):
        n = rnd.randint(30, 250); scale = rnd.choice([1, 20, 200, 2000])
        unlock = rnd.choice(["pow2", "volB"])
        mine, prod, own, hist = {}, {}, {}, {}
        win = P.window_cycles("2026-12", "rolling12")
        for i in range(n):
            s_ = None if i == 0 else f"m{rnd.randrange(max(1, i - 40), i) if i > 1 else 0}"
            bv = rnd.choice([0, 500, 940, 1000, 1450, 3000, 3500, 4000, 5000, 9000]) * rnd.choice([1, 1, scale])
            hb = [rnd.random() < 0.7 for _ in range(11)]; qb = [rnd.random() < 0.6 for _ in range(11)]
            act = rnd.random() > 0.1
            mine[f"m{i}"] = dict(tier="BO", sponsor=s_, bv=bv, active=act, hist=[int(b) for b in hb], qlm=sum(qb) + 1)
            prod[f"m{i}"] = dict(sponsor=s_, placement=s_, active=act)
            own[f"m{i}"] = bv * 100
            hist[f"m{i}"] = {c: (0, int(hb[k]), int(qb[k])) for k, c in enumerate(win[:-1])}
        r1, c1 = close(mine, unlock=unlock)
        r2, c2 = P.compute(prod, own, "2026-12", hist, "rolling12", cfg=P.make_cfg(unlock=unlock))
        for i in mine:
            for a, b in (("D", "D"), ("O", "O"), ("L", "L"), ("Lbase", "L_base"), ("Lgen", "L_gen")):
                assert r1[i][a] * 100 == r2[i][b], (t, i, a, r1[i][a], r2[i][b] / 100)
            assert (r1[i]["aurum"] or "") == r2[i]["aurum_tier"], (t, i, r1[i]["aurum"], r2[i]["aurum_tier"])
            n_cmp += 1
    print(f"cross-validation vs pool19_engine.py: {n_trees} random trees, {n_cmp} members, D/O/L/L_base/L_gen/Aurum tier identical")

if __name__ == "__main__":
    main()
    cross_validate()
