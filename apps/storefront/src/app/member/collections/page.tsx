import type { Metadata } from "next";
import Link from "next/link";
import { db, myCollections } from "@nlight/db/public";
import { requireMember } from "@/lib/member";
import { createCollectionAction } from "../actions";

export const metadata: Metadata = { title: "ชุดสินค้าของฉัน", robots: { index: false } };

export default async function Collections() {
  const m = await requireMember();
  const list = myCollections(db(), m.id);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/member" className="text-forest-700 underline">← หน้าสมาชิก</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">ชุดสินค้าของฉัน</h1>
      <form action={createCollectionAction} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input name="title" required maxLength={80} placeholder="ชื่อชุด เช่น ของใช้ในบ้านที่ฉันใช้ทุกวัน" aria-label="ชื่อชุดสินค้า" className="flex-1 rounded-xl border border-ivory-300 bg-white px-4 py-3" />
        <button className="min-h-12 rounded-full bg-forest px-6 font-bold text-ivory">สร้างชุดใหม่</button>
      </form>
      <ul className="mt-6 space-y-2">
        {list.map((c) => (
          <li key={c.id} className="rounded-xl bg-white p-4 ring-1 ring-ivory-300">
            <Link href={`/member/collections/${c.id}`} className="font-bold text-forest underline">{c.title}</Link>
            <p className="text-sm text-ink/65">{c.skus.length} รายการ · {c.status === "published" ? "เผยแพร่แล้ว" : "ฉบับร่าง"}</p>
          </li>
        ))}
        {list.length === 0 && <li className="text-ink/60">ยังไม่มีชุดสินค้า</li>}
      </ul>
    </div>
  );
}
