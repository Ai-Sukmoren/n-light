import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { store } from "@nlight/catalog/store";
import { bangkokDateOf, db, getShiftById, shiftCashHistory, shiftTotals } from "@nlight/db";
import { PrintButton } from "@/components/PrintButton";
import { formatBaht, thaiDate, thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "ใบสรุปปิดกะ" };

export default async function ShiftSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const conn = db();
  const shift = getShiftById(conn, id);
  if (!shift) notFound();
  if (user.role !== "manager" && shift.user_id !== user.id) redirect("/shifts");
  // CL-7 blind count: an open shift's summary would reveal the expected cash before the count is confirmed.
  if (!shift.closed_at) redirect("/shifts");
  const totals = shiftTotals(conn, shift);
  const cashMoves = shiftCashHistory(conn, shift.id);
  const date = bangkokDateOf(shift.opened_at);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <PrintButton label="พิมพ์สรุปปิดกะ" />
        <a href={`${basePath}/shifts/export?id=${shift.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium ring-1 ring-forest/30">
          ดาวน์โหลด CSV กะนี้
        </a>
        <Link href="/shifts" className="inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2.5 text-sm ring-1 ring-forest/30">กลับหน้ากะขาย</Link>
      </div>

      <article className="rounded-2xl bg-white p-6 text-sm shadow-sm ring-1 ring-forest/10 print:rounded-none print:p-0 print:shadow-none print:ring-0" data-testid="shift-summary">
        <header className="border-b border-dashed border-ink/30 pb-3 text-center">
          <p className="text-lg font-bold">{store.name}</p>
          <p className="font-bold">ใบสรุปปิดกะ (Shift Close Summary)</p>
          <p className="text-xs text-ink/70">วันที่ {thaiDate(date)} ({date} ICT)</p>
        </header>

        {shift.closed_at && shift.counted_satang !== null && (
          <section className="mt-4 border-y border-ink/25 py-4 text-center break-inside-avoid print:my-3 print:py-3">
            <h2 className="text-sm text-ink/70">ส่วนต่างเงินสด</h2>
            <p className={`mt-1 text-4xl font-bold leading-tight tabular-nums break-words sm:text-5xl ${totals.difference === 0 ? "text-forest" : "text-red-800"} print:text-black`}>
              {totals.difference === 0
                ? "ยอดตรง (฿0.00)"
                : (totals.difference ?? 0) > 0
                  ? `เกิน +${formatBaht(totals.difference!)}`
                  : `ขาด −${formatBaht(-totals.difference!)}`}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div><dt className="text-ink/70">เงินสดที่ระบบคาดไว้</dt><dd className="font-medium">{formatBaht(totals.expected)}</dd></div>
              <div><dt className="text-ink/70">เงินสดที่นับได้จริง</dt><dd className="font-medium">{formatBaht(shift.counted_satang)}</dd></div>
            </dl>
          </section>
        )}

        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink/70">กะ</dt><dd className="font-medium">กะ #{shift.id}</dd>
          <dt className="text-ink/70">พนักงาน</dt><dd>{shift.display_name}</dd>
          <dt className="text-ink/70">สถานะ</dt><dd>{shift.closed_at ? "ปิดกะแล้ว" : "เปิดอยู่"}</dd>
          <dt className="text-ink/70">เวลาเปิดกะ</dt><dd>{thaiDateTime(shift.opened_at)}</dd>
          {shift.closed_at && <><dt className="text-ink/70">เวลาปิดกะ</dt><dd>{thaiDateTime(shift.closed_at)}</dd></>}
        </dl>

        <section className="mt-4 border-t border-dashed border-ink/30 pt-3">
          <h2 className="font-bold">ยอดขายแยกตามช่องทางรับเงิน</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
            <dt>Cash (เงินสด)</dt><dd className="text-right">{formatBaht(totals.cashSales)}</dd>
            <dt>QR</dt><dd className="text-right">{formatBaht(totals.transferSales)}</dd>
            <dt>Card (บัตรเครดิต)</dt><dd className="text-right">{formatBaht(totals.cardSales)}</dd>
            <dt className="border-t border-forest/10 pt-1 font-medium">รวมยอดขาย (ไม่รวม Void)</dt>
            <dd className="border-t border-forest/10 pt-1 text-right font-medium">{formatBaht(totals.cashSales + totals.transferSales + totals.cardSales)}</dd>
          </dl>
        </section>

        <section className="mt-4 border-t border-dashed border-ink/30 pt-3">
          <h2 className="font-bold">คูปอง Founding · คืนเงิน · Void</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
            <dt>คูปอง Founding ที่ใช้ ({totals.foundingCouponCount} ใบ)</dt><dd className="text-right">{formatBaht(totals.foundingCouponSatang)}</dd>
            <dt>คืนเงิน Cash</dt><dd className="text-right">−{formatBaht(totals.cashRefunds)}</dd>
            <dt>คืนเงิน QR</dt><dd className="text-right">−{formatBaht(totals.transferRefunds)}</dd>
            <dt>คืนเงิน Card</dt><dd className="text-right">−{formatBaht(totals.cardRefunds)}</dd>
            <dt className="font-medium">รวมยอดคืนเงิน</dt><dd className="text-right font-medium text-red-800">−{formatBaht(totals.totalRefunds)}</dd>
            <dt>ยอดยกเลิกทั้งบิล / Void ({totals.voidCount} บิล)</dt><dd className="text-right text-red-800">{formatBaht(totals.voidTotal)}</dd>
            <dt className="border-t border-forest/20 pt-2 text-base font-bold text-forest">ยอดสุทธิ (Net)</dt>
            <dd className="border-t border-forest/20 pt-2 text-right text-base font-bold text-forest" data-testid="shift-net">{formatBaht(totals.netSales)}</dd>
          </dl>
        </section>

        <section className="mt-4 border-t border-dashed border-ink/30 pt-3">
          <h2 className="font-bold">กระทบยอดลิ้นชักเงินสด</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
            <dt>เงินทอนตั้งต้น</dt><dd className="text-right">{formatBaht(shift.opening_satang)}</dd>
            <dt>เงินเข้า (Paid In)</dt><dd className="text-right">{formatBaht(totals.paidIn)}</dd>
            <dt>เงินออก (Paid Out)</dt><dd className="text-right">−{formatBaht(totals.paidOut)}</dd>
            <dt className="font-medium">เงินสดที่ระบบคาดไว้</dt><dd className="text-right font-medium">{formatBaht(totals.expected)}</dd>
            {shift.counted_satang !== null && (
              <>
                <dt>เงินสดที่นับได้จริง</dt><dd className="text-right">{formatBaht(shift.counted_satang)}</dd>
              </>
            )}
          </dl>
        </section>

        {cashMoves.length > 0 && (
          <section className="mt-4 border-t border-dashed border-ink/30 pt-3">
            <h2 className="font-bold">รายการเงินเข้า/ออกในกะ</h2>
            <ul className="mt-1 space-y-1 text-xs">
              {cashMoves.map((m) => (
                <li key={m.id}>{thaiDateTime(m.created_at)} · {m.kind === "paid_in" ? "เข้า" : "ออก"} {formatBaht(m.amount_satang)} · {m.reason}</li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
