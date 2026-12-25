import type { Metadata } from "next";
import Link from "next/link";
import { formatBv, formatPv } from "@nlight/catalog/points";
import { db, formatMemberCode, memberStatement, myCollections } from "@nlight/db/public";
import { academyCopy } from "@/lib/academy";
import { COMP_DISPLAY_VERSION, compV216Summary } from "@/lib/comp-display-v216";
import { qrSvg } from "@/lib/qr";
import { MemberCard } from "@/components/MemberCard";
import { getT } from "@/lib/i18n/server";
import { formatDate, formatPrice } from "@/lib/i18n/shared";
import { requireMember } from "@/lib/member";
import { memberLogoutAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.member.title, robots: { index: false } };
}

export default async function MemberHome() {
  const m = await requireMember();
  const { lang, t } = await getT();
  const M = t.member;
  const formatBaht = (s: number) => formatPrice(s, lang);
  const dt = (iso: string) => formatDate(iso, lang);
  const st = memberStatement(db(), m.id);
  const collections = myCollections(db(), m.id);
  const academy = academyCopy(lang).homeCard;
  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
      <div className="grid items-center gap-8 sm:grid-cols-[1fr_minmax(0,20rem)]">
        <div>
          <p className="eyebrow text-forest-500">{M.code(formatMemberCode(m.member_code))}</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight text-forest">{M.hello}<br />{M.name(m.display_name)}</h1>
          <form action={memberLogoutAction} className="mt-5">
            <button className="min-h-11 rounded-full border border-forest/40 px-5 text-sm font-medium text-forest transition hover:bg-forest/5">{M.logout}</button>
          </form>
        </div>
        <MemberCard name={m.display_name} code={formatMemberCode(m.member_code)} />
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3" aria-label={M.summary}>
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">{M.net}</p>
          <p className="mt-1 text-2xl font-bold text-forest" data-testid="member-net">{formatBaht(st.netSalesSatang)}</p>
        </div>
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">{M.credit}</p>
          {st.rulesActive || st.rows.some((r) => r.status === "calculated") ? (
            <p className="mt-1 text-2xl font-bold text-forest">{formatBaht(st.creditSatang)}</p>
          ) : (
            <p className="mt-1 font-medium text-ink/80" data-testid="credit-status">{M.creditWaiting}</p>
          )}
        </div>
        <div className="border border-forest/10 bg-white/80 p-5">
          <p className="text-sm text-ink/65">{t.points} {M.afterReturns}</p>
          <p className="mt-1 text-2xl font-bold text-forest" data-testid="member-points">PV {formatPv(st.pvDeciTotal)} · BV {formatBv(st.bvTotal)}</p>
        </div>
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-[auto_1fr]" aria-labelledby="member-qr-title" data-testid="member-qr">
        <div
          className="mx-auto w-44 rounded-xl border border-forest/10 bg-white p-3 sm:mx-0 [&>svg]:h-auto [&>svg]:w-full"
          // Generated locally as inline SVG (no external QR service).
          dangerouslySetInnerHTML={{ __html: qrSvg(m.member_code, lang === "th" ? `QR สมาชิก ${m.member_code}` : `Member QR ${m.member_code}`) }}
        />
        <div className="self-center">
          <h2 id="member-qr-title" className="text-lg font-bold text-forest">{lang === "th" ? "QR สมาชิกสำหรับใช้ที่ร้าน" : "Member QR for in-store use"}</h2>
          <p className="mt-1 text-sm text-ink/75">
            {lang === "th"
              ? "แสดง QR นี้ให้แคชเชียร์สแกนที่ POS เพื่อระบุสมาชิกของคุณ"
              : "Show this QR to the cashier at the POS to identify your membership."}
          </p>
          <p className="mt-1 font-mono text-sm tracking-[0.2em] text-forest">{formatMemberCode(m.member_code)}</p>
        </div>
      </section>

      <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/10 bg-white/80 p-4" aria-labelledby="comp-plan-title" data-testid="member-comp-plan">
        <div>
          <h2 id="comp-plan-title" className="font-bold text-forest">{lang === "th" ? `ยศและแผนค่าตอบแทน ${COMP_DISPLAY_VERSION}` : `Ranks and Compensation Plan ${COMP_DISPLAY_VERSION}`}</h2>
          <p className="text-sm text-ink/70">{compV216Summary[lang]}</p>
        </div>
        <Link href="/member/academy#ranks" className="inline-flex min-h-11 items-center rounded-full border border-forest/40 px-5 text-sm font-medium text-forest">{lang === "th" ? "ดูตารางยศ" : "View rank table"}</Link>
      </section>

      <p className="mt-4 text-sm">
        <Link href="/member/points-terms" className="text-forest underline" data-testid="points-terms-link">{lang === "th" ? "เงื่อนไขสิทธิ์และแต้มสมาชิก" : "Member benefits and points terms"}</Link>
        {" · "}
        <Link href="/privacy" className="text-forest underline">{lang === "th" ? "ประกาศความเป็นส่วนตัว" : "Privacy Notice"}</Link>
      </p>

      <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-champagne/60 bg-champagne-100 p-4" aria-labelledby="academy-link-title">
        <div>
          <h2 id="academy-link-title" className="font-bold text-forest">{academy.title}</h2>
          <p className="text-sm text-ink/70">{academy.body}</p>
        </div>
        <Link href="/member/academy" className="inline-flex min-h-11 items-center rounded-full bg-forest px-5 font-bold text-ivory" data-testid="academy-link">{academy.cta}</Link>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold text-forest">{M.rowsTitle}</h2>
        <p className="text-sm text-ink/65">{M.rowsNote(t.points)}</p>
        <div className="mt-3 overflow-x-auto border border-forest/10 bg-white/80">
          <table className="w-full min-w-[680px] text-sm" data-testid="statement">
            <thead>
              <tr className="text-left text-ink/65">
                <th className="p-3 font-normal">{M.cols[0]}</th><th className="font-normal">{M.cols[1]}</th><th className="font-normal">{M.cols[2]}</th>
                <th className="text-right font-normal">{M.cols[3]}</th><th className="text-right font-normal">{M.cols[4]}</th><th className="p-3 text-right font-normal">{M.cols[5]}</th>
              </tr>
            </thead>
            <tbody>
              {st.rows.map((r) => (
                <tr key={r.id} className="border-t border-ivory-300">
                  <td className="p-3">{dt(r.created_at)}</td>
                  <td>{r.receipt_no} {M.line(r.line_no)}{r.return_no && <><br /><span className="text-red-800 dark:text-red-300">{M.returned(r.return_no)}</span></>}</td>
                  <td>{r.name} × {r.kind === "reversal" ? M.returnedQty(r.returned_qty) : r.sold_qty}</td>
                  <td className={`text-right ${r.basis_satang < 0 ? "text-red-800 dark:text-red-300" : ""}`}>{formatBaht(r.basis_satang)}</td>
                  <td className={`text-right ${r.bv < 0 ? "text-red-800 dark:text-red-300" : ""}`} data-testid="row-points">PV {formatPv(r.pvDeci)}<br />BV {formatBv(r.bv)}</td>
                  <td className="p-3 text-right">
                    {r.status === "calculated" ? <>{formatBaht(r.amount_satang ?? 0)}<br /><span className="text-xs text-ink/60">{M.rule(r.rule_label)}</span></> : <span className="text-ink/60">{M.waitingRule}</span>}
                  </td>
                </tr>
              ))}
              {st.rows.length === 0 && <tr><td colSpan={6} className="p-4 text-ink/60">{M.noRows}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-forest">{M.collections}</h2>
            <p className="text-sm text-ink/65">{M.collectionsNote}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/member/products" className="inline-flex min-h-11 items-center rounded-full border border-forest/40 px-5 font-medium text-forest">{M.pricesLink}</Link>
            <Link href="/member/collections" className="inline-flex min-h-11 items-center rounded-full bg-forest px-5 font-bold text-ivory">{M.manage}</Link>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {collections.map((c) => (
            <li key={c.id} className="rounded-xl bg-white p-3 ring-1 ring-ivory-300">
              <Link href={`/member/collections/${c.id}`} className="font-medium underline">{c.title}</Link>{" "}
              <span className="text-sm text-ink/60">· {M.count(c.skus.length)} · {c.status === "published" ? M.published : M.draft}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
