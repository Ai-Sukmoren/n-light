import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Noto_Sans_Thai, Noto_Serif_Thai } from "next/font/google";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { NavProgress } from "@/components/NavProgress";
import { PageTransition } from "@/components/PageTransition";
import { LangProvider } from "@/components/Prefs";
import { getPublicCatalog } from "@/lib/catalog";
import { getT, getTheme } from "@/lib/i18n/server";
import "./globals.css";

const thai = Noto_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "700"], variable: "--font-thai", display: "swap" });
/** Latin italic for the English tagline only (Thai serifs have no true italic). */
const latinSerif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500"], style: ["italic"], variable: "--font-latin-serif", display: "swap", preload: false });
const thaiSerif = Noto_Serif_Thai({ subsets: ["thai", "latin"], weight: ["500", "700"], style: ["normal"], variable: "--font-thai-serif", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: { default: t.meta.title, template: "%s | N-light" }, description: t.meta.description };
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  const light = "#f7f4ec";
  const dark = "#101511";
  return {
    width: "device-width",
    initialScale: 1,
    themeColor: theme
      ? theme === "dark" ? dark : light
      : [{ media: "(prefers-color-scheme: dark)", color: dark }, { media: "(prefers-color-scheme: light)", color: light }],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await getT();
  const theme = await getTheme();
  const entries = (await getPublicCatalog()).map(({ sku, name, size, category }) => ({ sku, name, size, category }));
  return (
    <html lang={lang} data-theme={theme} data-scroll-behavior="smooth" className={`${thai.variable} ${thaiSerif.variable} ${latinSerif.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <LangProvider lang={lang}>
        <Suspense>
          <NavProgress />
        </Suspense>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          {t.meta.skip}
        </a>
        <SiteHeader entries={entries} />
        <main id="main" className="flex-1">
          <PageTransition>{children}</PageTransition>
        </main>
        <SiteFooter />
        </LangProvider>
      </body>
    </html>
  );
}
