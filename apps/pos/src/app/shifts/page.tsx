import Link from "next/link";
import { randomUUID } from "node:crypto";
import { DEFAULT_OPENING_FLOAT_SATANG, db, openShiftFor, shiftCashHistory, shiftHistory, shiftTotals } from "@nlight/db";
import { ActionForm } from "@/components/FormStatus";
import { ShiftCashCount } from "@/components/ShiftCashCount";
import { formatBaht, thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { cashAction, closeAction, openAction } from "./actions";

export const metadata = { title: "กะขาย" };
const box = "rounded-2xl bg-white p-4 ring-1 ring-forest/10";
const field = "w-full rounded-lg border border-forest/25 px-3 py-2";
function Amount({ label, defaultValue }: { label: string; defaultValue?: string }) {
  return <label className="block text-sm">{label}<input className={field} name="amount" inputMode="decimal" required maxLength={12} placeholder="0.00" defaultValue={defaultValue} /></label>;
}

const DEFAULT_FLOAT_BAHT = String(DEFAULT_OPENING_FLOAT_SATANG / 100);

export default async function ShiftsPage() {
  const user = await requireStaff();
  const conn = db();
  const shift = openShiftFor(conn, user.id);
  const totals = shift ? shiftTotals(conn, shift) : null;
  const recent = shiftHistory(conn, user.role === "manager" ? undefined : user.id);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-forest">กะขาย</h1>
        <p className="text-sm">{shift ? `เปิดกะอยู่ · #${shift.id} · ${thaiDateTime(shift.opened_at)}` : "ยังไม่เปิดกะ"}</p>
      </div>
      <a href={`${basePath}/shifts/export`} className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-forest/30 hover:bg-forest/5">
        ดาวน์โหลด CSV สรุปกะ (บัญชี)
      </a>
    </div>
    {shift && totals ? <>
      <dl className={`${box} grid grid-cols-2 gap-3 sm:grid-cols-4`}>
        {[
          ["เงินทอนตั้งต้น", shift.opening_satang], ["ขายเงินสด", totals.cashSales], ["ขาย QR", totals.transferSales],
          ["ขายบัตรเครดิต", totals.cardSales], ["คืนเงินสด", totals.cashRefunds], ["คืนเงิน QR", totals.transferRefunds],
          ["คืนเงินบัตรเครดิต", totals.cardRefunds], ["ยอด Void", totals.voidTotal],
          ["เงินเข้า", totals.paidIn], ["เงินออก", totals.paidOut], ["ยอดสุทธิ", totals.netSales], ["เงินสดที่ควรมี", totals.expected],
        ].map(([label, amount]) => <div key={label}><dt className="text-sm">{label}</dt><dd className="font-bold">{formatBaht(Number(amount))}</dd></div>)}
        <div>
          <dt className="text-sm">คูปอง Founding</dt>
          <dd className="font-bold">{formatBaht(totals.foundingCouponSatang)} ({totals.foundingCouponCount} ใบ)</dd>
        </div>
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <ActionForm key={`cash-${shift.id}`} action={cashAction} className={`${box} space-y-3`} submit="บันทึกเงินเข้า/ออก">
          <input type="hidden" name="id" value={shift.id} /><input type="hidden" name="request" value={randomUUID()} />
          <label className="block text-sm">ประเภท<select className={field} name="kind"><option value="paid_in">เงินเข้า</option><option value="paid_out">เงินออก</option></select></label>
          <Amount label="จำนวนเงิน (บาท)" /><label className="block text-sm">เหตุผล<input className={field} name="reason" required maxLength={250} /></label>
        </ActionForm>
        <ActionForm key={`close-${shift.id}`} action={closeAction} className={`${box} space-y-3`} submit="ยืนยันปิดกะ">
          <input type="hidden" name="id" value={shift.id} /><ShiftCashCount />
          <p className="text-sm">ระบบบันทึกยอดขาดหรือเกิน ณ เวลาปิดกะ</p>
        </ActionForm>
      </div>
      <section className={box}><h2 className="font-bold">เงินเข้า/ออกในกะนี้</h2>
        <ul className="divide-y divide-forest/10">{shiftCashHistory(conn, shift.id).map((m) => <li className="py-2 text-sm" key={m.id}>
          {thaiDateTime(m.created_at)} · {m.kind === "paid_in" ? "เข้า" : "ออก"} {formatBaht(m.amount_satang)} · {m.reason}
        </li>)}</ul>
      </section>
    </> : (
      <ActionForm key="open" action={openAction} className={`${box} max-w-sm space-y-3`} submit="เปิดกะ">
        <Amount label="เงินทอนตั้งต้น (บาท)" defaultValue={DEFAULT_FLOAT_BAHT} />
        <p className="text-xs text-ink/70">ค่าเริ่มต้น ฿2,000 (แก้ไขได้ตามเงินทอนจริงในลิ้นชัก)</p>
      </ActionForm>
    )}
    <section className={box}><h2 className="font-bold">{user.role === "manager" ? "กะล่าสุดทั้งหมด" : "กะล่าสุดของคุณ"}</h2>
      {!recent.length && <p className="mt-2 text-sm">ยังไม่มีประวัติกะ</p>}
      <ul className="divide-y divide-forest/10">{recent.map((r) => {
        const diff = r.counted_satang === null || r.expected_at_close_satang === null ? null : r.counted_satang - r.expected_at_close_satang;
        return <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>
            <Link href={`/shifts/${r.id}`} className="font-medium underline">กะ #{r.id}</Link>
            {" · "}{r.display_name} · {thaiDateTime(r.opened_at)}{r.closed_at && ` ถึง ${thaiDateTime(r.closed_at)}`}
          </span>
          <span className="flex items-center gap-3">
            <span>{diff === null ? "เปิดอยู่" : `นับได้ ${formatBaht(r.counted_satang!)} · ${diff === 0 ? "ยอดตรง" : diff > 0 ? `เกิน ${formatBaht(diff)}` : `ขาด ${formatBaht(-diff)}`}`}</span>
            <Link href={`/shifts/${r.id}`} className="text-xs underline">สรุปปิดกะ</Link>
          </span>
        </li>;
      })}</ul>
    </section>
  </div>;
}
