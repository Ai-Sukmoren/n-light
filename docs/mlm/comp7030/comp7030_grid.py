#!/usr/bin/env python3
"""Grid driver for comp7030_sim.py. Writes comp7030_grid.json (summaries only, small)."""
import json, sys, time, itertools
from multiprocessing import Pool
import comp7030_sim as S

def job(a):
    kw = dict(a)
    tag = kw.pop("tag")
    r = S.run(**kw)
    r = {k: v for k, v in r.items() if not k.startswith("_")}
    r["tag"] = tag
    return r

def jobs():
    J = []
    shapes = ["balanced", "lopsided_0.9", "deep", "wide"]
    # A: spec as written, full grid
    for sh, n, ch in itertools.product(shapes, [1000, 10000, 100000], [0.03, 0.05, 0.08]):
        for sd in range({1000: 4, 10000: 3, 100000: 2}[n]):
            J.append(dict(tag="A", shape=sh, n=n, churn=ch, seed=100 + sd, variant_name="spec"))
    # B: variants / counterfactuals (churn 5%)
    for v in ["spec+F", "nogate", "noleg", "lockonly", "T1", "T1+F", "T2+F"]:
        for sh, n in itertools.product(shapes, [10000, 100000]):
            for sd in range(2):
                J.append(dict(tag="B", shape=sh, n=n, churn=0.05, seed=100 + sd, variant_name=v))
    # D: gaming - family-account fake customers (1 = everyone, 2 = sell-nothing buyers only)
    for v in ["spec", "spec+F"]:
        for fm in [1, 2]:
            for sh, n in itertools.product(["balanced", "lopsided_0.9", "deep"], [10000, 100000]):
                J.append(dict(tag="D", shape=sh, n=n, churn=0.05, seed=100, variant_name=v, fake_mode=fm))
    # E: behaviour-mix sensitivity (share of sell-nothing buyers 70% / 25%)
    for v in ["spec", "spec+F"]:
        for nm, sp in [("pess", [0.70, 0.18, 0.09, 0.03]), ("opt", [0.25, 0.35, 0.28, 0.12])]:
            for sh in ["balanced", "deep"]:
                J.append(dict(tag="E_" + nm, shape=sh, n=100000, churn=0.05, seed=100, variant_name=v, seg_p=sp))
    return J

def jobs_v2():
    """Spec v2 grid: same sizes/shapes/churn as v1 + 20k (~10k active BOs), ARC/RR/cap alternatives,
    gaming with the anti-fake controls on (detect = share of fake family accounts caught), behaviour mix."""
    J = []
    shapes = ["balanced", "lopsided_0.9", "deep", "wide"]
    for sh, n, ch in itertools.product(shapes, [1000, 10000, 20000, 100000], [0.03, 0.05, 0.08]):
        for sd in range({1000: 4, 10000: 3, 20000: 2, 100000: 2}[n]):
            J.append(dict(tag="A2", shape=sh, n=n, churn=ch, seed=100 + sd, variant_name="v2"))
    for v in ["v2_arc888", "v2_arc10", "v2_arcv1", "v2_rr40", "v2_cap25", "v2_cap40", "v2_cap50", "v2_nocap", "spec+F"]:
        for sh, n in itertools.product(shapes, [10000, 100000]):
            for sd in range(2):
                J.append(dict(tag="B2", shape=sh, n=n, churn=0.05, seed=100 + sd, variant_name=v))
    for fm, det in itertools.product([1, 2, 3, 4], [0.0, 0.7, 0.9]):
        for sh, n in itertools.product(["balanced", "lopsided_0.9", "deep"], [10000, 100000]):
            J.append(dict(tag="D2", shape=sh, n=n, churn=0.05, seed=100, variant_name="v2", fake_mode=fm, detect=det))
            if det == 0.7: J.append(dict(tag="D2nocap", shape=sh, n=n, churn=0.05, seed=100, variant_name="v2_nocap", fake_mode=fm, detect=det))
    for nm, sp in [("pess", [0.70, 0.18, 0.09, 0.03]), ("opt", [0.25, 0.35, 0.28, 0.12])]:
        for sh in ["balanced", "deep"]:
            J.append(dict(tag="E2_" + nm, shape=sh, n=100000, churn=0.05, seed=100, variant_name="v2", seg_p=sp))
    return J

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "comp7030_grid.json"
    if len(sys.argv) > 2 and sys.argv[2] == "v2":
        J = jobs_v2(); t0 = time.time()
        with Pool(6) as p: res = p.map(job, J, chunksize=1)
        print(f"{len(J)} runs in {time.time()-t0:.0f}s", flush=True)
        big = []
        for sh in ["balanced", "deep"]:
            t1 = time.time(); big.append(job(dict(tag="M2", shape=sh, n=1_000_000, churn=0.05, seed=7, variant_name="v2")))
            print("1M", sh, f"{time.time()-t1:.0f}s", flush=True)
        json.dump(dict(res=res, big=big), open(out, "w"), default=float)
        print("saved", out); sys.exit(0)
    J = jobs(); t0 = time.time()
    with Pool(6) as p: res = p.map(job, J, chunksize=1)
    print(f"{len(J)} runs in {time.time()-t0:.0f}s", flush=True)
    big = []
    for v in ["spec", "spec+F"]:
        t1 = time.time()
        big.append(job(dict(tag="M", shape="balanced", n=1_000_000, churn=0.05, seed=7, variant_name=v)))
        print("1M", v, f"{time.time()-t1:.0f}s", flush=True)
    t1 = time.time()
    big.append(job(dict(tag="M", shape="deep", n=1_000_000, churn=0.05, seed=7, variant_name="spec")))
    print("1M deep spec", f"{time.time()-t1:.0f}s", flush=True)
    json.dump(dict(res=res, big=big), open(out, "w"), default=float)
    print("saved", out)
