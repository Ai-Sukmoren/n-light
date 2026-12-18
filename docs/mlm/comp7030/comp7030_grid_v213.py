#!/usr/bin/env python3
"""Grid for Spec v2.1.3 (QR-only identification at store POS, 11 Dec 2026). 10k / 50k / 100k x 4 shapes x churn 3/5/8% x 2 seeds.
store_share = 0.30 kept; store_ident_share = 0.8 (v2.1.2 default), 0.7, 0.6, 0.5; baseline v21 (= v2.1.1).
Writes comp7030_grid_v213.json (box only)."""
import json, time, itertools
from multiprocessing import Pool
from comp7030_grid import job

def jobs():
    J = []
    for v in ["v21", "v212", "v213_id70", "v213_id60", "v213_id50"]:
        for sh, n, ch in itertools.product(["balanced", "lopsided_0.9", "deep", "wide"], [10000, 50000, 100000], [0.03, 0.05, 0.08]):
            for sd in range(2):
                J.append(dict(tag="G213", shape=sh, n=n, churn=ch, seed=100 + sd, variant_name=v))
    return J

if __name__ == "__main__":
    J = jobs(); t0 = time.time()
    with Pool(7) as p: res = p.map(job, J, chunksize=1)
    print(f"{len(J)} runs in {time.time()-t0:.0f}s", flush=True)
    json.dump(dict(res=res), open("comp7030_grid_v213.json", "w"), default=float)
