"""Source definitions of the golden fixtures (deterministic, hand-built).  Run: python golden_engine.py build"""
S300 = 30_000   # 300 THB paid -> counts for ARC

def line(id, bv, **kw):
    d = {"id": id, "bv": bv, "paid_satang": kw.pop("paid_satang", S300)}
    d.update(kw); return d

FIXTURES = []

# 1. Differential + soft breakaway + override, one generation
def big_r3(x, sp=None):
    """A qualified R3: own 4,500 + 10 customers x 3,000 (RR ~87%, ARC 10) + 3 legs each with a C1 (GBV 400k)."""
    nodes = [{"id": x, **({"sponsor": sp} if sp else {})}]
    sales = [line(f"{x}-own", 4500, buyer=x, buyer_tier="BO")]
    for k in range(10):
        sales.append(line(f"{x}-c{k}", 3000, buyer_tier="NONE", sponsor_attr=x, customer=f"{x}-k{k}"))
    for j in (1, 2, 3):
        nodes.append({"id": f"{x}L{j}", "sponsor": x})
        sales.append(line(f"{x}L{j}-own", 800000, buyer=f"{x}L{j}", buyer_tier="BO"))
    return nodes, sales

nA, sA = big_r3("A")
nB, sB = big_r3("B", "A")
FIXTURES.append({
  "id": "g01_diff_breakaway", "title": "A (R3 qualified) over B (R3 qualified): soft breakaway 14.5% at B, 0.5% override to A (one generation)",
  "nodes": nA + nB, "sales": sA + sB,
})

# 2. D19 customer cap floor on integer BV
FIXTURES.append({
  "id": "g02_customer_cap_floor", "title": "D19: lim = floor(30% x PCV_raw); one big customer capped, excess becomes Own BV; ARC still counted",
  "nodes": [{"id": "A"}, {"id": "B", "sponsor": "A"}],
  "sales": [
    line("s1", 1000, buyer="B", buyer_tier="BO"),
    line("c1", 2500, buyer_tier="NONE", sponsor_attr="B", customer="big"),
    line("c2", 333, buyer_tier="NONE", sponsor_attr="B", customer="small"),
    line("s2", 2000, buyer="A", buyer_tier="BO")],
})

# 3. D2 attribution (online links); v2.1.2: the POS tag / walk-in OTP-tag rules are removed (see g10 for the store POS)
FIXTURES.append({
  "id": "g03_attribution_walkin", "title": "D2: My Shop > referral > sponsor (no POS tag, v2.1.2); MEMBER unattributed -> nearest BO upline; NONE with no link -> nobody",
  "nodes": [{"id": "A"}, {"id": "B", "sponsor": "A"}],
  "members": {"M1": "B", "M2": "M3", "M3": "A"},
  "sales": [
    line("m1", 300, buyer="M1", buyer_tier="MEMBER"),                                         # MEMBER, no link -> B
    line("m2", 200, buyer="M2", buyer_tier="MEMBER"),                                         # MEMBER -> M3 (member) -> A
    line("n1", 900, buyer_tier="NONE"),                                                      # NONE no link -> nobody
    line("n2", 700, buyer_tier="NONE"),                                                      # NONE no link -> nobody
    line("o1", 600, buyer_tier="NONE", my_shop="A", customer="k1"),                           # My Shop -> A
    line("o2", 250, buyer_tier="NONE", referral="A", customer="k2"),
    line("o3", 350, buyer_tier="NONE", sponsor_attr="B", check="OWN_MATCH", retail_satang=5000),  # failed check -> own BV
    line("s1", 1000, buyer="A", buyer_tier="BO")],
})

# 4. +F forfeit: ranked BO failing RR / ARC
FIXTURES.append({
  "id": "g04_forfeit_gate", "title": "+F: B ranked by volume but fails RR (no customers) -> team D forfeited to company, downline compresses past B",
  "nodes": [{"id": "A"}, {"id": "B", "sponsor": "A"}, {"id": "C", "sponsor": "B"}],
  "sales": [
    line("s1", 5000, buyer="B", buyer_tier="BO"),
    line("s2", 3000, buyer="C", buyer_tier="BO"), line("c1", 2000, buyer_tier="NONE", sponsor_attr="C", customer="c-k1"),
    line("c2", 1500, buyer_tier="NONE", sponsor_attr="A", customer="a-k1"), line("s3", 1500, buyer="A", buyer_tier="BO")],
})

# 5. Aurum store FY vs rolling 12 (D3 QL needs teamOk, D12 Aurum month needs teamOk)
# A: own 4,500 + 10 customers; three direct legs Q1, Q2 (R1+, teamOk) and Q3 (R1+ by volume but only own buying -> not teamOk)
nodes = [{"id": "A"}]; sales = [line("a-own", 4500, buyer="A", buyer_tier="BO")]
for k in range(10):
    sales.append(line(f"a-c{k}", 3000, buyer_tier="NONE", sponsor_attr="A", customer=f"A-k{k}"))
for j in (1, 2):
    nodes += [{"id": f"Q{j}", "sponsor": "A"}, {"id": f"Q{j}D", "sponsor": f"Q{j}"}, {"id": f"Q{j}E", "sponsor": f"Q{j}"}]
    sales.append(line(f"q{j}", 4500, buyer=f"Q{j}", buyer_tier="BO"))
    for k in range(10):
        sales.append(line(f"q{j}k{k}", 3000, buyer_tier="NONE", sponsor_attr=f"Q{j}", customer=f"Q{j}-c{k}"))
    sales.append(line(f"q{j}d", 1200000, buyer=f"Q{j}D", buyer_tier="BO"))
    for k in range(10):   # 2nd leg: qualified A3 (own + 10 customers) -> Q{j} has 2 legs >= A3 -> R1
        sales.append(line(f"q{j}ek{k}", 2000, buyer_tier="NONE", sponsor_attr=f"Q{j}E", customer=f"Q{j}E-c{k}"))
    sales.append(line(f"q{j}e", 450000, buyer=f"Q{j}E", buyer_tier="BO"))
# third direct leg Q3: R1+ by volume (2 legs) but only own buying -> RR 0 -> not teamOk -> not QL (D3)
nodes += [{"id": "Q3", "sponsor": "A"}, {"id": "Q3D", "sponsor": "Q3"}, {"id": "Q3E", "sponsor": "Q3"}]
sales.append(line("q3", 1200000, buyer="Q3", buyer_tier="BO"))
sales.append(line("q3d", 600000, buyer="Q3D", buyer_tier="BO"))
sales.append(line("q3e", 500000, buyer="Q3E", buyer_tier="BO"))
hist = {"A": {"aurum_prev": [1] * 11, "ql_prev": [1] * 11},
        "Q1": {"ql_prev": [1] * 11}, "Q2": {"ql_prev": [1] * 11}, "Q3": {"ql_prev": [1] * 11}}
FIXTURES.append({"id": "g05_aurum_store_fy_early", "title": "Aurum window = store FY, 3rd cycle of FY (fy_cycle_index 2): only 3 cycles count -> A not Aurum II, no L",
                 "aurum_window": "store_fy", "fy_cycle_index": 2, "nodes": nodes, "sales": sales, "history": hist})
FIXTURES.append({"id": "g06_aurum_rolling12_same_input", "title": "Same input as g05 but aurum_window = rolling12 (comparison only): 12 cycles count -> A is Aurum",
                 "aurum_window": "rolling12", "fy_cycle_index": 2, "nodes": nodes, "sales": sales, "history": hist})
FIXTURES.append({"id": "g07_aurum_store_fy_late", "title": "Store FY, last cycle of FY (fy_cycle_index 11): full 12 cycles count -> A is Aurum, L base paid; Q3 is R1+ but fails teamOk so not QL (D3)",
                 "aurum_window": "store_fy", "fy_cycle_index": 11, "nodes": nodes, "sales": sales, "history": hist})

# 6. Retail carry + returns
FIXTURES.append({
  "id": "g08_retail_carry_returns", "title": "Retail on bills whose 15-day window is open at close (25th) carries to next cycle; returned-before-close bill absent",
  "nodes": [{"id": "A"}, {"id": "B", "sponsor": "A"}],
  "sales": [
    line("r1", 600, buyer_tier="NONE", sponsor_attr="B", customer="k1", retail_satang=9000),
    line("r2", 800, buyer_tier="MEMBER", sponsor_attr="B", customer="k2", retail_satang=800, return_window_open_at_close=True),
    line("s1", 1500, buyer="B", buyer_tier="BO"), line("s2", 1500, buyer="A", buyer_tier="BO")],
})

# 9. D19 retail on over-cap BV: the over-cap part of a customer's BV moves to Own BV and earns no retail margin
FIXTURES.append({
  "id": "g09_d19_retail_over_cap", "title": "D19: customer 'big' BV 2,500 > lim = floor(30% x 3,833) = 1,149 -> excess 1,351 Own BV, no retail on it; "
                                          "retail kept = floor(retail x 1,149 / 2,500). 'small' 333 < lim keeps full retail. "
                                          "big's second bill has its return window open at close -> its kept retail carries to next cycle",
  "nodes": [{"id": "A"}, {"id": "B", "sponsor": "A"}],
  "sales": [
    line("s1", 1000, buyer="B", buyer_tier="BO"),
    line("c1", 1500, buyer_tier="NONE", sponsor_attr="B", customer="big", retail_satang=22500),
    line("c1b", 1000, buyer_tier="MEMBER", sponsor_attr="B", customer="big", retail_satang=1000, return_window_open_at_close=True),
    line("c2", 333, buyer_tier="NONE", sponsor_attr="B", customer="small", retail_satang=5000),
    line("s2", 2000, buyer="A", buyer_tier="BO")],
})

# 10. D17 "E2" (Spec v2.1.2, 11 Dec 2026): store POS. No BO field at the counter. Identified MEMBER -> Customer BV to the sponsor bound at
# signup (nearest active BO upline if the sponsor is not a BO / is suspended), NO retail margin; BO self purchase -> Own BV;
# unidentified / non-member -> nobody. the designated owner admin account is the only POS-role account allowed to be a BO; its store BV is logged separately.
FIXTURES.append({
  "id": "g10_store_pos_e2", "title": "D17 E2 store POS: identified member -> sponsor BV (retail forced 0); sponsor member -> nearest BO upline; suspended BO sponsor -> next BO up; "
                                  "BO self purchase -> Own BV; unidentified member / non-member -> nobody; designated owner admin account store BV logged separately; online retail still pays",
  "nodes": [{"id": "OWNER", "owner": True, "pos_role": "admin"}, {"id": "A", "sponsor": "OWNER"}, {"id": "B", "sponsor": "A"},
            {"id": "SB", "sponsor": "B", "suspended": True}],
  "members": {"M1": "B", "M2": "M3", "M3": "A", "M4": "SB", "M5": "OWNER"},
  "sales": [
    line("so1", 1000, buyer="B", buyer_tier="BO", channel="store"),                                    # BO buys for self in store -> Own BV (B)
    line("st1", 600, buyer="M1", buyer_tier="MEMBER", channel="store", identified=True, customer="M1", retail_satang=9000),   # -> B, retail 0
    line("st2", 400, buyer="M2", buyer_tier="MEMBER", channel="store", identified=True, customer="M2", retail_satang=6000),   # M2 -> M3 (member) -> A
    line("st3", 500, buyer="M4", buyer_tier="MEMBER", channel="store", identified=True, customer="M4", retail_satang=7500),   # sponsor SB suspended -> B
    line("st4", 300, buyer="M5", buyer_tier="MEMBER", channel="store", identified=True, customer="M5", retail_satang=4500),   # -> owner account OWNER (logged apart)
    line("st5", 700, buyer="M1", buyer_tier="MEMBER", channel="store", identified=False, retail_satang=10500),                 # unidentified -> nobody
    line("st6", 800, buyer_tier="NONE", channel="store", retail_satang=12000),                                                 # non-member -> nobody
    line("on1", 400, buyer_tier="NONE", sponsor_attr="B", customer="k1", retail_satang=6000),                                  # online link: retail pays
    line("sa", 1500, buyer="A", buyer_tier="BO"), line("sai", 1500, buyer="OWNER", buyer_tier="BO")],
})
