import Link from "next/link";
import { db, movementsFor, stockLevels } from "@nlight/db";
import { ActionForm } from "@/components/FormStatus";
import { thaiDateTime } from "@/lib/format";
import { getSellable } from "@/lib/products";
import { requireStaff } from "@/lib/session";
import { countAction, receiveAction } from "./actions";

export const metadata = { title: "สต็อก" };

const REASON: Record<string, string> = { sale: "ขาย", return: "รับคืน", receive: "รับเข้า", count: "ปรับยอดจากการนับ" };

export default async function StockPage({ searchParams }: { searchParams: Promise<{ sku?: string }> }) {
  const user = await requireStaff();
  const { sku } = await searchParams;
  const { products } = await getSellable();
  const levels = stockLevels(db());
  const selected = products.find((p) => p.sku === sku);
  const input = "mt-1 w-full rounded-lg border border-forest/25 bg-white px-3 py-2";
  const skuSelect = (
    <label className="block text-sm">
      สินค้า
      <select name="sku" required defaultValue={selected?.sku ?? ""} className={input}>
        <option value="" disabled>เลือกสินค้า</option>
        {products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
      </select>
    </label>
  );

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-forest">สต็อกสินค้า</h1>
      {user.role === "manager" && (
        <Link href="/stock/broccoli" prefetch={false} className="inline-block rounded-lg border border-forest/25 bg-white px-3 py-2 text-sm text-forest">
          ดูสต็อก Broccoli
        </Link>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <ActionForm action={receiveAction} submit="บันทึกรับเข้า" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
          <h2 className="font-bold">รับสินค้าเข้า</h2>
          {skuSelect}
          <label className="block text-sm">จำนวน (ทศนิยม 2 ตำแหน่งได้สำหรับกรัม)<input name="qty" type="number" min={0.01} step={0.01} required className={input} /></label>
          <label className="block text-sm">หมายเหตุ (เช่น เลขใบส่งของ)<input name="note" className={input} /></label>
        </ActionForm>
        {user.role === "manager" ? (
          <ActionForm action={countAction} submit="บันทึกยอดที่นับได้" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
            <h2 className="font-bold">ปรับยอดจากการนับสต็อก (ผู้จัดการ)</h2>
            {skuSelect}
            <label className="block text-sm">จำนวนที่นับได้จริง<input name="counted" type="number" min={0} step={0.01} required className={input} /></label>
            <label className="block text-sm">เหตุผล<input name="note" required className={input} placeholder="เช่น นับสต็อกสิ้นเดือน / สินค้าเสียหาย" /></label>
          </ActionForm>
        ) : (
          <p className="rounded-2xl bg-white p-4 text-sm text-ink/70 ring-1 ring-forest/10">การปรับยอดจากการนับสต็อกทำได้เฉพาะผู้จัดการ</p>
        )}
      </div>

      <table className="w-full rounded-2xl bg-white text-sm ring-1 ring-forest/10">
        <thead><tr className="text-left text-ink/70"><th className="p-2 font-normal">รหัส</th><th className="font-normal">สินค้า</th><th className="font-normal">บนเว็บ</th><th className="p-2 text-right font-normal">คงเหลือ</th></tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.sku} className="border-t border-forest/10">
              <td className="p-2"><Link href={`/stock?sku=${encodeURIComponent(p.sku)}`} className="underline">{p.sku}</Link></td>
              <td>{p.name} <span className="text-ink/60">({p.size})</span></td>
              <td>{p.public ? "แสดง" : "เฉพาะหน้าร้าน"}</td>
              <td className={`p-2 text-right font-medium ${(levels.get(p.sku) ?? 0) === 0 ? "text-red-700" : ""}`}>{levels.get(p.sku) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {selected && (
        <section className="rounded-2xl bg-white p-4 ring-1 ring-forest/10">
          <h2 className="font-bold">ความเคลื่อนไหว {selected.sku} · {selected.name}</h2>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {movementsFor(db(), selected.sku).map((m, i) => (
                <tr key={i} className="border-t border-forest/10">
                  <td className="py-1.5">{thaiDateTime(m.created_at)}</td>
                  <td>{REASON[m.reason] ?? m.reason}</td>
                  <td className={m.delta < 0 ? "text-red-700" : "text-forest-700"}>{m.delta > 0 ? `+${m.delta / 100}` : m.delta / 100}</td>
                  <td>
                    {m.receipt_no && <Link className="underline" href={`/receipt/${m.receipt_no}`}>{m.receipt_no}</Link>}
                    {m.return_no && <Link className="underline" href={`/returns/${m.return_no}`}>{m.return_no}</Link>}
                    {m.note}
                  </td>
                  <td className="text-ink/60">{m.by_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
