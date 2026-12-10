// Tree helpers over index arrays (no recursion).

/** Parent index per node (-1 = root). Throws on unknown sponsors or cycles. */
export function parentIndex(ids: string[], sponsors: (string | null)[]): number[] {
  const ix = new Map(ids.map((k, i) => [k, i]));
  if (ix.size !== ids.length) throw new Error("duplicate node id");
  const parent = sponsors.map((s, i) => {
    if (!s) return -1;
    const p = ix.get(s);
    if (p === undefined) throw new Error(`unknown sponsor ${s} of ${ids[i]}`);
    return p;
  });
  depths(parent); // cycle check
  return parent;
}

export function depths(parent: number[]): number[] {
  const n = parent.length;
  return parent.map((_, i) => {
    let p = parent[i], d = 0;
    while (p >= 0) {
      d++; p = parent[p];
      if (d > n) throw new Error("sponsor cycle");
    }
    return d;
  });
}

/** Deepest first; ties keep index order (same as Python's stable sorted(key=-depth)). */
export function bottomUp(parent: number[]): number[] {
  const d = depths(parent);
  return [...parent.keys()].sort((a, b) => d[b] - d[a]);
}

export function children(parent: number[]): number[][] {
  const kids: number[][] = parent.map(() => []);
  parent.forEach((p, i) => { if (p >= 0) kids[p].push(i); });
  return kids;
}
