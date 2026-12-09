import type { MetadataRoute } from "next";
import { db, publishedCollectionSlugs } from "@nlight/db/public";
import { getPublicCatalog } from "@/lib/catalog";
import { siteUrl } from "@/lib/store";

/** Public pages only: products come from the public catalog, which never includes cannabis flowers or in-store-only items. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["/", "/products", "/about", "/contact"].map((p) => ({ url: siteUrl(p === "/" ? "" : p) || "/" }));
  const products = (await getPublicCatalog()).map((p) => ({ url: siteUrl(`/products/${encodeURIComponent(p.sku)}`) }));
  let collections: { url: string; lastModified: string }[] = [];
  try {
    collections = publishedCollectionSlugs(db()).map((c) => ({ url: siteUrl(`/c/${c.slug}`), lastModified: c.updated_at }));
  } catch (e) {
    console.error("sitemap: collections unavailable", e);
  }
  return [...pages, ...products, ...collections];
}
