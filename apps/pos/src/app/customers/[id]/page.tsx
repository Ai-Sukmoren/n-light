import Link from "next/link";
import { notFound } from "next/navigation";
import { db, getCrmCustomer } from "@nlight/db";
import { formatBaht } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { crmDate, crmHref, crmLang, crmText } from "../i18n";
import { ContactLogForm } from "./ContactLogForm";

export const metadata = { title: "ประวัติลูกค้า" };

export default async function CustomerDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  await requireStaff("manager");
  const { id } = await params;
  const lang = crmLang((await searchParams).lang);
  const t = crmText(lang);
  const memberId = /^\d{1,9}$/.test(id) ? Number(id) : 0;
  let detail: ReturnType<typeof getCrmCustomer>;
  try {
    detail = memberId ? getCrmCustomer(db(), { role: "manager" }, memberId) : null;
  } catch (e) {
    if ((e as { code?: string }).code !== "bad_cutoff") throw e;
    return (
      <div className="space-y-3" lang={lang}>
        <h1 className="text-2xl font-bold text-neutral-950">{t.title}</h1>
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {lang === "en"
            ? "NLIGHT_CRM_SINCE is not a valid date. Use 2027-03-01 or 2027-03-01T00:00:00+07:00."
            : (e as Error).message}
        </p>
      </div>
    );
  }
  if (!detail) notFound();
  const m = detail.customer;
  const other = lang === "en" ? "th" : "en";
  const labelText = { new30: t.new30, never: t.never, lapsed: t.lapsed } as const;
  const billStatus = {
    counted: t.stCounted, partially_returned: t.stPartial, fully_returned: t.stFull, voided: t.stVoid, before_cutoff: t.stCutoff,
  } as const;
  const typeText = { service: t.service, promotion: t.promotion } as const;
  const channelText = { phone: t.chPhone, line: t.chLine, in_store: t.chStore, email: t.chEmail, other: t.chOther } as const;
  const outcomeText = { reached: t.reached, no_answer: t.no_answer, line_sent: t.line_sent, do_not_contact: t.do_not_contact, other: t.other } as const;
  const promoAllowed = m.marketing_opt_in && !m.do_not_contact;
  const section = "rounded-lg border border-neutral-200 bg-white p-4";

  return (
    <div className="space-y-5" lang={lang}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={crmHref("/customers", lang)} className="inline-flex min-h-11 items-center text-sm underline">{t.back}</Link>
        <Link href={crmHref(`/customers/${m.id}`, other)} hrefLang={other} className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 text-sm font-medium">
          {t.langSwitch}
        </Link>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-neutral-950">{m.display_name}</h1>
        <p className="text-lg font-medium tabular-nums">{m.display_code}</p>
      </div>

      <section className={section} aria-labelledby="crm-profile">
        <h2 id="crm-profile" className="font-bold">{t.profile}</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-ink/70">{t.colTier}</dt><dd>{m.tier === "NONE" ? "–" : m.tier === "BO" ? t.bo : t.member}{m.status === "inactive" && <span className="ml-2 inline-block rounded border border-amber-400 px-1.5 text-xs text-amber-900">{t.suspended}</span>}</dd></div>
          <div><dt className="text-ink/70">{t.status}</dt><dd>{m.status === "active" ? t.active : t.suspended}</dd></div>
          <div><dt className="text-ink/70">{t.colJoined}</dt><dd>{crmDate(m.joined_at, lang)}</dd></div>
          <div><dt className="text-ink/70">{t.sponsor}</dt><dd>{m.sponsor_code ?? "–"}</dd></div>
          <div><dt className="text-ink/70">{t.colLast}</dt><dd>{m.last_purchase_at ? crmDate(m.last_purchase_at, lang) : t.neverBought}</dd></div>
          <div><dt className="text-ink/70">{t.colCount} · {t.colSpend} ({t.periodAll})</dt><dd className="tabular-nums">{m.purchase_count} · {formatBaht(m.net_spend_satang)}</dd></div>
          <div><dt className="text-ink/70">{t.colConsent}</dt><dd>{m.marketing_opt_in ? t.consentYes : m.has_consent_record ? t.consentNo : t.consentNone}</dd></div>
          <div><dt className="text-ink/70">{t.colLabels}</dt><dd>{m.labels.length ? m.labels.map((l) => labelText[l]).join(", ") : "–"}{m.do_not_contact && <span className="ml-2 inline-block rounded border border-red-300 px-1.5 text-xs text-red-800">{t.dnc}</span>}</dd></div>
        </dl>
      </section>

      <section className={section} aria-labelledby="crm-bills">
        <h2 id="crm-bills" className="font-bold">{t.bills}</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-ink/70">
                <th className="py-2 pr-2 font-normal">{t.billDate}</th>
                <th className="px-2 py-2 font-normal">{t.receipt}</th>
                <th className="px-2 py-2 text-right font-normal">{t.billTotal}</th>
                <th className="px-2 py-2 text-right font-normal">{t.billRefund}</th>
                <th className="py-2 pl-2 font-normal">{t.billStatus}</th>
              </tr>
            </thead>
            <tbody>
              {detail.bills.map((b) => (
                <tr key={b.id} className="border-t border-neutral-100">
                  <td className="py-2 pr-2 whitespace-nowrap">{crmDate(b.created_at, lang, true)}</td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <Link href={`/receipt/${b.receipt_no}`} className="underline-offset-2 hover:underline">{b.receipt_no}</Link>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{formatBaht(b.total_satang)}</td>
                  <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{b.refunded_satang ? `−${formatBaht(b.refunded_satang)}` : "–"}</td>
                  <td className="py-2 pl-2">{billStatus[b.status]}</td>
                </tr>
              ))}
              {detail.bills.length === 0 && <tr><td colSpan={5} className="py-4 text-ink/60">{t.noBills}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={section} aria-labelledby="crm-contacts">
        <h2 id="crm-contacts" className="font-bold">{t.contacts}</h2>
        <div className="mt-3 space-y-6">
          <ContactLogForm
            memberId={m.id}
            lang={lang}
            promoAllowed={promoAllowed}
            promoBlockedText={m.do_not_contact ? t.dncBlocked : t.promoBlocked}
            text={{
              type: t.type, service: t.service, promotion: t.promotion, channel: t.channel,
              channels: [["phone", t.chPhone], ["line", t.chLine], ["in_store", t.chStore], ["email", t.chEmail], ["other", t.chOther]],
              outcome: t.outcome,
              outcomes: [["reached", t.reached], ["no_answer", t.no_answer], ["line_sent", t.line_sent], ["do_not_contact", t.do_not_contact], ["other", t.other]],
              note: t.note, noteWarn: t.noteWarn, save: t.save, saving: t.saving,
            }}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="whitespace-nowrap border-b border-neutral-200 text-left text-ink/70">
                  <th className="py-2 pr-2 font-normal">{t.when}</th>
                  <th className="px-2 py-2 font-normal">{t.type}</th>
                  <th className="px-2 py-2 font-normal">{t.outcome}</th>
                  <th className="py-2 pl-2 font-normal">{t.staff}</th>
                </tr>
              </thead>
              <tbody>
                {detail.contacts.map((c) => (
                  <tr key={c.id} className="border-t border-neutral-100 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap">{crmDate(c.created_at, lang, true)}</td>
                    <td className="px-2 py-2">{typeText[c.contact_type]} · {channelText[c.channel]}</td>
                    <td className="px-2 py-2">{outcomeText[c.outcome]}{c.note && <span className="block whitespace-pre-wrap break-words text-ink/70">{c.note}</span>}</td>
                    <td className="py-2 pl-2">{c.staff_name}</td>
                  </tr>
                ))}
                {detail.contacts.length === 0 && <tr><td colSpan={4} className="py-4 text-ink/60">{t.noContacts}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
