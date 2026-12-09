import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { MemberProduct, PublicProduct } from "@nlight/catalog";
import { db, myCollection } from "@nlight/db/public";
import { GRID, ProductCard } from "@/components/ProductCard";
import { getMemberCatalog } from "@/lib/catalog";
import { requireMember } from "@/lib/member";
import { siteUrl } from "@/lib/store";
import { CollectionEditor } from "./CollectionEditor";

/** Drops BV/PV so the friend-facing preview is exactly what the public link shows. */
const publicView = ({ bv: _bv, pvDeci: _pvDeci, ...rest }: MemberProduct): PublicProduct => (void _bv, void _pvDeci, rest);

export const metadata: Metadata = { title: "แก้ไขชุดสินค้า", robots: { index: false } };

export default async function EditCollection({ params }: { params: Promise<{ id: string }> }) {
  const m = await requireMember();
  const c = myCollection(db(), m.id, Number((await params).id));
  if (!c) notFound();
  // Member-only list (carries PV/BV). The preview below renders public cards from the same rows, without points.
  const catalog = await getMemberCatalog();
  const chosen = c.skus.map((s) => catalog.find((p) => p.sku === s)).filter((p) => p !== undefined);
  const shareUrl = siteUrl(`/c/${c.slug}`);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/member/collections" className="text-forest-700 underline">← ชุดสินค้าของฉัน</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">แก้ไขชุดสินค้า</h1>
      <CollectionEditor
        collection={{ id: c.id, title: c.title, intro: c.intro, status: c.status, skus: c.skus }}
        products={catalog.map((p) => ({ sku: p.sku, name: p.name, size: p.size, priceSatang: p.priceSatang, bv: p.bv, pvDeci: p.pvDeci }))}
        shareUrl={shareUrl}
      />
      <section className="mt-10" aria-labelledby="preview">
        <h2 id="preview" className="text-xl font-bold text-forest">ตัวอย่างที่เพื่อนจะเห็น (ตามที่บันทึกล่าสุด)</h2>
        <div className="mt-3 rounded-3xl bg-white/70 p-5 ring-1 ring-ivory-300">
          <p className="font-display text-2xl font-bold text-forest">{c.title}</p>
          {c.intro && <p className="mt-1 text-ink/80">{c.intro}</p>}
          <p className="mt-1 text-sm text-ink/60">แนะนำโดย {m.display_name} ({m.member_code})</p>
          <ul className={`${GRID} mt-4`}>
            {chosen.map((p) => <li key={p.sku} className="flex"><ProductCard product={publicView(p)} /></li>)}
          </ul>
          {chosen.length === 0 && <p className="text-ink/60">ยังไม่ได้เลือกสินค้า</p>}
        </div>
      </section>
    </div>
  );
}
