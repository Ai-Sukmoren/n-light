import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { PosNav } from "@/components/PosNav";
import { currentStaff } from "@/lib/session";
import "./globals.css";

const thai = Noto_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "700"], variable: "--font-thai" });

export const metadata: Metadata = {
  title: { default: "N-light POS", template: "%s | N-light POS" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentStaff();
  return (
    <html lang="th" className={thai.variable}>
      <body className="min-h-dvh font-sans antialiased">
        {user && <PosNav user={user} />}
        <main className="nl-app mx-auto max-w-6xl px-4 py-5">{children}</main>
      </body>
    </html>
  );
}
