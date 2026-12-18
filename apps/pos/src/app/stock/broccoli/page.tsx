import Link from "next/link";
import { readProducts } from "@nlight/catalog";
import { readBroccoliStock } from "@nlight/db";
import { thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { RefreshStock } from "./refresh";

export const metadata = { title: "สต็อก Broccoli" };

const count = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export default async function BroccoliStockPage() {
  await requireStaff("manager");
  const snapshot = readBroccoliStock();
  const catalog = snapshot.status === "ready" ? await readProducts() : null;
  const bySku = new Map(catalog?.products.filter((product) => !product.sample).map((product) => [product.sku, product]));
  const rows = snapshot.status === "ready" ? snapshot.rows : [];

  return (
    <main className="space-y-4">
      <Link href="/stock" className="text-sm underline">กลับสต็อก N-Light</Link>
      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-forest">สต็อก Broccoli</h1>
          <RefreshStock />
        </div>
        <p className="text-sm text-ink/70">มุมมองอ่านอย่างเดียวจาก Broccoli ไม่ได้เพิ่มสต็อก N-Light และไม่ได้เปิดขายจากยอดนี้</p>
        {snapshot.status !== "ready" ? (
          <p role="status" className="text-sm text-ink/70">{snapshot.status === "disabled"
            ? "ยังไม่ได้เชื่อมแหล่งสต็อก Broccoli"
            : "อ่านสต็อก Broccoli ไม่ได้ในขณะนี้ จึงไม่แสดงยอดเก่า"}</p>
        ) : (
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><dt className="text-ink/70">อ่านจาก Broccoli เมื่อ</dt><dd>{thaiDateTime(snapshot.observedAt)}</dd></div>
            <div><dt className="text-ink/70">เคลื่อนไหวสต็อกล่าสุด</dt><dd>{snapshot.lastMovementAt ? thaiDateTime(snapshot.lastMovementAt) : "ไม่พบเวลา"}</dd></div>
            <div><dt className="text-ink/70">จำนวนรายการ</dt><dd>{count.format(rows.length)}</dd></div>
          </dl>
        )}
      </section>

      {snapshot.status === "ready" && (rows.length ? (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-forest/10">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-ink/70">
              <th scope="col" className="p-3 font-normal">รหัส</th>
              <th scope="col" className="p-3 font-normal">สินค้า</th>
              <th scope="col" className="p-3 text-right font-normal">คงเหลือ</th>
              <th scope="col" className="p-3 font-normal">หน่วย</th>
            </tr></thead>
            <tbody>{rows.map(({ sku, centiQty }) => {
              const product = bySku.get(sku);
              const unit = product?.size === "กรัม" ? "กรัม" : product?.size === "1 ชิ้น" ? "ชิ้น" : "ไม่ระบุ";
              return (
                <tr key={sku} className="border-t border-forest/10">
                  <td className="whitespace-nowrap p-3">{sku}</td>
                  <td className="p-3">{product?.name ?? "ยังไม่พบชื่อใน N-Light"}</td>
                  <td className="p-3 text-right tabular-nums">{count.format(centiQty / 100)}</td>
                  <td className="whitespace-nowrap p-3">{unit}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="text-sm text-ink/70">ยังไม่มีรายการสต็อกใน Broccoli</p>)}
    </main>
  );
}
