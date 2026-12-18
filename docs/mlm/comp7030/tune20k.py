import itertools, json
from multiprocessing import Pool
import comp7030_sim as S
def job(a):
    r = S.run(**a); return {k: v for k, v in r.items() if not k.startswith("_")}
if __name__ == "__main__":
    J = [dict(shape=sh, n=20000, churn=ch, seed=100 + sd, variant_name=v) for v in ["v2", "v2_arc888", "v2_arc10", "v2_arcv1", "v2_rr40"]
         for sh, ch, sd in itertools.product(["balanced", "lopsided_0.9", "deep", "wide"], [0.03, 0.05, 0.08], [0, 1])]
    with Pool(6) as p: R = p.map(job, J, chunksize=1)
    json.dump(R, open("tune20k.json", "w"), default=float)
    for v in ["v2", "v2_arc888", "v2_arc10", "v2_arcv1", "v2_rr40"]:
        rs = [r for r in R if r["variant"] == v]
        inb = sum(r["ps_roll3_min"] >= .65 and r["ps_roll3_max"] <= .85 for r in rs)
        lo = sum(r["ps_roll3_min"] < .65 for r in rs); hi = sum(r["ps_roll3_max"] > .85 for r in rs)
        mean = sum(r["product_share"] for r in rs) / len(rs)
        print(f"{v:10s} n=20k runs={len(rs)} in-band={inb} below65={lo} above85={hi} PS12m mean={100*mean:.1f} roll3min={100*min(r['ps_roll3_min'] for r in rs):.1f} roll3max={100*max(r['ps_roll3_max'] for r in rs):.1f} founder mean={100*sum(r['founder_share'] for r in rs)/len(rs):.1f} pool={sum(r['pct_bv']['pool'] for r in rs)/len(rs):.2f}")
