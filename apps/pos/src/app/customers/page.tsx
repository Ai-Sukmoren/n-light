import Link from "next/link";
import { db, listCrmCustomers, type CrmLabel } from "@nlight/db";
import { formatBaht } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { crmDate, crmHref, crmLang, crmText } from "./i18n";

export const metadata = { title: "ประวัติลูกค้า" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

export default async function CustomersPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("manager");
  const sp = await searchParams;
  const lang = crmLang(one(sp.lang));
  const t = crmText(lang);
  const labels = many(sp.label);
  const tier = one(sp.tier);
  const period = one(sp.period);
  const q = one(sp.q);
  let result: ReturnType<typeof listCrmCustomers>;
  try {
    result = listCrmCustomers(db(), { role: "manager" }, { labels, tier, period, q, page: one(sp.page) });
  } catch (e) {
    if ((e as { code?: string }).code !== "bad_cutoff") throw e;
    const lang0 = lang;
    return (
      <div className="space-y-3" lang={lang0}>
        <h1 className="text-2xl font-bold text-neutral-950">{t.title}</h1>
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {lang0 === "en"
            ? "NLIGHT_CRM_SINCE is not a valid date. Use 2027-03-01 or 2027-03-01T00:00:00+07:00."
            : (e as Error).message}
        </p>
      </div>
    );
  }
  const base = { label: result.labels, tier: result.tier === "all" ? "" : result.tier, period: result.period === "all" ? "" : result.period, q: result.q };
  const other = lang === "en" ? "th" : "en";
  const input = "mt-1 w-full rounded-lg border border-forest/25 bg-white px-3 py-2";
  const labelText: Record<CrmLabel, string> = { new30: t.new30, never: t.never, lapsed: t.lapsed };
  const from = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.total, result.page * result.pageSize);
  const filtered = result.labels.length > 0 || result.tier !== "all" || result.q !== "";

  return (
    <div className="space-y-5" lang={lang}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-950">{t.title}</h1>
          <p className="max-w-3xl text-sm text-ink/70">{t.intro}</p>
          {result.cutoff && (
            <p className="text-sm text-ink/70">{t.cutoff} {crmDate(result.cutoff, lang, true)}</p>
          )}
        </div>
        <Link
          href={crmHref("/customers", other, { ...base, page: result.page > 1 ? result.page : undefined })}
          className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 text-sm font-medium"
          hrefLang={other}
        >
          {t.langSwitch}
        </Link>
      </div>

      <form method="get" className="space-y-4 rounded-lg border border-neutral-200 bg-white p-4">
        {lang === "en" && <input type="hidden" name="lang" value="en" />}
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <label className="block text-sm font-medium">
            {t.search}
            <input name="q" defaultValue={result.q} maxLength={40} className={input} autoComplete="off" />
          </label>
          <label className="block text-sm font-medium">
            {t.period}
            <select name="period" defaultValue={result.period} className={input}>
              <option value="all">{t.periodAll}</option>
              <option value="30">{t.period30}</option>
              <option value="90">{t.period90}</option>
              <option value="365">{t.period365}</option>
            </select>
          </label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-medium">{t.labelsLegend}</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {(["new30", "never", "lapsed"] as CrmLabel[]).map((l) => (
                <label key={l} className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="label" value={l} defaultChecked={result.labels.includes(l)} className="size-4 accent-forest" />
                  {labelText[l]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-medium">{t.tierLegend}</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {(["all", "MEMBER", "BO"] as const).map((v) => (
                <label key={v} className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input type="radio" name="tier" value={v} defaultChecked={result.tier === v} className="size-4 accent-forest" />
                  {v === "all" ? t.all : v === "MEMBER" ? t.member : t.bo}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="inline-flex min-h-11 items-center rounded-lg bg-forest px-5 text-sm text-ivory">{t.apply}</button>
          {filtered && (
            <Link href={crmHref("/customers", lang)} className="inline-flex min-h-11 items-center px-2 text-sm underline">
              {t.reset}
            </Link>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-medium" data-testid="crm-count">{t.showing(from, to, result.total)}</p>
        {result.contactList && <p className="text-ink/70">{t.contactListNote}</p>}
      </div>
      {result.hiddenDoNotContact > 0 && (
        <p role="status" className="text-sm text-ink/70">{t.hiddenDnc(result.hiddenDoNotContact)}</p>
      )}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white" tabIndex={0} role="region" aria-label={t.title}>
        <table className="w-full text-sm">
          <thead>
            <tr className="whitespace-nowrap border-b border-neutral-200 text-left text-ink/70">
              <th className="px-3 py-2 font-normal">{t.colCode}</th>
              <th className="px-2 py-2 font-normal">{t.colName}</th>
              <th className="px-2 py-2 font-normal">{t.colTier}</th>
              <th className="px-2 py-2 font-normal">{t.colJoined}</th>
              <th className="px-2 py-2 font-normal">{t.colLast}</th>
              <th className="px-2 py-2 text-right font-normal">{t.colCount}</th>
              <th className="px-2 py-2 text-right font-normal">{t.colSpend}</th>
              <th className="px-2 py-2 font-normal">{t.colConsent}</th>
              <th className="px-3 py-2 font-normal">{t.colLabels}</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((m) => (
              <tr key={m.id} className="border-t border-neutral-100 align-top">
                <td className="px-3 py-2 whitespace-nowrap">
                  <Link href={crmHref(`/customers/${m.id}`, lang)} className="font-medium text-forest underline-offset-2 hover:underline">
                    {m.display_code}
                  </Link>
                </td>
                <td className="px-2 py-2">
                  {m.display_name}
                  {m.do_not_contact && <span className="ml-2 inline-block rounded border border-red-300 px-1.5 text-xs text-red-800">{t.dnc}</span>}
                </td>
                <td className="px-2 py-2 whitespace-nowrap">
                  {m.tier === "NONE" ? "–" : m.tier === "BO" ? t.bo : t.member}
                  {m.status === "inactive" && <span className="ml-2 inline-block rounded border border-amber-400 px-1.5 text-xs text-amber-900">{t.suspended}</span>}
                </td>
                <td className="px-2 py-2 whitespace-nowrap text-ink/70">{crmDate(m.joined_at, lang)}</td>
                <td className="px-2 py-2 whitespace-nowrap">{m.last_purchase_at ? crmDate(m.last_purchase_at, lang) : <span className="text-ink/60">{t.neverBought}</span>}</td>
                <td className="px-2 py-2 text-right tabular-nums">{m.purchase_count}</td>
                <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{formatBaht(m.net_spend_satang)}</td>
                <td className="px-2 py-2 whitespace-nowrap">
                  {m.marketing_opt_in ? t.consentYes : m.has_consent_record ? t.consentNo : <span className="text-ink/60">{t.consentNone}</span>}
                </td>
                <td className="px-3 py-2">
                  {m.labels.length === 0 ? <span className="text-ink/50">–</span> : m.labels.map((l) => labelText[l]).join(", ")}
                </td>
              </tr>
            ))}
            {result.rows.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-ink/60">{filtered || result.contactList ? t.empty : t.noMembers}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {result.pages > 1 && (
        <nav aria-label={t.pageOf(result.page, result.pages)} className="flex items-center gap-3 text-sm">
          {result.page > 1 ? (
            <Link href={crmHref("/customers", lang, { ...base, page: result.page - 1 })} className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3">{t.prev}</Link>
          ) : (
            <span className="inline-flex min-h-11 items-center px-3 text-ink/40">{t.prev}</span>
          )}
          <span>{t.pageOf(result.page, result.pages)}</span>
          {result.page < result.pages ? (
            <Link href={crmHref("/customers", lang, { ...base, page: result.page + 1 })} className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3">{t.next}</Link>
          ) : (
            <span className="inline-flex min-h-11 items-center px-3 text-ink/40">{t.next}</span>
          )}
        </nav>
      )}
    </div>
  );
}
