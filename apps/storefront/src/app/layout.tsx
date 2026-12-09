import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Noto_Sans_Thai, Noto_Serif_Thai } from "next/font/google";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { NavProgress } from "@/components/NavProgress";
import { PageTransition } from "@/components/PageTransition";
import { getPublicCatalog } from "@/lib/catalog";
import "./globals.css";

const thai = Noto_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "700"], variable: "--font-thai", display: "swap" });
/** Latin italic for the English tagline only (Thai serifs have no true italic). */
const latinSerif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500"], style: ["italic"], variable: "--font-latin-serif", display: "swap", preload: false });
const thaiSerif = Noto_Serif_Thai({ subsets: ["thai", "latin"], weight: ["500", "700"], style: ["normal"], variable: "--font-thai-serif", display: "swap" });

export const metadata: Metadata = {
  title: { default: "N-light · สิ่งดี ๆ ที่เติมเต็มทุกวัน | ร้านของใช้และไลฟ์สไตล์ กรุงเทพฯ", template: "%s | N-light" },
  description:
    "N-light ร้านของใช้และไลฟ์สไตล์ในกรุงเทพฯ ดูสินค้า ราคาขายปลีก และรายละเอียดร้านได้ก่อนแวะมาเลือกซื้อที่ร้าน",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f4ec" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const entries = (await getPublicCatalog()).map(({ sku, name, size, category }) => ({ sku, name, size, category }));
  return (
    <html lang="th" data-scroll-behavior="smooth" className={`${thai.variable} ${thaiSerif.variable} ${latinSerif.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <Suspense>
          <NavProgress />
        </Suspense>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          ข้ามไปยังเนื้อหา
        </a>
        <SiteHeader entries={entries} />
        <main id="main" className="flex-1">
          <PageTransition>{children}</PageTransition>
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
