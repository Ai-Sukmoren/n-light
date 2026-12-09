import type { Metadata } from "next";
import Link from "next/link";
import { formatBaht } from "@nlight/catalog/money";
import { formatBv, formatPv } from "@nlight/catalog/points";
import { db, memberStatement, myCollections } from "@nlight/db/public";
import { MemberCard } from "@/components/MemberCard";
import { POINTS_NOTE } from "@/components/PointsBadge";
import { requireMember } from "@/lib/member";
import { memberLogoutAction } from "./actions";

export const metadata: Metadata = { title: "หน้าสมาชิก", robots: { index: false } };

const dt = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium" }).format(new Date(iso));

export default async function MemberHome() {
  const m = await requireMember();
  const st = memberStatement(db(), m.id);
  const collections = myCollections(db(), m.id);
  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
      <div className="grid items-center gap-8 sm:grid-cols-[1fr_minmax(0,20rem)]">
        <div>
          <p className="eyebrow text-forest-500">สมาชิก {m.member_code}</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight text-forest">สวัสดีค่ะ<br />คุณ{m.display_name}</h1>
          <form action={memberLogoutAction} className="mt-5">
            <button className="min-h-11 rounded-full border border-forest/40 px-5 text-sm font-medium text-forest transition hover:bg-forest/5">ออกจากระบบ</button>
          </form>
        </div>
        <MemberCard name={m.display_name} code={m.member_code} />
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3" aria-label="สรุป">
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">ยอดขายสุทธิที่บันทึกให้คุณ (หลังหักการคืน)</p>
          <p className="mt-1 text-2xl font-bold text-forest" data-testid="member-net">{formatBaht(st.netSalesSatang)}</p>
        </div>
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">สถานะเครดิต</p>
          {st.rulesActive || st.rows.some((r) => r.status === "calculated") ? (
            <p className="mt-1 text-2xl font-bold text-forest">{formatBaht(st.creditSatang)}</p>
          ) : (
            <p className="mt-1 font-medium text-ink/80" data-testid="credit-status">รอร้านประกาศกติกาสมาชิก ยอดขายของคุณบันทึกไว้ครบแล้ว</p>
          )}
        </div>
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">{POINTS_NOTE} (หลังหักการคืน)</p>
          <p className="mt-1 text-2xl font-bold text-forest" data-testid="member-points">PV {formatPv(st.pvDeciTotal)} · BV {formatBv(st.bvTotal)}</p>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold text-forest">รายการที่บันทึกให้คุณ</h2>
        <p className="text-sm text-ink/65">อ้างอิงเลขที่ใบเสร็จและบรรทัดสินค้า ข้อมูลผู้ซื้อไม่แสดงในหน้านี้ PV / BV คือ{POINTS_NOTE} ตามค่าที่บันทึกในใบเสร็จตอนซื้อ ส่วนลดไม่ทำให้ PV / BV ลดลง</p>
        <div className="mt-3 overflow-x-auto border border-forest/10 bg-white/80">
          <table className="w-full min-w-[680px] text-sm" data-testid="statement">
            <thead>
              <tr className="text-left text-ink/65">
                <th className="p-3 font-normal">วันที่</th><th className="font-normal">ใบเสร็จ</th><th className="font-normal">สินค้า</th>
                <th className="text-right font-normal">ยอด</th><th className="text-right font-normal">PV / BV</th><th className="p-3 text-right font-normal">เครดิต</th>
              </tr>
            </thead>
            <tbody>
              {st.rows.map((r) => (
                <tr key={r.id} className="border-t border-ivory-300">
                  <td className="p-3">{dt(r.created_at)}</td>
                  <td>{r.receipt_no} บรรทัด {r.line_no}{r.return_no && <><br /><span className="text-red-800">คืน {r.return_no}</span></>}</td>
                  <td>{r.name} × {r.kind === "reversal" ? `${r.returned_qty} (คืน)` : r.sold_qty}</td>
                  <td className={`text-right ${r.basis_satang < 0 ? "text-red-800" : ""}`}>{formatBaht(r.basis_satang)}</td>
                  <td className={`text-right ${r.bv < 0 ? "text-red-800" : ""}`} data-testid="row-points">PV {formatPv(r.pvDeci)}<br />BV {formatBv(r.bv)}</td>
                  <td className="p-3 text-right">
                    {r.status === "calculated" ? <>{formatBaht(r.amount_satang ?? 0)}<br /><span className="text-xs text-ink/60">กติกา {r.rule_label}</span></> : <span className="text-ink/60">รอกติกา</span>}
                  </td>
                </tr>
              ))}
              {st.rows.length === 0 && <tr><td colSpan={6} className="p-4 text-ink/60">ยังไม่มีการขายที่บันทึกให้คุณ</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-forest">ชุดสินค้าของฉัน</h2>
            <p className="text-sm text-ink/65">เลือกสินค้าจากร้านมาแนะนำ แล้วแชร์ลิงก์ให้เพื่อน</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/member/products" className="inline-flex min-h-11 items-center rounded-full border border-forest/40 px-5 font-medium text-forest">ราคาและ PV / BV</Link>
            <Link href="/member/collections" className="inline-flex min-h-11 items-center rounded-full bg-forest px-5 font-bold text-ivory">จัดการชุดสินค้า</Link>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {collections.map((c) => (
            <li key={c.id} className="rounded-xl bg-white p-3 ring-1 ring-ivory-300">
              <Link href={`/member/collections/${c.id}`} className="font-medium underline">{c.title}</Link>{" "}
              <span className="text-sm text-ink/60">· {c.skus.length} รายการ · {c.status === "published" ? "เผยแพร่แล้ว" : "ฉบับร่าง"}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
