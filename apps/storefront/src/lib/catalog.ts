import { connection } from "next/server";
import { readProducts, publicProducts, memberProducts } from "@nlight/catalog";
import { requireMember } from "@/lib/member";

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

/**
 * The same product list WITH BV/PV, for signed-in members only. It checks the member session itself
 * (an anonymous caller is redirected to the login page before any product is read), so a page cannot
 * show points by forgetting to check. Public pages must keep using getPublicCatalog(), which has no BV/PV.
 */
export async function getMemberCatalog() {
  await requireMember();
  await connection();
  const { products } = await readProducts();
  return memberProducts(products, { includeSamples: process.env.NODE_ENV !== "production" });
}
