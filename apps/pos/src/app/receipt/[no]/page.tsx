import Link from "next/link";
import { notFound } from "next/navigation";
import { orPending, store, validTaxId } from "@nlight/catalog/store";
import { db, getSale } from "@nlight/db";
import { PrintButton } from "@/components/PrintButton";
import { formatBaht, thaiDateTime } from "@/lib/format";
import { NON_VAT_NOTICE, RECEIPT_TITLE } from "@/lib/receipt-text";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "ใบเสร็จ" };

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ no: string }>; searchParams: Promise<{ new?: string; dup?: string }> }) {
  await requireStaff();
  const [{ no }, sp] = await Promise.all([params, searchParams]);
  const sale = getSale(db(), decodeURIComponent(no));
  if (!sale) notFound();
  const returned = sale.lines.some((l) => l.returned_qty > 0);

  return (
    <div className="mx-auto max-w-sm">
      <div className="no-print mb-4 space-y-3">
        {sp.dup && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">การขายนี้ถูกบันทึกไว้แล้วก่อนหน้า ระบบไม่ได้บันทึกซ้ำ</p>}
        {sp.new && !sp.dup && <p className="rounded-lg bg-sage px-3 py-2 text-sm text-forest">บันทึกการขายแล้ว ตัดสต็อกเรียบร้อย</p>}
        <div className="flex flex-wrap gap-2">
          <PrintButton />
          <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 ring-1 ring-forest/30">ขายรายการต่อไป</Link>
          <Link href={`/returns?receipt=${sale.receipt_no}`} className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 ring-1 ring-forest/30">คืนสินค้าจากใบเสร็จนี้</Link>
        </div>
      </div>

      <article className="bg-white p-5 text-[13px] leading-relaxed shadow-sm ring-1 ring-forest/10 print:p-0 print:shadow-none print:ring-0" data-testid="receipt">
        <header className="text-center">
          <p className="text-lg font-bold">{store.name}</p>
          <p>{orPending(store.legalName)}</p>
          <p>ที่อยู่ {orPending(store.address)}</p>
          <p>โทร {orPending(store.phone)}</p>
          <p>เลขประจำตัวผู้เสียภาษี {orPending(validTaxId(store.taxId))}</p>
          <p className="mt-2 font-bold">{RECEIPT_TITLE}</p>
        </header>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3">
          <dt>เลขที่</dt><dd data-testid="receipt-no">{sale.receipt_no}</dd>
          <dt>วันที่</dt><dd>{thaiDateTime(sale.created_at)}</dd>
          <dt>พนักงาน</dt><dd>{sale.cashier_name}</dd>
          {sale.customer_code && (<><dt>สมาชิกผู้ซื้อ</dt><dd>{sale.customer_code}</dd></>)}
          {sale.seller_code && (<><dt>สมาชิกผู้แนะนำ</dt><dd>{sale.seller_code}</dd></>)}
        </dl>
        <table className="mt-3 w-full border-y border-dashed border-ink/40">
          <thead>
            <tr className="text-left"><th className="py-1 font-medium">รายการ</th><th className="py-1 text-right font-medium">จำนวนเงิน</th></tr>
          </thead>
          <tbody>
            {sale.lines.map((l) => {
              const qty = l.qty / 100;
              const qtyLabel = Number.isInteger(qty) ? String(qty) : qty.toFixed(2);
              return (
              <tr key={l.id} className="align-top">
                <td className="py-1">
                  {l.name} <span className="text-ink/60">({l.size})</span>
                  {l.simulation ? <span className="text-ink/50"> · จำลอง</span> : null}
                  <br />
                  <span className="text-ink/70">
                    {qtyLabel} × {formatBaht(l.unit_price_satang)}
                    {l.discount_pct > 0 ? ` (ลด ${l.discount_pct}%)` : ""} · {l.sku}
                    {l.bv > 0 ? ` · BV ${l.points}` : ""}
                  </span>
                </td>
                <td className="py-1 text-right">{formatBaht(l.line_total_satang)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3">
          <dt>รวม</dt><dd className="text-right">{formatBaht(sale.subtotal_satang)}</dd>
          {sale.discount_satang - sale.coupon_discount_satang > 0 && (<><dt>ส่วนลด</dt><dd className="text-right">−{formatBaht(sale.discount_satang - sale.coupon_discount_satang)}</dd></>)}
          {sale.coupon_discount_satang > 0 && (<><dt>คูปอง Founding Wave 1{sale.coupon_code ? " (" + sale.coupon_code + ")" : ""}</dt><dd className="text-right" data-testid="receipt-coupon">−{formatBaht(sale.coupon_discount_satang)}</dd></>)}
          <dt className="font-bold">ยอดชำระ</dt><dd className="text-right font-bold" data-testid="receipt-total">{formatBaht(sale.total_satang)}</dd>
          <dt>{sale.payment_method === "card" ? "ชำระด้วยบัตรเครดิต" : sale.payment_method === "transfer" ? "ชำระด้วย QR" : "รับเงินสด"}</dt>
          <dd className="text-right">{formatBaht(sale.cash_received_satang ?? sale.total_satang)}</dd>
          {sale.split_transfer_satang !== null && <>
            <dt>ส่วนเงินสด</dt><dd className="text-right">{formatBaht(sale.total_satang - sale.split_transfer_satang)}</dd>
            <dt>ส่วน QR</dt><dd className="text-right">{formatBaht(sale.split_transfer_satang)}</dd>
          </>}
          {sale.change_satang !== null && (<><dt>เงินทอน</dt><dd className="text-right">{formatBaht(sale.change_satang)}</dd></>)}
        </dl>
        {returned && (
          <section className="mt-3 border-t border-dashed border-ink/40 pt-2">
            <p className="font-medium">มีการคืนสินค้าจากใบเสร็จนี้</p>
            {sale.returns.map((r) => (
              <p key={r.id}>
                <Link href={`/returns/${r.return_no}`} className="underline">{r.return_no}</Link> · {thaiDateTime(r.created_at)} · คืนเงิน {formatBaht(r.refund_total_satang)}
              </p>
            ))}
          </section>
        )}
        <footer className="mt-4 text-center text-ink/70">
          <p>ขอบคุณที่อุดหนุน {store.name}</p>
          <p className="text-[11px]">{NON_VAT_NOTICE}</p>
        </footer>
      </article>
    </div>
  );
}
