import type { Metadata } from "next";
import Link from "next/link";
import { categories } from "@nlight/catalog/categories";
import { formatBv, formatPv } from "@nlight/catalog/points";
import { matchScore } from "@nlight/catalog/search";
import { getMemberCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { formatPrice, localSize } from "@/lib/i18n/shared";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.member.productsTitle, robots: { index: false } };
}

/** Signed-in members only: getMemberCatalog() sends anonymous visitors to the login page before reading any product. */
export default async function MemberProducts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const all = await getMemberCatalog();
  const { lang, t } = await getT();
  const M = t.member;
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const rows = (q ? all.filter((p) => matchScore(p, q) > 0) : all).sort(
    (a, b) =>
      categories.findIndex((c) => c.slug === a.category) - categories.findIndex((c) => c.slug === b.category) ||
      a.name.localeCompare(b.name, lang),
  );
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
      <Link href="/member" className="text-forest-700 underline">{M.back}</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">{M.productsH1}</h1>
      <p className="mt-1 text-sm text-ink/70">
        {M.productsNote(t.points)}
      </p>
      <form className="mt-4 flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder={M.productsSearch} className="min-h-11 flex-1 rounded-xl border border-ivory-300 bg-white px-4" aria-label={M.searchLabel} />
        <button className="min-h-11 rounded-full bg-forest px-5 font-bold text-ivory">{M.search}</button>
      </form>
      <div className="mt-4 overflow-x-auto border border-forest/10 bg-white/80">
        <table className="w-full min-w-[520px] text-sm" data-testid="member-products">
          <thead>
            <tr className="text-left text-ink/65">
              <th className="p-3 font-normal">{M.productCols[0]}</th>
              <th className="text-right font-normal">{M.productCols[1]}</th>
              <th className="text-right font-normal">PV</th>
              <th className="p-3 text-right font-normal">BV</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.sku} className="border-t border-ivory-300">
                <td className="p-3">
                  <Link href={`/products/${encodeURIComponent(p.sku)}`} className="font-medium underline">{p.name}</Link>{" "}
                  <span className="text-ink/60">({localSize(p.size, lang)})</span>
                </td>
                <td className="text-right">{formatPrice(p.priceSatang, lang)}</td>
                <td className="text-right">{formatPv(p.pvDeci)}</td>
                <td className="p-3 text-right">{formatBv(p.bv)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="p-4 text-ink/60">{M.noProducts}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
