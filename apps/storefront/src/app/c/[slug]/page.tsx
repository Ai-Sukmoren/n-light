import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, publishedCollection } from "@nlight/db/public";
import { ButtonLink } from "@/components/ButtonLink";
import { GRID, ProductCard } from "@/components/ProductCard";
import { getPublicCatalog } from "@/lib/catalog";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  if (!/^[a-z0-9_-]{4,32}$/.test(slug)) return null;
  return publishedCollection(db(), slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).slug);
  return c ? { title: c.title, description: c.intro || `ชุดสินค้าแนะนำจากสมาชิก N-light` } : { title: "ไม่พบชุดสินค้า" };
}

/** A member's shared collection. Items are re-checked against the public catalog on every view. */
export default async function SharedCollection({ params }: Props) {
  const c = await load((await params).slug);
  if (!c) notFound();
  const catalog = await getPublicCatalog();
  const items = c.skus.map((s) => catalog.find((p) => p.sku === s)).filter((p) => p !== undefined);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-sm font-medium text-forest-500">ชุดสินค้าแนะนำจากสมาชิก N-light</p>
      <h1 className="mt-1 font-display text-3xl font-bold text-forest sm:text-4xl">{c.title}</h1>
      {c.intro && <p className="mt-3 max-w-2xl text-lg text-ink/80">{c.intro}</p>}
      <p className="mt-2 text-sm text-ink/65" data-testid="referrer">แนะนำโดย {c.display_name} · รหัสสมาชิก {c.member_code}</p>
      <ul className={`${GRID} mt-6`}>
        {items.map((p) => <li key={p.sku} className="flex"><ProductCard product={p} refCode={c.member_code} /></li>)}
      </ul>
      {items.length === 0 && <p className="mt-6 text-ink/65">สินค้าในชุดนี้ไม่ได้แสดงบนเว็บไซต์แล้ว</p>}
      <div className="mt-10 rounded-3xl bg-white/70 p-5 ring-1 ring-ivory-300">
        <p className="text-ink/80">ราคาที่แสดงคือราคาขายปลีกที่ร้าน หากซื้อที่ร้านและต้องการให้ร้านบันทึกรหัสสมาชิกนี้ในใบเสร็จ แจ้งรหัส <b>{c.member_code}</b> กับพนักงานได้ค่ะ</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/products">ดูสินค้าทั้งหมด</ButtonLink>
          <ButtonLink href="/contact" variant="secondary">เยี่ยมชมร้าน</ButtonLink>
        </div>
      </div>
    </div>
  );
}
