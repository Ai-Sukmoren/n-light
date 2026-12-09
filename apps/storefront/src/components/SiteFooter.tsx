import Link from "next/link";
import { categoriesIn } from "@nlight/catalog/categories";
import { getPublicCatalog } from "@/lib/catalog";
import { store, orPending, hasValue, telHref, validTaxId } from "@/lib/store";

export async function SiteFooter() {
  const cats = categoriesIn(await getPublicCatalog());
  const col = "space-y-2.5 text-sm";
  const head = "eyebrow mb-4 text-champagne";
  const link = "text-ivory/80 transition-colors hover:text-ivory";
  return (
    <footer className="relative overflow-hidden bg-forest-900 text-ivory">
      <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:pt-20">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="font-display text-3xl font-bold">N<span className="text-champagne">·</span>light</p>
            <p lang="en" className="mt-2 font-latin text-xl italic text-champagne">A Brighter Everyday.</p>
            <p className="mt-4 max-w-xs text-sm text-ivory/65">ร้านของใช้และไลฟ์สไตล์ในกรุงเทพมหานคร · เตรียมเปิดให้บริการ {store.opening}</p>
          </div>
          <nav aria-label="สินค้า" className="lg:col-span-2">
            <p className={head}>สินค้า</p>
            <ul className={col}>
              <li><Link className={link} href="/products">สินค้าทั้งหมด</Link></li>
              {cats.map((c) => (
                <li key={c.slug}><Link className={link} href={`/products?cat=${c.slug}`}>{c.name}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="N-light" className="lg:col-span-2">
            <p className={head}>N-light</p>
            <ul className={col}>
              <li><Link className={link} href="/about">เกี่ยวกับเรา</Link></li>
              <li><Link className={link} href="/about#membership">ระบบสมาชิก</Link></li>
              <li><Link className={link} href="/member">หน้าสมาชิก</Link></li>
              <li><Link className={link} href="/contact">เยี่ยมชมร้านและติดต่อ</Link></li>
            </ul>
          </nav>
          <dl className={`${col} lg:col-span-4`} aria-label="ข้อมูลร้าน">
            <p className={head}>หน้าร้าน</p>
            <div><dt className="inline text-ivory/50">ที่อยู่ </dt><dd className="inline text-ivory/85">{orPending(store.address)}</dd></div>
            <div><dt className="inline text-ivory/50">เวลาทำการ </dt><dd className="inline text-ivory/85">{orPending(store.hours)}</dd></div>
            <div>
              <dt className="inline text-ivory/50">โทร </dt>
              <dd className="inline text-ivory/85">
                {hasValue(store.phone) ? <a className="underline underline-offset-4" href={telHref(store.phone)}>{store.phone.trim()}</a> : orPending(store.phone)}
              </dd>
            </div>
            <div>
              <dt className="inline text-ivory/50">LINE </dt>
              <dd className="inline text-ivory/85">
                {store.line ? <a className="underline underline-offset-4" href={store.line.url} target="_blank" rel="noopener noreferrer">{store.line.id}</a> : orPending(null)}
              </dd>
            </div>
          </dl>
        </div>
        {/* Oversized wordmark, cropped by the page edge. */}
        <p aria-hidden className="pointer-events-none mt-16 select-none font-display text-[26vw] font-bold leading-[0.8] text-ivory/[0.06] lg:text-[17rem]">
          N·light
        </p>
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-5 py-6 text-xs text-ivory/50 sm:px-8">
          <p>{orPending(store.legalName)} · เลขประจำตัวผู้เสียภาษี {orPending(validTaxId(store.taxId))}</p>
          <p>© 2569 {store.name}</p>
        </div>
      </div>
    </footer>
  );
}
