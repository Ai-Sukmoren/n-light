# BCL → N-light category mapping

| Source (`data/bcl-products.csv` category) | Excel หมวด | slug |
|---|---|---|
| F&B, Beverages, Snacks | อาหารและเครื่องดื่ม | fnb |
| Accessories, Rolling papers, Herbal Inhaler, CBD, Herbal Balm | อุปกรณ์ | accessories |
| Broccolli Merch | ของที่ระลึก | merch |
| Flowers, Flower Strain | ดอกไม้ | flowers |

## `data/bcl-products.csv` (101 BCL SKUs, public catalog data only)

Columns: `sku, name, category, unit, price, bv, pv, member_cap_pct, bo_cap_pct, simulationOnly, stockQty`.
No cost, vendor or margin columns, and no descriptions.

- Prices, BV, PV, member/BO caps: D10 values.
- `unit` (`piece` / `gram`), `simulationOnly` and `stockQty`: from the BCL stock units list. Stock is not stored in Excel.

## Commands (from repo root)

```bash
# Write the 101 BCL SKUs into data/products.xlsx (keeps SAMPLE_* rows).
npm run products:import-bcl
npm run products:import-bcl -- path/to/bcl-products.csv     # or NLIGHT_BCL_CSV=...

# Receive initial stock from the stockQty column (skips SKUs that already have stock).
NLIGHT_SEED_USER=<existing staff username> npm run db:seed-bcl-stock
# or, to create a "seed" manager account (no default password; min 8 characters):
SEED_MANAGER_PASSWORD=<password> npm run db:seed-bcl-stock -- path/to/bcl-products.csv
```

- Flowers BCL-FLW-001..011: `จำลองเท่านั้น=ใช่`, never on the public web, POS-sellable, sold by the gram; points/PV excluded from member credits. Short description: "สินค้าในร้านเท่านั้น".
- Cost / vendor / margin: never committed. Optional gitignored `data/costs.local.csv` (columns `sku,cost`) for the profit-floor check.
