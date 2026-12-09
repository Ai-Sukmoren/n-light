import { connection } from "next/server";
import { readProducts, publicProducts } from "@nlight/catalog";

/**
 * Products the public site may show, read from data/products.xlsx on each request
 * (the parse is cached until the file changes). Calling connection() keeps pages
 * dynamic, so an edit in Excel appears without a rebuild.
 */
export async function getPublicCatalog() {
  await connection();
  const { products, errors } = await readProducts();
  if (errors.length) console.error(`[products.xlsx] ${errors.join(" | ")}`);
  return publicProducts(products, { includeSamples: process.env.NODE_ENV !== "production" });
}
