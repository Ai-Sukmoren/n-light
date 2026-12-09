"use client";

import { startTransition, useActionState, useState } from "react";
import { formatBaht } from "@nlight/catalog/money";
import { CopyButton } from "@/components/CopyButton";
import { POINTS_NOTE, PointsBadge } from "@/components/PointsBadge";
import { saveCollectionAction } from "../../actions";

type Props = {
  collection: { id: number; title: string; intro: string; status: "draft" | "published"; skus: string[] };
  products: { sku: string; name: string; size: string; priceSatang: number; bv: number; pvDeci: number }[];
  shareUrl: string;
};

export function CollectionEditor({ collection: c, products, shareUrl }: Props) {
  const [message, action, pending] = useActionState(saveCollectionAction, null);
  const [published, setPublished] = useState(c.status === "published");
  const input = "mt-1 w-full rounded-xl border border-ivory-300 bg-white px-4 py-3";
  return (
    // Submitted without React's automatic form reset, so the member's choices stay on screen after saving.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-6 space-y-5"
    >
      <input type="hidden" name="id" value={c.id} />
      <label className="block">ชื่อชุด<input name="title" defaultValue={c.title} required maxLength={80} className={input} /></label>
      <label className="block">
        คำแนะนำสั้น ๆ (ไม่เกิน 300 ตัวอักษร)
        <textarea name="intro" defaultValue={c.intro} maxLength={300} rows={3} className={input} placeholder="เล่าว่าคุณใช้สินค้าเหล่านี้อย่างไร โดยไม่อ้างสรรพคุณรักษาโรค" />
      </label>
      <fieldset>
        <legend className="font-medium">เลือกสินค้า (เฉพาะสินค้าที่แสดงบนเว็บไซต์ของร้าน)</legend>
        <p className="mt-1 text-xs text-ink/65">PV / BV = {POINTS_NOTE} แสดงเฉพาะในหน้าสมาชิก ไม่แสดงในลิงก์ที่แชร์</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {products.map((p) => (
            <li key={p.sku}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-ivory-300 has-[:checked]:ring-2 has-[:checked]:ring-forest">
                <input type="checkbox" name="sku" value={p.sku} defaultChecked={c.skus.includes(p.sku)} className="size-5 accent-[#1d3a2b]" />
                <span className="flex-1">
                  {p.name} <span className="text-sm text-ink/60">({p.size})</span>
                  <span className="mt-0.5 block"><PointsBadge bv={p.bv} pvDeci={p.pvDeci} /></span>
                </span>
                <span className="text-sm font-bold text-forest">{formatBaht(p.priceSatang)}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-2 font-medium">สถานะ</legend>
        <label className="flex items-center gap-2"><input type="radio" name="status" value="draft" defaultChecked={!published} onChange={() => setPublished(false)} /> ฉบับร่าง (เห็นคนเดียว)</label>
        <label className="flex items-center gap-2"><input type="radio" name="status" value="published" defaultChecked={published} onChange={() => setPublished(true)} /> เผยแพร่ (ใครมีลิงก์ก็ดูได้)</label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="min-h-12 rounded-full bg-forest px-7 font-bold text-ivory disabled:opacity-60">{pending ? "กำลังบันทึก…" : "บันทึก"}</button>
        {message && <p role="status" className="text-forest-700">{message}</p>}
      </div>
      {c.status === "published" && (
        <div className="rounded-2xl bg-sage p-4">
          <p className="font-medium text-forest">ลิงก์สำหรับแชร์</p>
          <p className="mt-1 break-all text-sm" data-testid="share-url">{shareUrl}</p>
          <div className="mt-2"><CopyButton text={shareUrl} label="คัดลอกลิงก์" /></div>
          <p className="mt-2 text-xs text-ink/65">ลิงก์นี้แสดงชื่อและรหัสสมาชิกของคุณ ร้านจะบันทึกรหัสของคุณในใบเสร็จเฉพาะเมื่อเพื่อนซื้อสินค้าที่ร้านและแจ้งรหัสนี้กับพนักงาน</p>
        </div>
      )}
    </form>
  );
}
