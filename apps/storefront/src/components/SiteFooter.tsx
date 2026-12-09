import Link from "next/link";
import { categoriesIn } from "@nlight/catalog/categories";
import { getPublicCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { localCategories, localOpening } from "@/lib/i18n/shared";
import { store, hasValue, telHref, validTaxId } from "@/lib/store";
import { Logo } from "./Logo";

export async function SiteFooter() {
  const { lang, t } = await getT();
  const f = t.footer;
  const cats = localCategories(categoriesIn(await getPublicCatalog()), lang);
  const or = (v: string | null | undefined) => (hasValue(v) ? v.trim() : t.pending);
  const col = "space-y-2.5 text-sm";
  const head = "eyebrow mb-4 text-champagne";
  const link = "text-ivory/80 transition-colors hover:text-ivory";
  return (
    <footer className="theme-fixed relative overflow-hidden bg-forest-900 text-ivory">
      <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:pt-20">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Logo tone="ivory" className="h-16" />
            <p lang="en" className="mt-2 font-latin text-xl italic text-champagne">A Brighter Everyday.</p>
            <p className="mt-4 max-w-xs text-sm text-ivory/65">{f.blurb(localOpening(store.opening, lang))}</p>
          </div>
          <nav aria-label={f.products} className="lg:col-span-2">
            <p className={head}>{f.products}</p>
            <ul className={col}>
              <li><Link className={link} href="/products">{f.all}</Link></li>
              {cats.map((c) => (
                <li key={c.slug}><Link className={link} href={`/products?cat=${c.slug}`}>{c.name}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="N-light" className="lg:col-span-2">
            <p className={head}>N-light</p>
            <ul className={col}>
              <li><Link className={link} href="/about">{f.about}</Link></li>
              <li><Link className={link} href="/about#membership">{f.membership}</Link></li>
              <li><Link className={link} href="/member">{f.member}</Link></li>
              <li><Link className={link} href="/contact">{f.contact}</Link></li>
            </ul>
          </nav>
          <dl className={`${col} lg:col-span-4`} aria-label={f.storeInfo}>
            <p className={head}>{f.store}</p>
            <div><dt className="inline text-ivory/50">{f.address} </dt><dd className="inline text-ivory/85">{or(store.address)}</dd></div>
            <div><dt className="inline text-ivory/50">{f.hours} </dt><dd className="inline text-ivory/85">{or(store.hours)}</dd></div>
            <div>
              <dt className="inline text-ivory/50">{f.phone} </dt>
              <dd className="inline text-ivory/85">
                {hasValue(store.phone) ? <a className="underline underline-offset-4" href={telHref(store.phone)}>{store.phone.trim()}</a> : t.pending}
              </dd>
            </div>
            <div>
              <dt className="inline text-ivory/50">LINE </dt>
              <dd className="inline text-ivory/85">
                {store.line ? <a className="underline underline-offset-4" href={store.line.url} target="_blank" rel="noopener noreferrer">{store.line.id}</a> : t.pending}
              </dd>
            </div>
          </dl>
        </div>
        {/* Oversized wordmark, cropped by the page edge. */}
        <div aria-hidden className="pointer-events-none mt-12 opacity-[0.07]">
          <Logo tone="ivory" decorative className="w-full" />
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-5 py-6 text-xs text-ivory/50 sm:px-8">
          <p>{or(store.legalName)} · {f.taxId} {or(validTaxId(store.taxId))}</p>
          <p>© {f.year} {store.name}</p>
        </div>
      </div>
    </footer>
  );
}
