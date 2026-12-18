#!/usr/bin/env python3
"""N-light Comp Plan 70:30 (Spec v1, 10 Dec 2026) — monthly network simulation. 

Adds to the locked plan (D10 BV, D 3-15% path-max + soft breakaway 14.5% / 0.5% override, D+O <= 15%,
GO-12 volB L <= 4%, L cap 1.5M re-shared, total cap 2M, Aurum rolling 12m) the spec's new rules:
  * PCV = own BV + customer BV (NONE / MEMBER customers attributed to a BO); Personal PV = PCV / 10
  * Retail Ratio (customer BV / PCV) and Active Retail Customers (unique, paid >= 300 THB / month) minimums per rank
    gate TEAM income only (team D, override, L). PVB (= D%(rank) x PCV) and Retail still pay (needs Active, PV >= 95)
  * max-leg % of the GBV threshold (70/60/50) and leg-rank requirements for C3+
  * Retail margin = list x max(0, min(15%, boCap) - custDisc), custDisc = 0 (NONE) / min(10%, memCap) (MEMBER), outside pool
  * ProductShare = (Retail + PVB) / all bonuses
Prices / BV / caps: per-SKU rows of d10_catalog_public.csv (list price, fixed D10 BV, discount caps).
Variant 'v21' (Spec v2.1, 10 Dec 2026): D19 integer BV + floor(30% x PCV_raw) customer cap (single pass);
D3 QL counts only when teamOk; D12 Aurum month = R3 + teamOk, pool base = attributed PCV; D2/D17 attribution
and walk-ins (default shares 0 = as v2); money floored to satang per person per line.
Period (locked 10 Dec 2026): LOCKS cycle 26th -> 25th, paid by the 27th (period_rule='locks_26_25', default);
Aurum window = store FY ending 25 Dec (aurum_window='store_fy', default; 'rolling12' kept for comparison).
Variant 'v212' (Spec v2.1.2, 11 Dec 2026, D17 'E2'): store-POS channel = store_share of customer bills; only identified MEMBERs
(store_ident_share) count: Customer BV to the sponsor BO, zero retail margin, ARC counts (assumption); others -> nobody.
Founder accounts (node 0 in the sim = the designated owner admin account) are reported with/without (ps_exroot, founder_share).
Money in float THB (sim, not a ledger); v21 output is floored to satang. Golden reference (integer): golden_engine.py. Rank / D engine validated against go12_sim.soft_ba (itself validated
against pool19_engine) with the new gates switched off:  python comp7030_sim.py validate
"""
from __future__ import annotations
import sys, os, json, csv, time, itertools
import numpy as np
from numba import njit

HERE = os.path.dirname(os.path.abspath(__file__))
PRICES = os.environ.get("D10_PRICES", os.path.join(HERE, "d10_catalog_public.csv"))   # public catalogue: list price, fixed D10 BV, discount caps

# ---------------------------------------------------------------- rank table (spec section 1)
THR = np.array([0, 1000, 3000, 9000, 21000, 45000, 93000, 189000, 381000, 600000, 900000, 1500000, 2400000], np.float64)
GATEPV = np.array([95, 145] + [300] * 11, np.float64)
DPCT = np.arange(3, 16, dtype=np.int64)              # percent
RR_MIN = np.array([0, .30, .40, .50, .50, .50, .50, .50, .50, .50, .50, .50, .50])
ARC_MIN = np.array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 15], np.int64)
LEGPCT = np.array([0, 0, 0, 0, .70, .70, .70, .60, .60, .60, .50, .50, .50])   # 0 = no leg cap
LEGN = np.array([0] * 9 + [2, 2, 2, 3], np.int64)
LEGRK = np.array([0] * 9 + [4, 6, 7, 7], np.int64)    # C3: 2 legs >= A1; R1: 2 >= A3; R2: 2 >= C1; R3: 3 >= C1
R1, R3 = 10, 12
LCAP, TCAP = 1_500_000.0, 2_000_000.0

def variant(name="spec"):
    """Rank-table variants. 'spec' = Spec v1 as written. Others are TESTED proposals, never silent changes."""
    v = dict(name=name, thr=THR.copy(), gate=GATEPV.copy(), rr=RR_MIN.copy(), arc=ARC_MIN.copy(), legpct=LEGPCT.copy(),
             legn=LEGN.copy(), legrk=LEGRK.copy(), gates_on=True, forfeit=False, custcap=0.0,
             int_bv=False, ql_teamok=False, aurum_teamok=False, satang=False, period_rule="locks_26_25",
             aurum_window="rolling12", store_share=0.0, store_ident_share=0.8,
             unattr_none_share=0.0)
    if name.endswith("+F"):          # withheld team gap -> company instead of compressing upward
        v["forfeit"] = True; name = name[:-2]
    if name == "nogate":            # counterfactual: RR/ARC switched off (everything else = spec)
        v["gates_on"] = False
    elif name == "noleg":           # counterfactual: no leg caps / leg-rank requirements
        v["legpct"][:] = 0; v["legn"][:] = 0
    elif name == "lockonly":        # old locked plan: no RR/ARC, no leg rules (PCV still counts)
        v["gates_on"] = False; v["legpct"][:] = 0; v["legn"][:] = 0
    elif name == "T1":              # tuned 1: softer ARC ladder (cap at 8), RR 40% for N3+
        v["arc"] = np.array([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8], np.int64)
        v["rr"] = np.array([0, .25, .30, .40, .40, .40, .40, .40, .40, .40, .40, .40, .40])
    elif name == "T2":              # tuned 2: T1 + PV gate 200 for N2..R3 (sell-side friendly, D10 BV ~27% of list)
        v["arc"] = np.array([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8], np.int64)
        v["rr"] = np.array([0, .25, .30, .40, .40, .40, .40, .40, .40, .40, .40, .40, .40])
        v["gate"] = np.array([95, 145] + [200] * 11, np.float64)
    elif name.startswith("v2") and not name.startswith("v21"):
        # Spec v2 (10 Dec 2026): +F, customer cap, ARC ladder ending 8/9/10 at R1-R3 (monotone below)
        v["forfeit"] = True; v["custcap"] = 0.30
        v["arc"] = np.array([1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10], np.int64)
        if name == "v2_arc888":   v["arc"] = np.array([1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 8, 8], np.int64)
        elif name == "v2_arc10":  v["arc"] = np.array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10], np.int64)
        elif name == "v2_arcv1":  v["arc"] = ARC_MIN.copy()                     # v1 ladder with v2 F + cap
        elif name == "v2_rr40":   v["rr"] = np.array([0, .30, .40, .40, .40, .40, .40, .40, .40, .40, .40, .40, .40])
        elif name == "v2_nocap":  v["custcap"] = 0.0
        elif name.startswith("v2_cap"): v["custcap"] = float(name[6:]) / 100
        elif name != "v2": raise ValueError(name)
        v["name"] = name
        return v
    elif name.startswith("v21"):
        # Spec v2.1 (10 Dec 2026): v2 rules + D19 int BV floor cap, D3 QL needs teamOk, D12 Aurum month needs teamOk,
        # D12 pool base = attributed PCV, D2/D17 attribution / walk-ins, satang money,
        # period = LOCKS 26->25 cycle paid by 27th, Aurum window = store FY ending 25 Dec (locked 10 Dec 2026)
        v["forfeit"] = True; v["custcap"] = 0.30
        v["arc"] = np.array([1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10], np.int64)
        v.update(int_bv=True, ql_teamok=True, aurum_teamok=True, satang=True, period_rule="locks_26_25",
                 aurum_window="store_fy", store_share=0.0, store_ident_share=0.8,
                 unattr_none_share=0.0)
        if name == "v21_intonly":      # v2 + integer BV floor cap only
            v.update(ql_teamok=False, aurum_teamok=False)
        elif name == "v21_rolling":    # v2.1 but Aurum window = rolling 12 (comparison only)
            v["aurum_window"] = "rolling12"
        elif name.startswith("v212") or name.startswith("v213"):
            # Spec v2.1.2 (11 Dec 2026) D17 "E2": store-POS customer bills. store_share = share of customer bills made in store;
            # of those only MEMBERs who identify themselves (own QR / phone OTP) count, share store_ident_share of member bills:
            # identified MEMBER -> Customer BV to the sponsor (every sim node is a BO), NO retail margin, ARC still counts.
            # NONE (non-member) or unidentified bills in store -> nobody. 'tag without OTP -> Own BV' no longer exists.
            v.update(store_share=0.30, store_ident_share=0.80)
            if name == "v212_store0":          # no store channel (must reproduce v21 = v2.1.1)
                v.update(store_share=0.0)
            elif name == "v212_store10":
                v.update(store_share=0.10)
            elif name == "v212_store60":
                v.update(store_share=0.60)
            elif name == "v212_store60_id100":
                v.update(store_share=0.60, store_ident_share=1.0)
            elif name == "v212_store60_id50":
                v.update(store_share=0.60, store_ident_share=0.5)
            elif name == "v213_id70":          # [v2.1.3] QR only: store 30% of customer bills, 70% of member store bills identified
                v.update(store_share=0.30, store_ident_share=0.70)
            elif name == "v213_id60":          # [v2.1.3] QR only: store 30%, identified 60%
                v.update(store_share=0.30, store_ident_share=0.60)
            elif name == "v213_id50":          # [v2.1.3] QR only: store 30%, identified 50%
                v.update(store_share=0.30, store_ident_share=0.50)
            elif name != "v212": raise ValueError(name)
        elif name != "v21": raise ValueError(name)
        v["name"] = name
        return v
    elif name != "spec":
        raise ValueError(name)
    v["name"] = name + ("+F" if v["forfeit"] else "")
    return v

# ---------------------------------------------------------------- catalogue and basket library
def load_catalog():
    rows = [x for x in csv.DictReader(open(PRICES, encoding="utf-8-sig")) if x["active"].upper() == "TRUE"]
    out = []
    for x in rows:
        out.append(dict(sku=x["sku"], list=float(x["new_price"]), bv=float(x["d10_bv"]),
                        mem=float(x["member_cap_pct"]) / 100, bo=float(x["bo_cap_pct"]) / 100))
    return out

def basket_library(rng, n=6000):
    """Random baskets: SKUs drawn uniformly (cheap items < 100 THB x1-6), filled to a random list target.
    Per basket we keep ratios per THB of list: bv, boDisc (BO buys at boCap), memDisc, retail NONE, retail MEMBER."""
    cat = load_catalog()
    lib = np.zeros((n, 6))
    for b in range(n):
        target = float(np.exp(rng.uniform(np.log(300), np.log(10000))))
        tot = np.zeros(7)
        while tot[0] < target:
            c = cat[rng.integers(len(cat))]
            q = int(rng.integers(1, 7)) if c["list"] < 100 else 1
            L = c["list"] * q
            bo = min(0.15, c["bo"]); md = min(0.10, c["mem"])
            tot += np.array([L, c["bv"] * q, 0.0, L * bo, L * md, L * bo, L * max(0.0, bo - md)])
        lib[b] = tot[1:] / tot[0]
    return lib   # columns: bv, unused (0), boDisc, memDisc, retNONE, retMEM  (all per THB of list)

# ---------------------------------------------------------------- numba core
@njit(cache=True)
def rank_stage(n, parent, kidptr, kids, pcv, cbv, arc, thr, gate, rrmin, arcmin, legpct, legn, legrk, gates_on,
               gbv, rk, maxr, teamok, isr3, hasup):
    for i in range(n): gbv[i] = pcv[i]
    for i in range(n - 1, 0, -1):
        p = parent[i]
        if p >= 0: gbv[p] += gbv[i]
    for i in range(n - 1, -1, -1):
        r = -1
        pv = pcv[i] / 10.0
        for j in range(12, -1, -1):
            if pv < gate[j]: continue
            cnt = pcv[i]
            capv = legpct[j] * thr[j]
            nleg = 0
            for e in range(kidptr[i], kidptr[i + 1]):
                c = kids[e]
                v = gbv[c]
                if legpct[j] > 0 and v > capv: v = capv
                cnt += v
                if legn[j] > 0 and maxr[c] >= legrk[j]: nleg += 1
            if cnt < thr[j]: continue
            if legn[j] > 0 and nleg < legn[j]: continue
            r = j
            break
        rk[i] = r
        m = r
        for e in range(kidptr[i], kidptr[i + 1]):
            if maxr[kids[e]] > m: m = maxr[kids[e]]
        maxr[i] = m
        ok = 0
        if r >= 0:
            ok = 1
            if gates_on:
                rr = cbv[i] / pcv[i] if pcv[i] > 0 else 0.0
                if rr < rrmin[r] - 1e-12 or arc[i] < arcmin[r]: ok = 0
        teamok[i] = ok
        isr3[i] = 1 if (ok == 1 and r == 12) else 0
    for i in range(n):
        p = parent[i]
        hasup[i] = 0 if p < 0 else (1 if (isr3[p] == 1 or hasup[p] == 1) else 0)

@njit(cache=True)
def diff_stage(n, parent, pcv, rk, teamok, isr3, hasup, St, G1, G2, pvb, td, ov, wh, forfeit=False):
    """Bucket path-max. St[i, m] = volume whose paid max is m percent (index 0..15), m*10 = per-mille steps.
    PVB = own-volume part; team D = the rest; non-teamOk nodes pay PVB on own volume only (downline compresses
    past them).  wh[i] = team D this node would have earned without the RR/ARC gate (withheld, for reporting)."""
    nb = St.shape[1]
    for i in range(n):
        G1[i] = 0.0; G2[i] = 0.0; pvb[i] = 0.0; td[i] = 0.0; ov[i] = 0.0; wh[i] = 0.0
        for q in range(nb): St[i, q] = 0.0
    for i in range(n - 1, -1, -1):
        r = rk[i]
        if r < 0:
            St[i, 0] += pcv[i]
        else:
            p = DP[r]
            if teamok[i] == 1 and isr3[i] == 1:
                ov[i] = 0.005 * G1[i]; G1[i] = G2[i]; G2[i] = 0.0
            if teamok[i] == 1 and isr3[i] == 1 and hasup[i] == 1:
                pvb[i] = 0.145 * pcv[i]; G1[i] += pcv[i]
                for m in range(15):
                    v = St[i, m]
                    if v != 0.0:
                        td[i] += (14.5 - m) / 100.0 * v
                        G1[i] += v
                        St[i, m] = 0.0
            elif teamok[i] == 1:
                pvb[i] = p / 100.0 * pcv[i]; St[i, p] += pcv[i]
                for m in range(p):
                    v = St[i, m]
                    if v != 0.0:
                        td[i] += (p - m) / 100.0 * v; St[i, m] = 0.0; St[i, p] += v
            else:
                pvb[i] = p / 100.0 * pcv[i]; St[i, p] += pcv[i]
                for m in range(p):
                    v = St[i, m]
                    if v != 0.0:
                        wh[i] += (p - m) / 100.0 * v
                        if forfeit:            # variant F: the failed BO's team gap goes to the company, not upline
                            St[i, m] = 0.0; St[i, p] += v
        pp = parent[i]
        if pp >= 0:
            for q in range(nb): St[pp, q] += St[i, q]
            G1[pp] += G1[i]; G2[pp] += G2[i]

DP = DPCT  # numba global

@njit(cache=True)
def aurum_stage(n, parent, kidptr, kids, pcv, gbv, rk, teamok, isr3, h11, q11, h12o, q12o, aur, w4, ql, pgv, na, sub, qlegs,
                ql_teamok=False, aurum_teamok=False, fy_bits=12):
    for i in range(n): ql[i] = 0; sub[i] = 0.0; qlegs[i] = 0
    for i in range(1, n):
        s = parent[i]
        if s >= 0 and rk[i] >= R1 and ((not ql_teamok) or teamok[i] == 1): ql[s] += 1      # [v2.1 D3] QL needs teamOk
    for i in range(n):
        r3a = 1 if (rk[i] == R3 and pcv[i] >= 4000.0 and ((not aurum_teamok) or teamok[i] == 1)) else 0   # Aurum month: R3, PV >= 400 [v2.1 D12: + teamOk]
        qs = 1 if (rk[i] >= R1 and ((not ql_teamok) or teamok[i] == 1)) else 0
        h12 = ((h11[i] << 1) | r3a) & 0xFFF
        q12 = ((q11[i] << 1) | qs) & 0xFFF
        h12o[i] = h12; q12o[i] = q12
        cnt = 0; run = 0; best = 0
        # fy_bits = number of cycles of the Aurum window counted so far incl. this one (12 = rolling 12;
        # store FY: cycles since the FY start 26 Dec, LOCKS §31). Newest bit = bit 0.
        for b in range(fy_bits):
            if (h12 >> b) & 1:
                cnt += 1; run += 1
                if run > best: best = run
            else: run = 0
        aur[i] = 1 if (r3a == 1 and cnt >= 6 and best >= 3 and teamok[i] == 1) else 0
    for i in range(n): pgv[i] = pcv[i]
    for i in range(n - 1, 0, -1):
        p = parent[i]
        if p >= 0 and aur[i] == 0: pgv[p] += pgv[i]
    for i in range(1, n):
        s = parent[i]
        if s >= 0 and aur[s] == 1:
            if aur[i] == 1: sub[s] += gbv[i]
            qm = 0
            for b in range(fy_bits): qm += (q12o[i] >> b) & 1
            if qm >= 6 and rk[i] >= R1 and ((not ql_teamok) or teamok[i] == 1): qlegs[s] += 1
    for i in range(n):
        if aur[i] == 1:
            w4[i] = 4 + (1 if gbv[i] - sub[i] >= 120000.0 else 0) + (1 if qlegs[i] >= 2 else 0)
        else: w4[i] = 0
    for i in range(n):
        p = parent[i]
        if p < 0: na[i] = -1
        elif aur[p] == 1: na[i] = p
        else: na[i] = na[p]

@njit(cache=True)
def gen_volB(nA, A, aidx, na, pgv, gbv, rk, kidptr, kids, Lgen, teamok=None, ql_teamok=False):
    for t in range(nA): Lgen[t] = 0.0
    unl = np.zeros((nA, 13), np.bool_)
    for t in range(nA):
        a = A[t]
        for k in range(1, 13):
            xk = 1200000.0 * (1 << k); half = xk / 2; sm = 0.0; nq = 0
            for e in range(kidptr[a], kidptr[a + 1]):
                c = kids[e]
                if rk[c] >= R1 and ((not ql_teamok) or teamok[c] == 1):     # [v2.1 D3]
                    nq += 1; v = gbv[c]; sm += v if v < half else half
            unl[t, k] = (nq >= 2) and (sm >= xk)
    for t in range(nA):
        j = A[t]; a = na[j]; k = 1
        while a >= 0 and k <= 12:
            ia = aidx[a]
            if unl[ia, k]: Lgen[ia] += 0.003 * pgv[j]
            a = na[a]; k += 1

def lcap_reshare(L, pts):
    L = L.copy(); ex = float(np.maximum(L - LCAP, 0).sum()); L = np.minimum(L, LCAP); hits = int((L >= LCAP).sum())
    while ex > 1e-6:
        U = (L < LCAP) & (pts > 0)
        if not U.any(): break
        add = ex * pts[U] / pts[U].sum(); new = L[U] + add
        over = np.maximum(new - LCAP, 0); L[U] = np.minimum(new, LCAP)
        ex2 = float(over.sum())
        if abs(ex2 - ex) < 1e-9: break
        ex = ex2
    return L, hits

# ---------------------------------------------------------------- tree shapes
def build_tree(shape, n, rng):
    parent = np.full(n, -1, np.int64); idx = np.arange(1, n)
    if shape == "balanced": parent[1:] = (idx - 1) // 3
    elif shape == "wide": parent[1:] = (idx - 1) // 25
    elif shape == "deep":
        r = rng.random(n); back = rng.integers(2, 31, size=n)
        for i in range(1, n): parent[i] = i - 1 if r[i] < 0.6 else max(0, i - int(back[i]))
    elif shape.startswith("lopsided"):
        f = float(shape.split("_")[1]); legs = 4; members = [[] for _ in range(legs)]
        draw = rng.random(n); alt = rng.integers(1, legs, size=n)
        for i in range(1, n):
            L = 0 if draw[i] < f else int(alt[i]); lst = members[L]
            parent[i] = 0 if not lst else lst[(len(lst) - 1) // 3]; lst.append(i)
    else: raise ValueError(shape)
    cnt = np.bincount(parent[1:], minlength=n)
    kidptr = np.zeros(n + 1, np.int64); kidptr[1:] = np.cumsum(cnt)
    kids = (np.argsort(parent[1:], kind="stable") + 1).astype(np.int64)
    return parent, kidptr, kids

# ---------------------------------------------------------------- behaviour model (assumptions, see report)
OWN_MENU = np.array([0, 1000, 2000, 3500, 7000, 10000], np.float64)     # own list spend / month (habit)
OWN_P = np.array([0.09, 0.18, 0.20, 0.30, 0.17, 0.06]); OWN_P /= OWN_P.sum()
SEG_P = np.array([0.45, 0.30, 0.18, 0.07])      # sell-nothing buyer, light, regular, pro
SEG_LAM = np.array([0.0, 2.0, 6.0, 15.0])        # mean retail customers / month when active
ADHERE = 0.88
CUST_MED, CUST_SIG = 600.0, 0.7                  # customer monthly basket (list THB), lognormal
MEMBER_SHARE = 0.40                              # MEMBER vs NONE among customers

@njit(cache=True)
def month_purchases(n, seed, act, own_list, lam, lib, member_share, cust_med, cust_sig, fake, fake_min,
                    own_bv, cust_bv, arc, retail, paid, spare, listv, ncust_out, custcap=0.0, detect=0.0, capped_bv=None,
                    int_bv=False, store_share=0.0, store_ident_share=0.8, unattr_none_share=0.0,
                    unattr_bv=None):
    """Draw one month of purchases for every BO. fake_mode: 0 honest; 1 = family-account gaming: BO's own list spend
    is re-booked as k fake NONE 'customers' of >= fake_min each (k <= 15) -> counts as customer BV + ARC."""
    np.random.seed(seed)
    nl = lib.shape[0]
    cb = np.zeros(256); cr = np.zeros(256)
    for i in range(n):
        nc = 0
        capped_bv[i] = 0.0
        if unattr_bv is not None: unattr_bv[i] = 0.0
        own_bv[i] = 0.0; cust_bv[i] = 0.0; arc[i] = 0; retail[i] = 0.0; paid[i] = 0.0; spare[i] = 0.0; listv[i] = 0.0; ncust_out[i] = 0
        if act[i] == 0: continue
        L = own_list[i]
        if L > 0:
            b = np.random.randint(nl)
            if fake[i] >= 1 and L >= fake_min:
                k = int(L // fake_min)
                if k > 15: k = 15
                if fake[i] == 3: k = 1           # one family account takes all own buying
                # booked as k NONE 'customers' at list price; BO earns retail margin = list x boDisc (same net as BO price)
                # v2 controls: each fake account is caught with prob `detect` (phone / address / card / household match)
                # -> treated as the BO's own purchase (no ARC, no retail margin, BO price)
                part = L / k
                for f in range(k):
                    if np.random.random() < detect:
                        own_bv[i] += part * lib[b, 0]; paid[i] += part * (1.0 - lib[b, 2])
                    else:
                        cb[nc] = part * lib[b, 0]; cr[nc] = part * lib[b, 4]; nc += 1; arc[i] += 1; paid[i] += part
            else:
                own_bv[i] += L * lib[b, 0]; paid[i] += L * (1.0 - lib[b, 2])
            spare[i] += L * lib[b, 1]; listv[i] += L
        m = lam[i]
        if m > 0:
            k = np.random.poisson(m)
            ncust_out[i] = k
            for c in range(k):
                cl = cust_med * np.exp(cust_sig * np.random.randn())
                b = np.random.randint(nl)
                isMem = np.random.random() < member_share
                bv = cl * lib[b, 0]
                if int_bv: bv = np.floor(bv)                       # [v2.1] BV is an integer (D10 fixed per SKU, int)
                spare[i] += cl * lib[b, 1]; listv[i] += cl
                if isMem: pd = cl * (1.0 - lib[b, 3])
                else: pd = cl
                paid[i] += pd
                # [v2.1.2 D2 / D17 'E2'] store-POS bills: an identified MEMBER (own QR / phone OTP) = Customer BV to the sponsor BO,
                # NO retail margin, ARC counts; non-member or unidentified = nobody (company). No BO selection / tag at the counter.
                # Online NONE with no attribution = nobody; unattributed MEMBER rolls to the nearest BO upline
                # = the sponsor BO that generated it in this tree (every node is a BO).
                kind = 0                                           # 0 attributed customer
                in_store = False
                if store_share > 0.0 and np.random.random() < store_share:
                    in_store = True
                    if isMem and np.random.random() < store_ident_share: kind = 0
                    else: kind = 2
                elif (not isMem) and unattr_none_share > 0.0 and np.random.random() < unattr_none_share:
                    kind = 2
                if kind == 2:
                    unattr_bv[i] += bv; continue
                r_ = cl * (lib[b, 5] if isMem else lib[b, 4])
                if in_store: r_ = 0.0                              # store sales earn no retail margin (D17 E2)
                if nc < 256:
                    cb[nc] = bv; cr[nc] = r_; nc += 1
                else:
                    cust_bv[i] += bv; retail[i] += r_      # overflow slot: treated as one already-aggregated customer
                if pd >= 300.0: arc[i] += 1
        if int_bv:
            own_bv[i] = np.floor(own_bv[i])
            for c in range(nc): cb[c] = np.floor(cb[c])
            cust_bv[i] = np.floor(cust_bv[i])
        # v2 customer cap: one customer counts as Customer BV for at most custcap x PCV; excess is re-classed as Own BV
        # [v2.1 D19] PCV_raw = integer BV; lim = floor(0.30 x PCV_raw); single pass (moving excess does not change raw)
        tot = own_bv[i] + cust_bv[i]
        for c in range(nc): tot += cb[c]
        if int_bv:
            cp = int(round(custcap * 100.0))
            lim = float((cp * int(tot)) // 100)
        else:
            lim = custcap * tot
        for c in range(nc):
            v = cb[c]; r_ = cr[c]
            if custcap > 0 and v > lim:
                own_bv[i] += v - lim; capped_bv[i] += v - lim; v = lim
                # [v2.1 D19 / spec §2.1] the over-cap BV moves to Own BV and earns NO retail margin (v21 variants only)
                if int_bv and cr[c] > 0.0: r_ = cr[c] * v / cb[c]
            cust_bv[i] += v
            retail[i] += r_

class Engine:
    def __init__(self, n):
        z = lambda dt=np.float64: np.zeros(n, dt)
        self.gbv, self.rk, self.maxr, self.teamok, self.isr3, self.hasup = z(), z(np.int64), z(np.int64), z(np.int64), z(np.int64), z(np.int64)
        self.St = np.zeros((n, 16)); self.G1, self.G2 = z(), z()
        self.pvb, self.td, self.ov, self.wh = z(), z(), z(), z()
        self.h12, self.q12, self.aur, self.w4, self.ql = z(np.int64), z(np.int64), z(np.int64), z(np.int64), z(np.int64)
        self.pgv, self.na, self.sub, self.qlegs = z(), z(np.int64), z(), z(np.int64)

def sat_floor(x):
    """Floor THB amounts to whole satang (per person, per bonus line); remainder stays with the company."""
    return np.floor(np.asarray(x) * 100.0 + 1e-6) / 100.0

def close_month(E, n, parent, kidptr, kids, pcv, cbv, arc, v, h11, q11, fy_bits=12):
    rank_stage(n, parent, kidptr, kids, pcv, cbv, arc, v["thr"], v["gate"], v["rr"], v["arc"], v["legpct"], v["legn"],
               v["legrk"], v["gates_on"], E.gbv, E.rk, E.maxr, E.teamok, E.isr3, E.hasup)
    diff_stage(n, parent, pcv, E.rk, E.teamok, E.isr3, E.hasup, E.St, E.G1, E.G2, E.pvb, E.td, E.ov, E.wh, v["forfeit"])
    aurum_stage(n, parent, kidptr, kids, pcv, E.gbv, E.rk, E.teamok, E.isr3, h11, q11, E.h12, E.q12, E.aur, E.w4, E.ql,
                E.pgv, E.na, E.sub, E.qlegs, v.get("ql_teamok", False), v.get("aurum_teamok", False), fy_bits)
    tb = float(pcv.sum())
    L = np.zeros(n); Lhits = 0
    A = np.nonzero(E.aur == 1)[0].astype(np.int64)
    if len(A):
        aidx = np.full(n, -1, np.int64); aidx[A] = np.arange(len(A))
        pts = E.w4[A] * np.minimum(E.ql[A], 6) * pcv[A] / 4000.0     # weight x min(QL,6) x PV/100
        base = 0.004 * tb * pts / pts.sum() if pts.sum() > 0 else np.zeros(len(A))
        Lgen = np.zeros(len(A)); gen_volB(len(A), A, aidx, E.na, E.pgv, E.gbv, E.rk, kidptr, kids, Lgen, E.teamok, v.get("ql_teamok", False))
        LA, Lhits = lcap_reshare(base + Lgen, pts); L[A] = LA
    # total cap 2M (D + O + L): cut team D first, then PVB, then override (Retail outside the cap)
    td, pvb, ov = E.td.copy(), E.pvb.copy(), E.ov.copy()
    over = td + pvb + ov + L - TCAP; m = over > 0; capn = int(m.sum())
    if capn:
        c = np.minimum(td[m], over[m]); td[m] -= c; o2 = over[m] - c
        c2 = np.minimum(pvb[m], o2); pvb[m] -= c2; o3 = o2 - c2
        ov[m] -= np.minimum(ov[m], o3)
    if v.get("satang", False):
        td, pvb, ov, L = (sat_floor(x) for x in (td, pvb, ov, L))
    return dict(tb=tb, td=td, pvb=pvb, ov=ov, L=L, Lhits=Lhits, cap2m=capn, nA=len(A))

# ---------------------------------------------------------------- one network run
def run(shape="balanced", n=10000, churn=0.05, seed=1, months=26, warm=14, variant_name="spec",
        fake_mode=0, fake_min=300.0, seg_p=None, lib=None, keep=False, detect=0.0, custcap=None,
        period_rule=None, aurum_window=None, fy_start_cycle=None, start_cycle=0):
    rng = np.random.default_rng(seed)
    v = variant(variant_name)
    parent, kidptr, kids = build_tree(shape, n, rng)
    if lib is None: lib = basket_library(np.random.default_rng(1000 + seed))
    sp = SEG_P if seg_p is None else np.asarray(seg_p)
    cc = v["custcap"] if custcap is None else float(custcap)
    capped = np.zeros(n); unattr = np.zeros(n)
    prule = v.get("period_rule", "locks_26_25") if period_rule is None else period_rule
    awin = v.get("aurum_window", "rolling12") if aurum_window is None else aurum_window
    assert prule in ("locks_26_25", "calendar_month"), prule
    assert awin in ("store_fy", "rolling12"), awin
    # default: the store FY starts at the first measured cycle (t = warm), so the 12 measured cycles = exactly one store FY
    if fy_start_cycle is None: fy_start_cycle = warm
    seg = rng.choice(4, size=n, p=sp); habit = rng.choice(OWN_MENU, size=n, p=OWN_P)
    seg[0] = 3; habit[0] = 10000.0
    h11 = np.zeros(n, np.int64); q11 = np.zeros(n, np.int64)
    E = Engine(n)
    own_bv, cust_bv, retail, paid, spare, listv = (np.zeros(n) for _ in range(6))
    arc = np.zeros(n, np.int64); ncust = np.zeros(n, np.int64)
    acc = []
    for t in range(months):
        if t > 0 and churn > 0:
            out = rng.random(n) < churn; out[0] = False
            k = int(out.sum())
            seg[out] = rng.choice(4, size=k, p=sp); habit[out] = rng.choice(OWN_MENU, size=k, p=OWN_P)
            h11[out] = 0; q11[out] = 0
        act = (rng.random(n) < ADHERE).astype(np.int64); act[0] = 1
        lam = SEG_LAM[seg] * rng.uniform(0.5, 1.5, size=n)
        fake = np.zeros(n, np.int64)
        if fake_mode == 1: fake[:] = 1                    # everybody re-books own buying as family 'customers'
        elif fake_mode == 2: fake[seg == 0] = 1           # only sell-nothing buyers do it
        elif fake_mode == 3: fake[:] = 3                  # everybody routes own buying through ONE family account
        elif fake_mode == 4: fake[seg == 0] = 3           # sell-nothing buyers, one family account
        month_purchases(n, int(rng.integers(1 << 30)), act, habit.astype(np.float64), lam, lib, MEMBER_SHARE, CUST_MED,
                        CUST_SIG, fake, fake_min, own_bv, cust_bv, arc, retail, paid, spare, listv, ncust, cc, detect, capped,
                        v.get("int_bv", False), v.get("store_share", 0.0), v.get("store_ident_share", 0.8),
                        v.get("unattr_none_share", 0.0), unattr)
        pcv = own_bv + cust_bv                          # attributed PCV only (unattributed BV is in `unattr`)
        # Aurum window: store FY = cycles since the FY start (26 Dec, LOCKS §31); rolling12 = last 12 cycles
        cyc = start_cycle + t
        fy_bits = 12 if awin == "rolling12" else (cyc - fy_start_cycle) % 12 + 1
        R = close_month(E, n, parent, kidptr, kids, pcv, cust_bv, arc, v, h11, q11, fy_bits)
        h11[:] = E.h12 & 0x7FF; q11[:] = E.q12 & 0x7FF
        if v.get("satang", False):
            retail = sat_floor(retail)
        if t >= warm:
            ms = month_stats(R, E, pcv, cust_bv, own_bv, arc, retail, paid, spare, listv, seg, n)
            rk = E.rk; ranked = rk >= 0; rkc = np.where(ranked, rk, 0)
            rr = np.where(pcv > 0, cust_bv / np.maximum(pcv, 1e-9), 0.0)
            frr = ranked & (rr < v["rr"][rkc] - 1e-12); farc = ranked & (arc < v["arc"][rkc])
            ms["fail_rr_by_rank"] = np.bincount(rk[frr], minlength=13).tolist()
            ms["fail_arc_by_rank"] = np.bincount(rk[farc], minlength=13).tolist()
            ms["unattr_bv"] = float(unattr.sum())
            ms["capped_bv"] = float(capped.sum()); ms["capped_bos"] = int(((capped > 0) & ranked).sum())
            acc.append(ms)
    res = summarize(acc)
    res.update(shape=shape, n=n, churn=churn, seed=seed, variant=variant_name, fake_mode=fake_mode,
               detect=detect, custcap=cc, period_rule=prule, aurum_window=awin, fy_start_cycle=fy_start_cycle)
    if keep: res["_last"] = dict(R=R, E=E, pcv=pcv, cust_bv=cust_bv, retail=retail, seg=seg)
    return res

def month_stats(R, E, pcv, cbv, obv, arc, retail, paid, spare, listv, seg, n):
    tb = R["tb"]; rk = E.rk
    inc = retail + R["pvb"] + R["td"] + R["ov"] + R["L"]
    prod = retail + R["pvb"]; team = R["td"] + R["ov"] + R["L"]
    s = dict(tb=tb, gmv=float(paid.sum()), list=float(listv.sum()), spare=float(spare.sum()),
             retail=float(retail.sum()), pvb=float(R["pvb"].sum()), td=float(R["td"].sum()), ov=float(R["ov"].sum()),
             L=float(R["L"].sum()), wh=float(E.wh.sum()), Lhits=R["Lhits"], cap2m=R["cap2m"], nA=R["nA"],
             ncust_bv=float(cbv.sum()))
    ranked = rk >= 0
    s["n_active"] = int(ranked.sum())
    s["rank_hist"] = np.bincount(rk[ranked], minlength=13).tolist()
    s["fail_gate"] = int((ranked & (E.teamok == 0)).sum())
    s["fail_gate_by_rank"] = np.bincount(rk[ranked & (E.teamok == 0)], minlength=13).tolist()
    s["prod_by_rank"] = np.bincount(rk[ranked], weights=prod[ranked], minlength=13).tolist()
    s["team_by_rank"] = np.bincount(rk[ranked], weights=team[ranked], minlength=13).tolist()
    s["founder"] = float(inc[0]); s["inc_active"] = inc[ranked]
    s["root_prod"] = float(prod[0]); s["root_team"] = float(team[0])   # root = founder / top account
    s["inc"] = inc                                          # all BOs (incl. inactive this month)
    s["seg_inc"] = [float(inc[seg == g].mean()) if (seg == g).any() else 0.0 for g in range(4)]
    s["seg_team"] = [float(team[seg == g].sum()) for g in range(4)]
    s["seg_rankmean"] = [float(np.where(rk[seg == g] >= 0, rk[seg == g], -1).mean()) for g in range(4)]
    s["rr_mean_active"] = float((cbv[ranked] / np.maximum(pcv[ranked], 1e-9)).mean()) if ranked.any() else 0.0
    return s

def summarize(acc):
    T = lambda k: float(np.sum([a[k] for a in acc]))
    tb, gmv, lst = T("tb"), T("gmv"), T("list")
    retail, pvb, td, ov, L, wh = T("retail"), T("pvb"), T("td"), T("ov"), T("L"), T("wh")
    allb = retail + pvb + td + ov + L
    pool = pvb + td + ov + L
    inc = np.concatenate([a["inc"] for a in acc])
    rh = np.sum([a["rank_hist"] for a in acc], axis=0); na = T("n_active")
    pr = np.sum([a["prod_by_rank"] for a in acc], axis=0); tr = np.sum([a["team_by_rank"] for a in acc], axis=0)
    fg = np.sum([a["fail_gate_by_rank"] for a in acc], axis=0)
    months = len(acc); nBO = len(acc[0]["inc"])
    pool_m = [(a["pvb"] + a["td"] + a["ov"] + a["L"]) / a["tb"] * 100 if a["tb"] else 0 for a in acc]
    ps_m = [(a["retail"] + a["pvb"]) / max(1e-9, a["retail"] + a["pvb"] + a["td"] + a["ov"] + a["L"]) for a in acc]
    ps_r3 = []
    for j in range(2, len(acc)):
        w = acc[j - 2:j + 1]; pr_ = sum(a["retail"] + a["pvb"] for a in w); al_ = sum(a["retail"] + a["pvb"] + a["td"] + a["ov"] + a["L"] for a in w)
        ps_r3.append(pr_ / max(al_, 1e-9))
    ps_r3x = []   # same, excluding the root (founder) account
    for j in range(2, len(acc)):
        w = acc[j - 2:j + 1]
        pr_ = sum(a["retail"] + a["pvb"] - a["root_prod"] for a in w)
        al_ = sum(a["retail"] + a["pvb"] + a["td"] + a["ov"] + a["L"] - a["root_prod"] - a["root_team"] for a in w)
        ps_r3x.append(pr_ / max(al_, 1e-9))
    rprod, rteam = T("root_prod"), T("root_team")
    rh_ = np.sum([a["rank_hist"] for a in acc], axis=0)
    frr_ = np.sum([a.get("fail_rr_by_rank", [0] * 13) for a in acc], axis=0); farc_ = np.sum([a.get("fail_arc_by_rank", [0] * 13) for a in acc], axis=0)
    return dict(
        months=months, nBO=nBO,
        product_share=(retail + pvb) / allb if allb else float("nan"),
        ps_roll3_min=float(np.min(ps_r3)) if ps_r3 else float("nan"), ps_roll3_max=float(np.max(ps_r3)) if ps_r3 else float("nan"),
        ps_exroot=(retail + pvb - rprod) / max(allb - rprod - rteam, 1e-9),
        ps_roll3_exroot_min=float(np.min(ps_r3x)) if ps_r3x else float("nan"), ps_roll3_exroot_max=float(np.max(ps_r3x)) if ps_r3x else float("nan"),
        fail_rr_pct_by_rank=(100 * frr_ / np.maximum(rh_, 1)).tolist(), fail_arc_pct_by_rank=(100 * farc_ / np.maximum(rh_, 1)).tolist(),
        capped_bv_pct=100 * float(np.sum([a.get("capped_bv", 0) for a in acc])) / tb,
        capped_bo_pct_active=100 * float(np.sum([a.get("capped_bos", 0) for a in acc])) / max(float(np.sum([a["n_active"] for a in acc])), 1),
        ps_month_min=float(np.min(ps_m)), ps_month_max=float(np.max(ps_m)),
        pct_bv=dict(pvb=100 * pvb / tb, team_d=100 * td / tb, O=100 * ov / tb, D_plus_O=100 * (pvb + td + ov) / tb,
                    L=100 * L / tb, pool=100 * pool / tb, pool_month_max=float(np.max(pool_m))),
        bv_per_list=tb / lst, retail_pct_gmv=100 * retail / gmv, pool_pct_gmv=100 * pool / gmv,
        payout_pct_gmv=100 * allb / gmv,
        cust_bv_share=T("ncust_bv") / tb,
        withheld_team_d_pct_bv=100 * wh / tb,
        rank_dist={("none" if i < 0 else str(i)): float(x) for i, x in
                   [(-1, months * nBO - na)] + list(enumerate((rh).tolist()))},
        rank_share_active=(rh / max(na, 1)).tolist(),
        n_R3_month=float(rh[12] / months), n_C1plus_month=float(rh[7:].sum() / months), n_aurum_month=T("nA") / months,
        fail_gate_pct_active=100 * T("fail_gate") / max(na, 1),
        fail_gate_pct_by_rank=(100 * fg / np.maximum(rh, 1)).tolist(),
        ps_by_rank=(pr / np.maximum(pr + tr, 1e-9)).tolist(), income_by_rank_mean=((pr + tr) / np.maximum(rh, 1)).tolist(),
        inc_median=float(np.median(inc)), inc_p90=float(np.percentile(inc, 90)), inc_p99=float(np.percentile(inc, 99)),
        inc_top=float(inc.max()), inc_share_gt0=float((inc > 0).mean()), inc_share_gt5k=float((inc > 5000).mean()),
        inc_mean=float(inc.mean()), founder_share=T("founder") / max(allb, 1e-9),
        inc_active_median=float(np.median(np.concatenate([a["inc_active"] for a in acc]))),
        inc_active_p90=float(np.percentile(np.concatenate([a["inc_active"] for a in acc]), 90)), top1pct_share=float(np.sort(inc)[-max(1, len(inc) // 100):].sum() / max(inc.sum(), 1e-9)),
        Lcap_hits=T("Lhits"), cap2m_hits=T("cap2m"),
        seg_inc_mean=np.mean([a["seg_inc"] for a in acc], axis=0).tolist(),
        seg_team_share=(np.sum([a["seg_team"] for a in acc], axis=0) / max(td + ov + L, 1e-9)).tolist(),
        rr_mean_active=float(np.mean([a["rr_mean_active"] for a in acc])))

# ---------------------------------------------------------------- validation vs go12_sim (validated vs pool19_engine)
def validate(trees=30):
    sys.path.insert(0, os.path.join(HERE, "..", "go12"))
    import go12_sim as G
    rng = np.random.default_rng(7); bad = 0; rows = 0
    v = variant("lockonly")
    for t in range(trees):
        n = int(rng.integers(50, 3000)); shape = ["balanced", "wide", "deep", "lopsided_0.7"][t % 4]
        parent, kidptr, kids = build_tree(shape, n, rng)
        pcvb = rng.choice([0, 500, 940, 1000, 1450, 3000, 3500, 4000, 5000, 9000], size=n) * rng.choice([1, 1, 20, 200, 2000], size=n)
        pcvb = pcvb.astype(np.int64)
        E = Engine(n)
        rank_stage(n, parent, kidptr, kids, pcvb.astype(np.float64), np.zeros(n), np.zeros(n, np.int64), v["thr"], v["gate"],
                   v["rr"], v["arc"], v["legpct"], v["legn"], v["legrk"], False, E.gbv, E.rk, E.maxr, E.teamok, E.isr3, E.hasup)
        diff_stage(n, parent, pcvb.astype(np.float64), E.rk, E.teamok, E.isr3, E.hasup, E.St, E.G1, E.G2, E.pvb, E.td, E.ov, E.wh, False)
        W = G.Work(n); act = np.ones(n, np.int64)
        G.close_stage1(W, n, parent, pcvb * G.SAT, act, np.zeros(n, np.int64), np.zeros(n, np.int64))
        # go12: ranks for PV>=95; rank index equal where eligible
        el = W.elig == 1
        bad += int((E.rk[el] != W.rk[el]).sum()) + int((E.rk[~el] != -1).sum())
        Dm = E.pvb + E.td; Dg = W.D / G.SAT; Og = W.O / G.SAT
        bad += int((np.abs(Dm - Dg) > 0.02 + 1e-9 * np.abs(Dg)).sum()) + int((np.abs(E.ov - Og) > 0.02 + 1e-9 * np.abs(Og)).sum())
        rows += n
    print(f"VALIDATION {'PASSED' if bad == 0 else 'FAILED'}: {trees} trees, {rows} BO-rows, rank / D / override vs go12_sim "
          f"(pool19-validated) with RR/ARC/leg rules off; mismatches={bad}")
    return bad == 0

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "validate"
    if cmd == "validate": validate()
    elif cmd == "one":
        t0 = time.time(); r = run(*(sys.argv[2:3] or ["balanced"]), n=int(sys.argv[3]) if len(sys.argv) > 3 else 10000)
        print(json.dumps({k: v for k, v in r.items() if not k.startswith("_")}, indent=1, default=float)); print(time.time() - t0)
