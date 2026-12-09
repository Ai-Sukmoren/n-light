import type { NextConfig } from "next";

// Staff POS. Listens on 127.0.0.1:4320 only and is published to the tailnet with Tailscale Serve
// (never Funnel). Add the Serve host (e.g. "plantstism.tail453247.ts.net:9443") to
// NLIGHT_POS_ORIGINS if the proxy does not forward the browser's host.
const allowedOrigins = (process.env.NLIGHT_POS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs"],
  transpilePackages: ["@nlight/catalog", "@nlight/db"],
  poweredByHeader: false,
  experimental: { serverActions: { allowedOrigins } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
