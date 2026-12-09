import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

/** Optional gitignored cost file for profit-floor checks. Missing → skip floor. */
export function costsFile() {
  return path.resolve(
    process.env.NLIGHT_COSTS_CSV ?? path.join(/* turbopackIgnore: true */ process.cwd(), "../../data/costs.local.csv"),
  );
}

/** sku → cost in baht. Empty map when the file is absent. */
export function loadCosts(file = costsFile()): Map<string, number> {
  if (!existsSync(file)) return new Map();
  const text = readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return new Map();
  const headers = lines[0].split(",").map((h) => h.trim());
  const skuIdx = headers.indexOf("sku");
  const costIdx = headers.indexOf("cost");
  if (skuIdx < 0 || costIdx < 0) return new Map();
  const out = new Map<string, number>();
  for (const line of lines.slice(1)) {
    const cols = line.split(",");
    const sku = (cols[skuIdx] ?? "").trim();
    const cost = Number(cols[costIdx]);
    if (sku && Number.isFinite(cost)) out.set(sku, cost);
  }
  return out;
}
