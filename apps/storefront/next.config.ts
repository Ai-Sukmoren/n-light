import type { NextConfig } from "next";

// Public path prefix when the storefront is mounted under a sub-path
// (e.g. Tailscale Funnel at https://host.ts.net/n-light). Empty = site root.
const basePath = process.env.STOREFRONT_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs"],
  transpilePackages: ["@nlight/catalog", "@nlight/db", "@nlight/comp"],
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  poweredByHeader: false,
  images: { qualities: [75, 85] },
  // Website v1 aliases: /catalog and /auth are not separate pages.
  async redirects() {
    return [
      { source: "/catalog", destination: "/products", permanent: true },
      { source: "/auth", destination: "/member/login", permanent: true },
    ];
  },
};

export default nextConfig;
