import Link from "next/link";
import { notFound } from "next/navigation";
import { orPending, store, validTaxId } from "@nlight/catalog/store";
import { db, getReturn } from "@nlight/db";
import { PrintButton } from "@/components/PrintButton";
import { formatBaht, thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "ใบคืนสินค้า" };

export default async function ReturnSlip({ params }: { params: Promise<{ no: string }> }) {
  await requireStaff();
  const r = getReturn(db(), decodeURIComponent((await params).no));
  if (!r) notFound();
  return (
    <div className="mx-auto max-w-sm">
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <PrintButton label="พิมพ์ใบคืนสินค้า" />
        <Link href={`/receipt/${r.receipt_no}`} className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 ring-1 ring-forest/30">ดูใบเสร็จเดิม</Link>
      </div>
      <article className="bg-white p-5 text-[13px] shadow-sm ring-1 ring-forest/10 print:p-0 print:shadow-none print:ring-0" data-testid="return-slip">
        <p className="text-center text-lg font-bold">{store.name}</p>
        <p className="text-center">{orPending(store.legalName)}</p>
        <p className="text-center">โทร {orPending(store.phone)} · เลขประจำตัวผู้เสียภาษี {orPending(validTaxId(store.taxId))}</p>
        <p className="text-center font-bold">ใบรับคืนสินค้า</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3">
          <dt>เลขที่</dt><dd>{r.return_no}</dd>
          <dt>อ้างอิงใบเสร็จ</dt><dd>{r.receipt_no}</dd>
          <dt>วันที่</dt><dd>{thaiDateTime(r.created_at)}</dd>
          <dt>ผู้รับคืน</dt><dd>{r.handled_by}</dd>
          <dt>เหตุผล</dt><dd>{r.reason}</dd>
        </dl>
        <table className="mt-3 w-full border-y border-dashed border-ink/40">
          <tbody>
            {r.lines.map((l) => (
              <tr key={l.line_no} className="align-top">
                <td className="py-1">{l.name} ({l.size}) × {l.qty / 100}<br /><span className="text-ink/60">{l.restock ? "นำกลับเข้าสต็อก" : "ไม่นำกลับเข้าสต็อก"}</span></td>
                <td className="py-1 text-right">{formatBaht(l.refund_satang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 flex justify-between font-bold"><span>คืนเงิน ({r.refund_method === "cash" ? "เงินสด" : r.refund_method === "card" ? "บัตรเครดิต" : "QR"})</span><span data-testid="refund-total">{formatBaht(r.refund_total_satang)}</span></p>
      </article>
    </div>
  );
}
