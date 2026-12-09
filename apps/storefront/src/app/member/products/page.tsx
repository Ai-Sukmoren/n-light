import type { Metadata } from "next";
import Link from "next/link";
import { categories } from "@nlight/catalog/categories";
import { formatBaht } from "@nlight/catalog/money";
import { formatBv, formatPv } from "@nlight/catalog/points";
import { matchScore } from "@nlight/catalog/search";
import { POINTS_NOTE } from "@/components/PointsBadge";
import { getMemberCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "สินค้าสำหรับสมาชิก", robots: { index: false } };

/** Signed-in members only: getMemberCatalog() sends anonymous visitors to the login page before reading any product. */
export default async function MemberProducts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const all = await getMemberCatalog();
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const rows = (q ? all.filter((p) => matchScore(p, q) > 0) : all).sort(
    (a, b) =>
      categories.findIndex((c) => c.slug === a.category) - categories.findIndex((c) => c.slug === b.category) ||
      a.name.localeCompare(b.name, "th"),
  );
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link href="/member" className="text-forest-700 underline">← หน้าสมาชิก</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">ราคาและ PV / BV</h1>
      <p className="mt-1 text-sm text-ink/70">
        PV / BV คือ{POINTS_NOTE} ต่อ 1 หน่วยของสินค้า ใช้ค่าเดียวกับที่ร้านบันทึกในใบเสร็จ และส่วนลดไม่ทำให้ PV / BV ลดลง
        หน้านี้แสดงเฉพาะสมาชิกที่เข้าสู่ระบบ
      </p>
      <form className="mt-4 flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="ค้นหาชื่อสินค้าหรือรหัส" className="min-h-11 flex-1 rounded-xl border border-ivory-300 bg-white px-4" aria-label="ค้นหาสินค้า" />
        <button className="min-h-11 rounded-full bg-forest px-5 font-bold text-ivory">ค้นหา</button>
      </form>
      <div className="mt-4 overflow-x-auto rounded-2xl bg-white ring-1 ring-ivory-300">
        <table className="w-full min-w-[520px] text-sm" data-testid="member-products">
          <thead>
            <tr className="text-left text-ink/65">
              <th className="p-3 font-normal">สินค้า</th>
              <th className="text-right font-normal">ราคา</th>
              <th className="text-right font-normal">PV</th>
              <th className="p-3 text-right font-normal">BV</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.sku} className="border-t border-ivory-300">
                <td className="p-3">
                  <Link href={`/products/${encodeURIComponent(p.sku)}`} className="font-medium underline">{p.name}</Link>{" "}
                  <span className="text-ink/60">({p.size})</span>
                </td>
                <td className="text-right">{formatBaht(p.priceSatang)}</td>
                <td className="text-right">{formatPv(p.pvDeci)}</td>
                <td className="p-3 text-right">{formatBv(p.bv)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="p-4 text-ink/60">ไม่พบสินค้า</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
