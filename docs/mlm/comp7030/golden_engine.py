#!/usr/bin/env python3
"""Deterministic golden reference for the N-light 70:30 plan, Spec v2.1.2 .

Integer only: BV = int, money = int satang. Reads an explicit fixture (nodes + sale lines + rank history),
applies attribution (D2 / D17 "E2": store POS = identified MEMBER only, no BO field at the counter), the D19 customer cap (lim = floor(30% x PCV_raw)), rank / RR / ARC gates,
D path-max + soft breakaway 14.5% / 0.5% override (+F forfeit), Aurum + GO-12 volB L (D3 QL needs teamOk,
D12 Aurum month needs teamOk, Aurum window = store FY ending 25 Dec by default), L cap 1.5M re-share,
total cap 2M, and writes per-BO ledger lines:
  RETAIL, PVB, DIFF (= team D), OVERRIDE, LEAD_STEWARD / LEAD_GEN (L), FORFEIT (payable=false), CAP_CUT (negative).
Every bonus line is floored to satang per person; the floor remainder stays with the company.
The network sim comp7030_sim.py variant 'v21' uses the same rules in float; `crosscheck` compares both.
Usage:  python golden_engine.py build      # (re)generate golden/*.json from FIXTURES below
        python golden_engine.py check      # recompute and compare with golden/*.json, then crosscheck vs sim
"""
from __future__ import annotations
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
GOLD = os.path.join(HERE, "golden")

RANKS = ["BO", "N1", "N2", "N3", "A1", "A2", "A3", "C1", "C2", "C3", "R1", "R2", "R3"]
THR = [0, 1000, 3000, 9000, 21000, 45000, 93000, 189000, 381000, 600000, 900000, 1500000, 2400000]
GATE_PV = [95, 145] + [300] * 11                  # Personal PV
RR_MIN = [0, 30, 40, 50] + [50] * 9               # percent
ARC_MIN = [1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10]
LEGPCT = [0, 0, 0, 0, 70, 70, 70, 60, 60, 60, 50, 50, 50]
LEGN = [0] * 9 + [2, 2, 2, 3]
LEGRK = [0] * 9 + [4, 6, 7, 7]
D_BP = [300 + 100 * i for i in range(13)]         # 3%..15%
R1, R3 = 10, 12
L_CAP_SAT = 150_000_000
T_CAP_SAT = 200_000_000
CUST_CAP_PCT = 30
ARC_MIN_SPEND_SAT = 30_000


def mul_bp(bv: int, bp: int) -> int:
    """BV (THB, int) x bp -> satang, floored.  mulBp in spec section 4."""
    return (bv * bp * 100) // 10_000


def topo_bottom_up(parent):
    n = len(parent)
    depth = [0] * n
    for i in range(n):
        p, d = parent[i], 0
        while p >= 0:
            d += 1; p = parent[p]
        depth[i] = d
    return sorted(range(n), key=lambda i: -depth[i])


# ------------------------------------------------------------------ 1. attribution, cap, PCV
def nearest_active_bo(fx, ix, start):
    """D2: from `start` (a MEMBER id) walk the sponsor chain: bo-in-tree and not suspended -> that BO; a suspended BO or a plain
    member passes the sale on to its own sponsor. None if the chain ends."""
    mem = fx.get("members", {}); nodes = {x["id"]: x for x in fx["nodes"]}
    cur = mem.get(start); seen = 0
    while cur is not None and seen < 1000:
        if cur in ix and not nodes[cur].get("suspended", False): return cur
        cur = nodes[cur].get("sponsor") if cur in nodes else mem.get(cur); seen += 1
    return None


def attribute(fx):
    nodes = fx["nodes"]
    ids = [x["id"] for x in nodes]
    ix = {k: i for i, k in enumerate(ids)}
    parent = [ix[x["sponsor"]] if x.get("sponsor") else -1 for x in nodes]
    own = [0] * len(ids); cust = {}; spend = {}
    retail = [0] * len(ids); retail_carry = [0] * len(ids)
    cret = {}                                            # (bo, customer) -> [retail payable now, retail carried]
    unattributed = 0; store_cust = {}; store_own = {}
    for n_ in nodes:
        # staff rule: POS roles cannot be BO / sponsor, except the owner admin account
        assert not (n_.get("pos_role") and not n_.get("owner")), f"POS role {n_.get('pos_role')} cannot be BO: {n_['id']}"
    for s in fx["sales"]:
        bv = int(s["bv"])
        assert bv >= 0
        buyer_tier = s.get("buyer_tier", "NONE")
        if buyer_tier == "BO" and s.get("buyer"):
            own[ix[s["buyer"]]] += bv
            if s.get("channel") == "store": store_own[s["buyer"]] = store_own.get(s["buyer"], 0) + bv
            continue
        # [v2.1.2 D17 "E2"] the POS has NO BO field: pos_tag / otp-tag sales no longer exist
        assert "pos_tag" not in s and "otp" not in s, "pos_tag removed in spec v2.1.2 (D17 E2)"
        in_store = s.get("channel") == "store"
        bo = None
        if in_store:
            # store: only an identified MEMBER (own QR / phone OTP) counts -> sponsor bound at signup, or the nearest
            # active (non-suspended) BO upline of it. Unidentified / non-member (NONE) -> nobody. Retail margin = 0 in store.
            if buyer_tier == "MEMBER" and s.get("buyer") and s.get("identified", False):
                bo = nearest_active_bo(fx, ix, s["buyer"])
            if bo is None:
                unattributed += bv; continue
        elif s.get("my_shop"): bo = s["my_shop"]
        elif s.get("referral"): bo = s["referral"]
        elif s.get("sponsor_attr"): bo = s["sponsor_attr"]
        elif buyer_tier == "MEMBER" and s.get("buyer"):
            # nearest BO upline of the MEMBER (members that are not BOs are listed in fx['members'])
            m = s["buyer"]; mem = fx.get("members", {})
            while bo is None:
                up = mem.get(m)
                if up is None: break
                if up in ix: bo = up
                else: m = up
        # NONE with no link -> nobody
        if bo is None:
            unattributed += bv; continue
        b = ix[bo]
        failed = s.get("check", "OK") != "OK"
        if failed:
            own[b] += bv; continue                      # Own BV, no Retail, no ARC
        if in_store:
            store_cust[bo] = store_cust.get(bo, 0) + bv  # logged separately (owner accounts' store BV is reported apart)
        cid = s.get("customer") or f"bill:{s['id']}"
        cust.setdefault(b, {}); cust[b][cid] = cust[b].get(cid, 0) + bv
        spend.setdefault(b, {}); spend[b][cid] = spend[b].get(cid, 0) + int(s.get("paid_satang", 0))
        r = 0 if in_store else int(s.get("retail_satang", 0))    # store sales earn NO retail margin
        e = cret.setdefault((b, cid), [0, 0])
        if s.get("return_window_open_at_close", False):
            e[1] += r                                   # paid next cycle once the 15-day window clears
        else:
            e[0] += r
    # D19 cap, single pass
    cust_counted = [0] * len(ids); capped = [0] * len(ids); arc = [0] * len(ids); pcv_raw = [0] * len(ids)
    for b in range(len(ids)):
        mb = cust.get(b, {})
        raw = own[b] + sum(mb.values()); pcv_raw[b] = raw
        lim = (CUST_CAP_PCT * raw) // 100
        for cid, v in mb.items():
            counted = min(v, lim)
            cust_counted[b] += counted; own[b] += v - counted; capped[b] += v - counted
            # [v2.1 D19 / spec §2.1] BV above the per-customer cap moves to Own BV and earns NO retail margin
            # (same as a D17 tagged sale without OTP). Retail is kept pro rata to the counted BV, floored to satang.
            rn, rc = cret.get((b, cid), [0, 0])
            if v > 0 and counted < v:
                rn = rn * counted // v; rc = rc * counted // v
            retail[b] += rn; retail_carry[b] += rc
            if spend[b][cid] >= ARC_MIN_SPEND_SAT:
                arc[b] += 1
    return dict(ids=ids, parent=parent, own=own, cust=cust_counted, arc=arc, pcv=[own[i] + cust_counted[i] for i in range(len(ids))],
                pcv_raw=pcv_raw, capped=capped, retail=retail, retail_carry=retail_carry, unattributed=unattributed,
                store_cust=store_cust, store_own=store_own)


# ------------------------------------------------------------------ 2. rank + gates
def ranks(A):
    n = len(A["ids"]); parent = A["parent"]; pcv = A["pcv"]
    kids = [[] for _ in range(n)]
    for i in range(n):
        if parent[i] >= 0: kids[parent[i]].append(i)
    gbv = pcv[:]
    for i in topo_bottom_up(parent):
        if parent[i] >= 0: gbv[parent[i]] += gbv[i]
    rk = [-1] * n; maxr = [-1] * n; teamok = [0] * n; isr3 = [0] * n
    for i in topo_bottom_up(parent):
        r = -1
        pv10 = pcv[i]                                   # PCV in BV; PV = PCV/10 -> compare PCV >= 10*gate
        for j in range(12, -1, -1):
            if pv10 < 10 * GATE_PV[j]: continue
            cnt = pcv[i]; capv = LEGPCT[j] * THR[j] // 100; nleg = 0
            for c in kids[i]:
                v = gbv[c]
                if LEGPCT[j] > 0 and v > capv: v = capv
                cnt += v
                if LEGN[j] > 0 and maxr[c] >= LEGRK[j]: nleg += 1
            if cnt < THR[j]: continue
            if LEGN[j] > 0 and nleg < LEGN[j]: continue
            r = j; break
        rk[i] = r
        maxr[i] = max([r] + [maxr[c] for c in kids[i]])
        ok = 0
        if r >= 0:
            ok = 1
            rr_ok = (A["cust"][i] * 100 >= RR_MIN[r] * pcv[i]) if pcv[i] > 0 else (RR_MIN[r] == 0)
            if not rr_ok or A["arc"][i] < ARC_MIN[r]: ok = 0
        teamok[i] = ok
        isr3[i] = 1 if (ok == 1 and r == R3) else 0
    hasup = [0] * n
    for i in range(n):
        p = parent[i]
        hasup[i] = 0 if p < 0 else (1 if (isr3[p] == 1 or hasup[p] == 1) else 0)
    return dict(gbv=gbv, rk=rk, teamok=teamok, isr3=isr3, hasup=hasup, kids=kids)


# ------------------------------------------------------------------ 3. D / O with +F
def differential(A, R):
    n = len(A["ids"]); parent = A["parent"]; pcv = A["pcv"]
    St = [[0] * 16 for _ in range(n)]; G1 = [0] * n; G2 = [0] * n
    pvb = [0] * n; td = [0] * n; ov = [0] * n; ff = [0] * n
    for i in topo_bottom_up(parent):
        r = R["rk"][i]
        if r < 0:
            St[i][0] += pcv[i]
        else:
            p = D_BP[r] // 100                              # percent 3..15
            soft = R["teamok"][i] == 1 and R["isr3"][i] == 1
            if soft:
                ov[i] = mul_bp(G1[i], 50); G1[i] = G2[i]; G2[i] = 0
            if soft and R["hasup"][i] == 1:
                pvb[i] = mul_bp(pcv[i], 1450); G1[i] += pcv[i]
                for m in range(15):
                    v = St[i][m]
                    if v:
                        td[i] += mul_bp(v, 1450 - 100 * m); G1[i] += v; St[i][m] = 0
            elif R["teamok"][i] == 1:
                pvb[i] = mul_bp(pcv[i], 100 * p); St[i][p] += pcv[i]
                for m in range(p):
                    v = St[i][m]
                    if v:
                        td[i] += mul_bp(v, 100 * (p - m)); St[i][m] = 0; St[i][p] += v
            else:
                pvb[i] = mul_bp(pcv[i], 100 * p); St[i][p] += pcv[i]
                for m in range(p):
                    v = St[i][m]
                    if v:
                        ff[i] += mul_bp(v, 100 * (p - m))      # +F: forfeited to company
                        St[i][m] = 0; St[i][p] += v
        pp = parent[i]
        if pp >= 0:
            for q in range(16): St[pp][q] += St[i][q]
            G1[pp] += G1[i]; G2[pp] += G2[i]
    return dict(pvb=pvb, td=td, ov=ov, forfeit=ff)


# ------------------------------------------------------------------ 4. Aurum + L (GO-12 volB)
def aurum_L(fx, A, R):
    n = len(A["ids"]); parent = A["parent"]; pcv = A["pcv"]; gbv = R["gbv"]; rk = R["rk"]; teamok = R["teamok"]
    win = fx.get("aurum_window", "store_fy")
    fy_pos = int(fx.get("fy_cycle_index", 11))          # 0 = first cycle of store FY (26 Dec - 25 Jan), 11 = cycle closing 25 Dec
    assert 0 <= fy_pos <= 11
    fy_bits = 12 if win == "rolling12" else fy_pos + 1
    hist = fx.get("history", {})
    aur_bits = []; ql_bits = []
    for i, k in enumerate(A["ids"]):
        h = hist.get(k, {})
        prev_a = list(h.get("aurum_prev", []))
        prev_q = list(h.get("ql_prev", []))
        # input: newest-first list of 0/1 for the previous cycles (prev[0] = previous cycle)
        cur_a = 1 if (rk[i] == R3 and pcv[i] >= 4000 and teamok[i] == 1) else 0      # [D12]
        cur_q = 1 if (rk[i] >= R1 and teamok[i] == 1) else 0                         # [D3]
        aur_bits.append(([cur_a] + prev_a)[:fy_bits])
        ql_bits.append(([cur_q] + prev_q)[:fy_bits])
    ql = [0] * n
    for i in range(n):
        s = parent[i]
        if s >= 0 and rk[i] >= R1 and teamok[i] == 1: ql[s] += 1
    aur = [0] * n
    for i in range(n):
        cnt = sum(aur_bits[i]); run = best = 0
        for b in aur_bits[i]:
            run = run + 1 if b else 0; best = max(best, run)
        aur[i] = 1 if (aur_bits[i][0] == 1 and cnt >= 6 and best >= 3 and teamok[i] == 1) else 0
    pgv = pcv[:]
    for i in topo_bottom_up(parent):
        p = parent[i]
        if p >= 0 and aur[i] == 0: pgv[p] += pgv[i]
    sub = [0] * n; qlegs = [0] * n
    for i in range(n):
        s = parent[i]
        if s >= 0 and aur[s] == 1:
            if aur[i] == 1: sub[s] += gbv[i]
            if sum(ql_bits[i]) >= 6 and rk[i] >= R1 and teamok[i] == 1: qlegs[s] += 1
    w4 = [0] * n
    for i in range(n):
        if aur[i] == 1:
            w4[i] = 4 + (1 if gbv[i] - sub[i] >= fx.get("path_a_bv", 120000) else 0) + (1 if qlegs[i] >= 2 else 0)
    na = [-1] * n
    for i in range(n):
        p = parent[i]
        na[i] = -1 if p < 0 else (p if aur[p] == 1 else na[p])
    pool_base = sum(pcv)                                 # [D12] attributed PCV only
    Ls = [0] * n; Lg = [0] * n
    Aus = [i for i in range(n) if aur[i] == 1]
    if Aus:
        pts = {a: w4[a] * min(ql[a], 6) * pcv[a] * 100 // 4000 for a in Aus}   # weight x min(QL,6) x PV/100 (x100 scale int)
        sp = sum(pts.values())
        base_pool = mul_bp(pool_base, 40)                 # 0.4% of pool base, satang
        base = {a: base_pool * pts[a] // sp for a in Aus} if sp > 0 else {a: 0 for a in Aus}
        kids = R["kids"]
        unl = {}
        for a in Aus:
            for k in range(1, 13):
                xk = fx.get("gen_base_bv", 1_200_000) * (1 << k); half = xk // 2; sm = 0; nq = 0
                for c in kids[a]:
                    if rk[c] >= R1 and teamok[c] == 1:    # [D3]
                        nq += 1; sm += min(gbv[c], half)
                unl[(a, k)] = (nq >= 2) and (sm >= xk)
        gen = {a: 0 for a in Aus}
        for j in Aus:
            a = na[j]; k = 1
            while a >= 0 and k <= 12:
                if unl[(a, k)]: gen[a] += mul_bp(pgv[j], 30)
                a = na[a]; k += 1
        tot = {a: base[a] + gen[a] for a in Aus}
        # L cap 1.5M, re-share excess to uncapped Aurums by points
        ex = sum(max(0, tot[a] - L_CAP_SAT) for a in Aus)
        for a in Aus: tot[a] = min(tot[a], L_CAP_SAT)
        while ex > 0:
            U = [a for a in Aus if tot[a] < L_CAP_SAT and pts[a] > 0]
            if not U: break
            pu = sum(pts[a] for a in U); ex2 = 0
            for a in U:
                add = ex * pts[a] // pu
                room = L_CAP_SAT - tot[a]
                if add > room: ex2 += add - room; add = room
                tot[a] += add
            if ex2 == ex: break
            ex = ex2
        for a in Aus:
            Ls[a] = base[a]; Lg[a] = gen[a]; tot_ = tot[a]
            # split total back proportionally base/gen for ledger lines
            if base[a] + gen[a] > 0 and tot_ != base[a] + gen[a]:
                Ls[a] = tot_ * base[a] // (base[a] + gen[a]); Lg[a] = tot_ - Ls[a]
    return dict(aur=aur, w4=w4, ql=ql, Ls=Ls, Lg=Lg, pool_base=pool_base, fy_bits=fy_bits)


def total_cap(pvb, td, ov, L):
    n = len(pvb); cuts = [[] for _ in range(n)]
    pvb, td, ov = pvb[:], td[:], ov[:]
    for i in range(n):
        over = td[i] + pvb[i] + ov[i] + L[i] - T_CAP_SAT
        for name, arr in (("DIFF", td), ("PVB", pvb), ("OVERRIDE", ov)):
            if over <= 0: break
            c = min(arr[i], over)
            if c > 0:
                arr[i] -= c; over -= c; cuts[i].append((name, -c))
    return pvb, td, ov, cuts


def compute(fx):
    A = attribute(fx); R = ranks(A); D = differential(A, R); Lr = aurum_L(fx, A, R)
    Ltot = [Lr["Ls"][i] + Lr["Lg"][i] for i in range(len(A["ids"]))]
    pvb, td, ov, cuts = total_cap(D["pvb"], D["td"], D["ov"], Ltot)
    out = {"fixture": fx["id"], "rules": "spec v2.1", "period_rule": fx.get("period_rule", "locks_26_25"),
           "aurum_window": fx.get("aurum_window", "store_fy"), "aurum_window_cycles": Lr["fy_bits"],
           "pool_base_bv": Lr["pool_base"], "unattributed_bv": A["unattributed"], "units": {"bv": "BV (int)", "money": "satang (int)"},
           "bos": {}}
    if A["store_cust"] or A["store_own"]:           # store-sourced BV logged separately (owner accounts are shown apart in reports)
        owners = {x["id"] for x in fx["nodes"] if x.get("owner")}
        out["store_sourced_bv"] = {k: {"customer_bv_raw": A["store_cust"].get(k, 0), "own_bv": A["store_own"].get(k, 0), "owner": k in owners}
                                   for k in sorted(set(A["store_cust"]) | set(A["store_own"]))}
    for i, k in enumerate(A["ids"]):
        lines = []
        for typ, amt, pay in (("RETAIL", A["retail"][i], True), ("PVB", pvb[i], True), ("DIFF", td[i], True),
                              ("OVERRIDE", ov[i], True), ("LEAD_STEWARD", Lr["Ls"][i], True), ("LEAD_GEN", Lr["Lg"][i], True),
                              ("FORFEIT", D["forfeit"][i], False)):
            if amt: lines.append({"type": typ, "satang": amt, "payable": pay})
        for src, amt in cuts[i]:
            lines.append({"type": "CAP_CUT", "satang": amt, "payable": False, "src": src})
        out["bos"][k] = {
            "stats": {"rank": RANKS[R["rk"][i]] if R["rk"][i] >= 0 else None, "team_ok": bool(R["teamok"][i]),
                      "own_bv": A["own"][i], "customer_bv": A["cust"][i], "pcv": A["pcv"][i], "pcv_raw": A["pcv_raw"][i],
                      "capped_bv": A["capped"][i], "gbv": R["gbv"][i], "arc": A["arc"][i], "ql": Lr["ql"][i],
                      "aurum": bool(Lr["aur"][i]), "retail_carry_next_cycle_satang": A["retail_carry"][i]},
            "lines": lines,
            "paid_satang": sum(x["satang"] for x in lines if x["payable"])}
    return out


# ------------------------------------------------------------------ CLI
def load_fixtures():
    import importlib.util
    spec = importlib.util.spec_from_file_location("fixtures_src", os.path.join(GOLD, "fixtures_src.py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m.FIXTURES


def build():
    for fx in load_fixtures():
        exp = compute(fx)
        json.dump({"input": fx, "expected": exp}, open(os.path.join(GOLD, fx["id"] + ".json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        print("wrote", fx["id"])


def check():
    bad = 0
    for fx in load_fixtures():
        p = os.path.join(GOLD, fx["id"] + ".json")
        g = json.load(open(p, encoding="utf-8"))
        exp = compute(g["input"])
        ok = exp == g["expected"]
        bad += not ok
        tot = sum(b["paid_satang"] for b in exp["bos"].values())
        print(f"{'OK  ' if ok else 'FAIL'} {fx['id']:32s} pool_base={exp['pool_base_bv']:>8} unattributed={exp['unattributed_bv']:>5} "
              f"paid={tot / 100:>12,.2f} THB  aurum_window={exp['aurum_window']}({exp['aurum_window_cycles']})")
    print("GOLDEN", "PASSED" if bad == 0 else f"FAILED ({bad})")
    return bad == 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    if cmd == "build": build()
    else: sys.exit(0 if check() else 1)
