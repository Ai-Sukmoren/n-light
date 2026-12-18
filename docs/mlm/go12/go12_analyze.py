import json, numpy as np, collections, sys
R = ["pow2","volB","AND","H_leg","OR"]
g = json.load(open("go12_grid.json"))
rows = [(tuple(k), v) for k, v in g["res"]]
def agg(filt, key, rule):
    xs = [v[rule][key] for k, v in rows if filt(k) and not (isinstance(v[rule][key], float) and np.isnan(v[rule][key]))]
    return float(np.mean(xs)) if xs else float("nan")
def aggc(filt, key):
    xs = [v[key] for k, v in rows if filt(k)]
    return float(np.mean(xs)) if xs else float("nan")
def mx(filt, key, rule):
    xs = [v[rule][key] for k, v in rows if filt(k)]
    return float(np.max(xs)) if xs else float("nan")
def tab(title, filt_list, keys, fmt="{:.3f}"):
    print("##", title)
    for lab, f in filt_list:
        print(lab, "| nAurum", round(aggc(f, "nAurum"), 1), "| nR3", round(aggc(f, "nR3"), 1))
        for key in keys:
            print("   ", key.ljust(16), " ".join(f"{r}={fmt.format(agg(f,key,r))}" for r in R))
for n in (1000, 10000, 100000):
    for rho in (0.27, 0.64, 1.0, 3.0):
        f = lambda k, n=n, rho=rho: k[1] == n and k[3] == rho
        print(f"n={n} rho={rho}: nAurum {aggc(f,'nAurum'):.1f} nR3 {aggc(f,'nR3'):.1f}  Lpct " + " ".join(f"{r}={agg(f,'Lpct_mean',r):.3f}" for r in R) + "  gen_share " + " ".join(f"{r}={agg(f,'gen_share',r):.2f}" for r in R))
print("MAX pool over all runs:", max(v[r]["pool_max"] for k, v in rows for r in R), "max L pct:", max(v[r]["Lpct_max"] for k, v in rows for r in R))
print("big:")
for k, v in g["big"]:
    print(k, "nAur", round(v["nAurum"],1), "nR3", round(v["nR3"],1), {r: (round(v[r]["Lpct_mean"],3), round(v[r]["gini_pos"],2), round(v[r]["founder_L_share"],3), v[r]["Lcap_mm"], v[r]["cap2M_mm"], round(v[r]["gen_share"],2), round(v[r]["cv_median"],2)) for r in R})

print("\n===== detail 100k =====")
keys = ["Lpct_mean","nA","frac_L_pos","L_median","L_p90","L_max","gini_pos","top10_share","founder_L_share","founder_pool_share","Lcap_mm","cap2M_mm","maxgen_mean","gen_share","cv_median","mom_chg_median","unlock_flip","gen_toggle"]
for rho in (1.0, 3.0):
    for sh in ("balanced","lopsided_0.7","lopsided_0.9","wide","deep"):
        f = lambda k, rho=rho, sh=sh: k[0]==sh and k[1]==100000 and k[3]==rho
        print(f"-- 100k rho={rho} {sh}: nAurum {aggc(f,'nAurum'):.0f} nR3 {aggc(f,'nR3'):.0f}")
        for key in keys:
            print("   ", key.ljust(18), " ".join(f"{r}={agg(f,key,r):.3f}" for r in R))
print("\n===== churn effect balanced 100k rho=3 =====")
for ch in (0.03,0.05,0.08):
    f = lambda k, ch=ch: k[0]=="balanced" and k[1]==100000 and k[3]==3.0 and k[2]==ch
    print(ch, "nAur", round(aggc(f,'nAurum')), {r:(round(agg(f,'Lpct_mean',r),3), round(agg(f,'cv_median',r),3), round(agg(f,'unlock_flip',r),3), round(agg(f,'mom_chg_median',r),3)) for r in ("pow2","volB","H_leg")})
print("\n===== churn effect balanced 100k rho=1 =====")
for ch in (0.03,0.05,0.08):
    f = lambda k, ch=ch: k[0]=="balanced" and k[1]==100000 and k[3]==1.0 and k[2]==ch
    print(ch, "nAur", round(aggc(f,'nAurum')), {r:(round(agg(f,'Lpct_mean',r),3), round(agg(f,'cv_median',r),3), round(agg(f,'unlock_flip',r),3), round(agg(f,'mom_chg_median',r),3)) for r in ("pow2","volB","H_leg")})
