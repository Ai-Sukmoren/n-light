import Link from "next/link";
import { dailySummary, db, listRules, memberAttribution, todayInBangkok } from "@nlight/db";
import { formatBaht, thaiDate, thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "สรุปยอด" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireStaff("manager");
  const q = (await searchParams).date;
  const date = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : todayInBangkok();
  const d = dailySummary(db(), date);
  const attribution = memberAttribution(db());
  const rules = listRules(db());
  const card = "min-w-0 overflow-x-auto rounded-2xl border border-neutral-200 bg-white p-4";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-950">สรุปยอดประจำวัน</h1>
          <p className="text-sm text-ink/70">{thaiDate(date)} (เวลากรุงเทพฯ)</p>
        </div>
        <form className="flex flex-wrap gap-2">
          <input type="date" name="date" defaultValue={date} className="rounded-lg border border-forest/25 bg-white px-3 py-2" aria-label="วันที่" />
          <button className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-4 py-2 text-ivory">ดู</button>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/reports/export?date=${date}`} className="inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 ring-1 ring-forest/30">ดาวน์โหลด Excel</a>
        </form>
      </div>

      <nav aria-label="งานผู้จัดการ" className="flex flex-wrap gap-2">
        <Link className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 font-medium" href="/shifts">รายงานกะ</Link>
        <Link className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 font-medium" href="/stock">สต็อก N-light</Link>
        <Link className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 font-medium" href="/stock/broccoli">ดูยอด Broccoli (อ่านอย่างเดียว)</Link>
      </nav>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="summary">
        <div className={card}><p className="text-sm text-ink/70">ยอดขาย ({d.sales.count} บิล, {d.sales.units} ชิ้น)</p><p className="text-xl font-bold">{formatBaht(d.sales.total)}</p></div>
        <div className={card}><p className="text-sm text-ink/70">คืนเงิน ({d.returns.count} ครั้ง, {d.returns.units} ชิ้น)</p><p className="text-xl font-bold text-red-800">−{formatBaht(d.returns.refunds)}</p></div>
        <div className={card}><p className="text-sm text-ink/70">ยอดสุทธิ</p><p className="text-xl font-bold text-forest" data-testid="net">{formatBaht(d.netSatang)}</p></div>
        <div className={card}><p className="text-sm text-ink/70">เงินสดในลิ้นชัก (ขาย − คืน)</p><p className="text-xl font-bold">{formatBaht(d.cashInDrawerSatang)}</p><p className="text-xs text-ink/60">QR {formatBaht(d.sales.transfer)} · บัตรเครดิต {formatBaht(d.sales.card)} · ส่วนลด {formatBaht(d.sales.discount)}</p></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="font-bold">บิลขาย</h2>
          <table className="mt-2 w-full text-sm"><tbody>
            {d.saleList.map((s) => (
              <tr key={s.receipt_no} className="border-t border-forest/10">
                <td className="py-1.5"><Link className="underline" href={`/receipt/${s.receipt_no}`}>{s.receipt_no}</Link>{s.voided_at && <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">Void</span>}</td>
                <td>{thaiDateTime(s.created_at)}</td><td>{s.cashier}</td><td>{s.seller_code ?? ""}</td>
                <td className="text-right">{formatBaht(s.total_satang)}</td>
              </tr>
            ))}
            {d.saleList.length === 0 && <tr><td className="py-2 text-ink/60">ไม่มีการขาย</td></tr>}
          </tbody></table>
        </section>
        <section className={card}>
          <h2 className="font-bold">การคืนสินค้า</h2>
          <table className="mt-2 w-full text-sm"><tbody>
            {d.returnList.map((r) => (
              <tr key={r.return_no} className="border-t border-forest/10">
                <td className="py-1.5"><Link className="underline" href={`/returns/${r.return_no}`}>{r.return_no}</Link></td>
                <td>จาก {r.receipt_no}</td><td>{r.handled_by}</td>
                <td className="text-right">{formatBaht(r.refund_total_satang)}</td>
              </tr>
            ))}
            {d.returnList.length === 0 && <tr><td className="py-2 text-ink/60">ไม่มีการคืน</td></tr>}
          </tbody></table>
        </section>
      </div>

      <section className={card}>
        <h2 className="font-bold">ยอดขายที่บันทึกให้สมาชิก (ทั้งหมด)</h2>
        <p className="text-sm text-ink/70">
          {rules.length === 0
            ? "ยังไม่มีกติกาสมาชิกที่เจ้าของอนุมัติ ระบบบันทึกยอดขายของสมาชิกแต่ละคนไว้ แต่ยังไม่คำนวณเครดิตหรือการจ่ายใด ๆ"
            : `กติกาที่อนุมัติ: ${rules.map((r) => r.version_label).join(", ")}`}
        </p>
        <table className="mt-2 w-full text-sm">
          <thead><tr className="text-left text-ink/70"><th className="py-1 font-normal">สมาชิก</th><th className="text-right font-normal">ยอดขายสุทธิ (หลังคืน)</th><th className="text-right font-normal">เครดิตที่คำนวณแล้ว</th><th className="text-right font-normal">รายการรอกติกา</th></tr></thead>
          <tbody>
            {attribution.map((a) => (
              <tr key={a.member_code} className="border-t border-forest/10">
                <td className="py-1.5">{a.member_code} · {a.display_name}</td>
                <td className="text-right">{formatBaht(a.net_basis)}</td>
                <td className="text-right">{formatBaht(a.credit)}</td>
                <td className="text-right">{a.awaiting}</td>
              </tr>
            ))}
            {attribution.length === 0 && <tr><td className="py-2 text-ink/60">ยังไม่มียอดขายผ่านสมาชิก</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
