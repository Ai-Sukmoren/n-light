import Link from "next/link";
import { store } from "@/lib/store";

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
        <p className="text-ivory/60">© 2569 {store.name}</p>
      </div>
    </footer>
  );
}
