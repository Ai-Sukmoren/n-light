import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "เงื่อนไขสิทธิ์และแต้มสมาชิก" };

/** Concise member benefits / points terms (Petyr, 25 Dec 2026). Public so /about can link to it. */
export default function PointsTermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-8" data-testid="points-terms">
      <h1 className="font-display text-3xl font-bold text-forest">เงื่อนไขสิทธิ์และแต้มสมาชิก</h1>
      <p className="mt-3 text-sm text-ink/70">สรุปโดยย่อสำหรับสมาชิก N-light</p>
      <ol className="mt-6 list-decimal space-y-3 pl-6 text-ink/85">
        <li>สิทธิ์และแต้มสมาชิก (PV/BV) เกิดจากการซื้อสินค้าจริงที่ร้าน และแสดงในหน้าสมาชิก</li>
        <li>สิทธิ์และแต้มจะ<strong>ปลดล็อกหลังยืนยันอีเมล</strong>แล้วเท่านั้น ก่อนยืนยันอีเมล สิทธิ์และแต้มจะถูกพักไว้</li>
        <li>สิทธิ์และแต้มมี<strong>อายุ 12 เดือน</strong>นับจากวันที่ได้รับ</li>
        <li>เมื่อ<strong>คืนสินค้า</strong> สิทธิ์และแต้มของรายการที่คืนจะถูก<strong>หักคืน</strong>ตามสัดส่วน และจะถูกหักคืนเช่นกันหากพบการ<strong>ทุจริต</strong></li>
        <li>สิทธิ์และแต้มไม่ใช่เงินสด แลกเป็นเงินสดไม่ได้ และโอนให้ผู้อื่นไม่ได้</li>
      </ol>
      <p className="mt-8 text-sm"><Link href="/member" className="underline">กลับหน้าสมาชิก</Link> · <Link href="/privacy" className="underline">ประกาศความเป็นส่วนตัว</Link></p>
    </article>
  );
}
