import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Noto_Serif_Thai } from "next/font/google";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { NavProgress } from "@/components/NavProgress";
import { getPublicCatalog } from "@/lib/catalog";
import "./globals.css";

const thai = Noto_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "700"], variable: "--font-thai" });
const thaiSerif = Noto_Serif_Thai({ subsets: ["thai", "latin"], weight: ["500", "700"], variable: "--font-thai-serif" });

export const metadata: Metadata = {
  title: { default: "N-light ร้านของใช้และผลิตภัณฑ์ดูแลตัวเอง กรุงเทพฯ", template: "%s | N-light" },
  description:
    "ร้าน N-light ในกรุงเทพฯ จำหน่ายผลิตภัณฑ์สมุนไพร ผลิตภัณฑ์ดูแลผิว และของใช้ประจำวัน ค้นหาสินค้าและดูราคาก่อนมาที่ร้านได้",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f2e8" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const entries = (await getPublicCatalog()).map(({ sku, name, size, category }) => ({ sku, name, size, category }));
  return (
    <html lang="th" data-scroll-behavior="smooth" className={`${thai.variable} ${thaiSerif.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <Suspense>
          <NavProgress />
        </Suspense>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          ข้ามไปยังเนื้อหา
        </a>
        <SiteHeader entries={entries} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
