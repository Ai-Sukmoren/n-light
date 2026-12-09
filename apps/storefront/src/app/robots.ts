import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/store";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/member`] },
    sitemap: siteUrl("/sitemap.xml"),
  };
}
