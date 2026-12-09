import { connection } from "next/server";
import { readProducts, sellableProducts, type Product } from "@nlight/catalog";
import type { PricedItem } from "@nlight/db";

/** The same product list and prices as the website; includes in-store-only rows. */
export async function getSellable(): Promise<{ products: Product[]; errors: string[] }> {
  await connection();
  const { products, errors } = await readProducts();
  return { products: sellableProducts(products, { includeSamples: process.env.NODE_ENV !== "production" }), errors };
}

export async function priceLookup() {
  const { products } = await getSellable();
  const bySku = new Map(products.map((p) => [p.sku, p]));
  return (sku: string): PricedItem | undefined => {
    const p = bySku.get(sku);
    if (!p) return undefined;
    return {
      name: p.name,
      size: p.size,
      priceSatang: p.priceSatang,
      bv: p.bv,
      pvDeci: p.pvDeci,
      memberCapPct: p.memberCapPct,
      boCapPct: p.boCapPct,
      simulationOnly: p.simulationOnly,
      allowFractionalQty: p.simulationOnly || p.size.includes("กรัม"),
    };
  };
}
