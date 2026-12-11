import type { NextConfig } from "next";

// Staff POS. Listens on 127.0.0.1:4320 only. By the owner's decision it is published with Tailscale
// Funnel under POS_BASE_PATH (e.g. /n-light-staff), so staff can reach it without Tailscale; every
// page still requires a staff sign-in. Add the public host to NLIGHT_POS_ORIGINS if a proxy does not
// forward the browser's host.
const allowedOrigins = (process.env.NLIGHT_POS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const basePath = process.env.POS_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  serverExternalPackages: ["exceljs"],
  transpilePackages: ["@nlight/catalog", "@nlight/db", "@nlight/comp"],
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
