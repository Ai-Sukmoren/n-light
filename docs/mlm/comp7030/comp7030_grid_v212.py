#!/usr/bin/env python3
"""Grid for Spec v2.1.2 (D17 'E2' store POS, 11 Dec 2026). Sizes 10k / 50k / 100k x 4 shapes x churn 3/5/8% x 2 seeds.
Variants: v21 (= v2.1.1 baseline, no store channel), v212_store0 (must equal v21), v212 (30% of customer bills in store, 80% of member
store bills identified), v212_store10, v212_store60, v212_store60_id100, v212_store60_id50. Writes comp7030_grid_v212.json (box only)."""
import json, time, itertools
from multiprocessing import Pool
from comp7030_grid import job

def jobs():
    J = []
    shapes = ["balanced", "lopsided_0.9", "deep", "wide"]
    for v in ["v21", "v212_store0", "v212_store10", "v212", "v212_store60", "v212_store60_id100", "v212_store60_id50"]:
        for sh, n, ch in itertools.product(shapes, [10000, 50000, 100000], [0.03, 0.05, 0.08]):
            for sd in range(2):
                J.append(dict(tag="G212", shape=sh, n=n, churn=ch, seed=100 + sd, variant_name=v))
    return J

if __name__ == "__main__":
    J = jobs(); t0 = time.time()
    with Pool(7) as p: res = p.map(job, J, chunksize=1)
    print(f"{len(J)} runs in {time.time()-t0:.0f}s", flush=True)
    json.dump(dict(res=res), open("comp7030_grid_v212.json", "w"), default=float)
    print("saved comp7030_grid_v212.json")
