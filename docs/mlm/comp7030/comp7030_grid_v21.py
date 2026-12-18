#!/usr/bin/env python3
"""Grid v2 vs v2.1 (Spec v2.1, 10 Dec 2026). Sizes 10k / 50k / 100k x 4 shapes x churn 3/5/8% x seeds.
Variants: v2, v21 (default: LOCKS period 26->25, Aurum window = store FY), v21_rolling (Aurum rolling 12),
(v21_walkin10 removed in v2.1.2: D17 tag rules replaced, see comp7030_grid_v212.py). Writes comp7030_grid_v21.json."""
import json, sys, time, itertools
from multiprocessing import Pool
from comp7030_grid import job

def jobs():
    J = []
    shapes = ["balanced", "lopsided_0.9", "deep", "wide"]
    for v in ["v2", "v21", "v21_rolling"]:
        for sh, n, ch in itertools.product(shapes, [10000, 50000, 100000], [0.03, 0.05, 0.08]):
            for sd in range(2):
                J.append(dict(tag="G21", shape=sh, n=n, churn=ch, seed=100 + sd, variant_name=v))
    return J

if __name__ == "__main__":
    J = jobs(); t0 = time.time()
    with Pool(6) as p: res = p.map(job, J, chunksize=1)
    print(f"{len(J)} runs in {time.time()-t0:.0f}s", flush=True)
    json.dump(dict(res=res), open("comp7030_grid_v21.json", "w"), default=float)
    print("saved comp7030_grid_v21.json")
