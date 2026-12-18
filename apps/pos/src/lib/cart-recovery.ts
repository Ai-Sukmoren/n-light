// Store only product references and the attempt key, never member or payment information.
export type CartLine = { sku: string; qty: number };
export type CartDraft = { key: string; lines: CartLine[]; submitted: boolean; savedAt: number };
const MAX_AGE = 12 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function decodeCartDraft(raw: string | null, now = Date.now()): CartDraft | null {
  if (!raw || raw.length > 6144) return null;
  try {
    const x = JSON.parse(raw) as Partial<CartDraft> | null;
    if (!x || typeof x.savedAt !== "number" || !Number.isSafeInteger(x.savedAt) ||
        x.savedAt > now || now - x.savedAt > (x.submitted === true ? 14 * MAX_AGE : MAX_AGE) || typeof x.key !== "string" ||
        !uuid.test(x.key) || typeof x.submitted !== "boolean" || !Array.isArray(x.lines) || x.lines.length > 80) return null;
    if (!x.lines.length && !x.submitted) return null;
    const seen = new Set<string>(), lines: CartLine[] = [];
    for (const l of x.lines) {
      if (!l || typeof l.sku !== "string" || !/^[A-Za-z0-9_.-]{1,64}$/.test(l.sku) ||
          seen.has(l.sku.toUpperCase()) || typeof l.qty !== "number" || !Number.isFinite(l.qty) ||
          l.qty < 0.01 || l.qty > 999 || Math.abs(l.qty * 100 - Math.round(l.qty * 100)) > 1e-8) return null;
      seen.add(l.sku.toUpperCase()); lines.push({ sku: l.sku, qty: l.qty });
    }
    return { key: x.key, lines, submitted: x.submitted, savedAt: x.savedAt };
  } catch { return null; }
}
