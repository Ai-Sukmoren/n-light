import Link from "next/link";
import { db, getSale, lineNetPaidSatang, type RefundMethod } from "@nlight/db";
import { formatBaht, thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { ReturnForm } from "./ReturnForm";
import { VoidSaleForm } from "./VoidSaleForm";

export const metadata = { title: "คืนสินค้า / ยกเลิกบิล" };

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ receipt?: string }> }) {
  const user = await requireStaff();
  const receipt = ((await searchParams).receipt ?? "").trim().toUpperCase();
  const sale = receipt ? getSale(db(), receipt) : null;
  const defaultRefundMethod: RefundMethod =
    sale?.payment_method === "card" ? "card" : sale?.payment_method === "transfer" ? "transfer" : "cash";
  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-bold text-forest">คืนสินค้า / ยกเลิกบิล</h1>
      <p className="text-sm text-ink/70">คืนได้เฉพาะสินค้าที่อยู่ในใบเสร็จเดิม ระบบคืนเงินตามยอดจ่ายจริงหลังหักส่วนลดและคูปอง</p>
      <form className="mt-4 flex gap-2">
        <input name="receipt" defaultValue={receipt} placeholder="เลขที่ใบเสร็จ เช่น NL000001" className="w-64 rounded-lg border border-forest/25 bg-white px-3 py-2" aria-label="เลขที่ใบเสร็จ" />
        <button className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-5 py-2 text-ivory">ค้นหา</button>
      </form>
      {receipt && !sale && <p role="alert" className="mt-4 text-red-800">ไม่พบใบเสร็จ {receipt}</p>}
      {sale && (
        <section className="mt-5 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
          <p className="text-sm">
            <Link href={`/receipt/${sale.receipt_no}`} className="font-medium underline">{sale.receipt_no}</Link> · {thaiDateTime(sale.created_at)} · ยอดสุทธิ{" "}
            {formatBaht(sale.total_satang)}
            {sale.coupon_code && ` · คูปอง ${sale.coupon_code} (−${formatBaht(sale.coupon_discount_satang)})`}
            {sale.seller_code && ` · สมาชิกผู้แนะนำ ${sale.seller_code}`}
          </p>
          {sale.voided_at ? (
            <p role="status" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              บิลนี้ถูกยกเลิกทั้งบิล (Void) แล้วเมื่อ {thaiDateTime(sale.voided_at)}
              {sale.voided_by_name ? ` โดย ${sale.voided_by_name}` : ""}
              {sale.void_reason ? ` · เหตุผล: ${sale.void_reason}` : ""}
            </p>
          ) : (
            <>
              <ReturnForm
                receiptNo={sale.receipt_no}
                defaultMethod={defaultRefundMethod}
                lines={sale.lines.map((l) => ({
                  id: l.id, name: l.name, size: l.size, sku: l.sku,
                  qty: l.qty / 100, returned: l.returned_qty / 100,
                  paidSatang: lineNetPaidSatang(l),
                }))}
              />
              {user.role === "manager" && sale.returns.length === 0 && (
                <VoidSaleForm receiptNo={sale.receipt_no} hasCoupon={Boolean(sale.coupon_code)} />
              )}
            </>
          )}
          {sale.returns.length > 0 && (
            <div className="mt-4 border-t border-forest/10 pt-3 text-sm">
              <p className="font-medium">การคืนก่อนหน้า</p>
              {sale.returns.map((r) => (
                <p key={r.id}>
                  <Link href={`/returns/${r.return_no}`} className="underline">{r.return_no}</Link> · {thaiDateTime(r.created_at)} · {formatBaht(r.refund_total_satang)} · {r.handled_by}
                </p>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
