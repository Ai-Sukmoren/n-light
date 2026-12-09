import { connection } from "next/server";
import { readProducts, sellableProducts, type Product } from "@nlight/catalog";

/** The same product list and prices as the website; includes in-store-only rows. */
export async function getSellable(): Promise<{ products: Product[]; errors: string[] }> {
  await connection();
  const { products, errors } = await readProducts();
  return { products: sellableProducts(products, { includeSamples: process.env.NODE_ENV !== "production" }), errors };
}

export async function priceLookup() {
  const { products } = await getSellable();
  const bySku = new Map(products.map((p) => [p.sku, p]));
  return (sku: string) => {
    const p = bySku.get(sku);
    return p && { name: p.name, size: p.size, priceSatang: p.priceSatang };
  };
}
