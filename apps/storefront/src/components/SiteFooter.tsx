import Link from "next/link";
import { store, orPending, hasValue, telHref, validTaxId } from "@/lib/store";

export function SiteFooter() {
  return (
    <footer className="bg-forest text-ivory">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-3 sm:px-6">
        <div>
          <p className="font-display text-xl font-bold">N<span className="text-glow">·</span>light</p>
          <p className="mt-1 text-ivory/75">ร้านค้าในกรุงเทพมหานคร · เตรียมเปิดให้บริการ {store.opening}</p>
        </div>
        <ul className="space-y-1">
          <li><Link className="hover:underline" href="/products">สินค้าทั้งหมด</Link></li>
          <li><Link className="hover:underline" href="/about">เกี่ยวกับเราและระบบสมาชิก</Link></li>
          <li><Link className="hover:underline" href="/contact">เยี่ยมชมร้านและติดต่อ</Link></li>
          <li><Link className="hover:underline" href="/member">หน้าสมาชิก</Link></li>
        </ul>
        <dl className="space-y-1 text-ivory/80" aria-label="ข้อมูลร้าน">
          <div><dt className="inline text-ivory/60">ที่อยู่: </dt><dd className="inline">{orPending(store.address)}</dd></div>
          <div><dt className="inline text-ivory/60">เวลาทำการ: </dt><dd className="inline">{orPending(store.hours)}</dd></div>
          <div>
            <dt className="inline text-ivory/60">โทร: </dt>
            <dd className="inline">
              {hasValue(store.phone) ? <a className="underline" href={telHref(store.phone)}>{store.phone.trim()}</a> : orPending(store.phone)}
            </dd>
          </div>
          <div>
            <dt className="inline text-ivory/60">LINE: </dt>
            <dd className="inline">
              {store.line ? <a className="underline" href={store.line.url} target="_blank" rel="noopener noreferrer">{store.line.id}</a> : orPending(null)}
            </dd>
          </div>
        </dl>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-ivory/60 sm:px-6">
        <p>{orPending(store.legalName)} · เลขประจำตัวผู้เสียภาษี {orPending(validTaxId(store.taxId))}</p>
        <p className="mt-1">© 2569 {store.name}</p>
      </div>
    </footer>
  );
}
