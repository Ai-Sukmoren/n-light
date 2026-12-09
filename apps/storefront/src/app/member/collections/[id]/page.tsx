import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { MemberProduct, PublicProduct } from "@nlight/catalog";
import { db, myCollection } from "@nlight/db/public";
import { GRID, ProductCard } from "@/components/ProductCard";
import { getMemberCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { formatPrice, localSize } from "@/lib/i18n/shared";
import { requireMember } from "@/lib/member";
import { siteUrl } from "@/lib/store";
import { CollectionEditor } from "./CollectionEditor";

/** Drops BV/PV so the friend-facing preview is exactly what the public link shows. */
const publicView = ({ bv: _bv, pvDeci: _pvDeci, ...rest }: MemberProduct): PublicProduct => (void _bv, void _pvDeci, rest);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.member.editTitle, robots: { index: false } };
}

export default async function EditCollection({ params }: { params: Promise<{ id: string }> }) {
  const m = await requireMember();
  const c = myCollection(db(), m.id, Number((await params).id));
  if (!c) notFound();
  // Member-only list (carries PV/BV). The preview below renders public cards from the same rows, without points.
  const catalog = await getMemberCatalog();
  const chosen = c.skus.map((s) => catalog.find((p) => p.sku === s)).filter((p) => p !== undefined);
  const shareUrl = siteUrl(`/c/${c.slug}`);
  const { lang, t } = await getT();
  const M = t.member;
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
      <Link href="/member/collections" className="text-forest-700 underline">← {M.collections}</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">{M.editTitle}</h1>
      <CollectionEditor
        collection={{ id: c.id, title: c.title, intro: c.intro, status: c.status, skus: c.skus }}
        products={catalog.map((p) => ({ sku: p.sku, name: p.name, size: localSize(p.size, lang), price: formatPrice(p.priceSatang, lang), bv: p.bv, pvDeci: p.pvDeci }))}
        pointsNote={t.points}
        shareUrl={shareUrl}
      />
      <section className="mt-10" aria-labelledby="preview">
        <h2 id="preview" className="text-xl font-bold text-forest">{M.preview}</h2>
        <div className="mt-3 rounded-sm bg-white/70 p-5 ring-1 ring-ivory-300">
          <p className="font-display text-2xl font-bold text-forest">{c.title}</p>
          {c.intro && <p className="mt-1 text-ink/80">{c.intro}</p>}
          <p className="mt-1 text-sm text-ink/60">{M.by(m.display_name, m.member_code)}</p>
          <ul className={`${GRID} mt-4`}>
            {chosen.map((p) => <li key={p.sku} className="flex"><ProductCard product={publicView(p)} lang={lang} /></li>)}
          </ul>
          {chosen.length === 0 && <p className="text-ink/60">{M.noneChosen}</p>}
        </div>
      </section>
    </div>
  );
}
