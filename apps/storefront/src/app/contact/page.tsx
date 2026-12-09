import type { Metadata } from "next";
import Link from "next/link";
import { VisitInfo } from "@/components/VisitInfo";
import { getPublicCatalog } from "@/lib/catalog";
import { CopyButton } from "@/components/CopyButton";
import { PENDING, hasValue, inquiryMessage, parseRef, store } from "@/lib/store";

export const metadata: Metadata = { title: "เยี่ยมชมร้านและติดต่อ" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ContactPage({ searchParams }: Props) {
  // "สอบถามสินค้านี้" arrives here with ?product=<SKU>; the name shown is the catalog's, not the URL's.
  const sp = await searchParams;
  const sku = sp.product;
  const ref = parseRef(sp.ref);
  const product = typeof sku === "string" ? (await getPublicCatalog()).find((p) => p.sku === sku) : undefined;
  const hasChannel = Boolean(hasValue(store.phone) || store.line);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="font-display text-3xl font-bold text-forest sm:text-4xl">เยี่ยมชมร้านและติดต่อ</h1>

      {product && (
        <section aria-labelledby="ask" className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-ivory-300">
          <h2 id="ask" className="text-sm font-bold text-forest-700">สอบถามสินค้า</h2>
          <p className="mt-1 text-lg font-bold">
            {product.name} <span className="font-normal text-ink/65">({product.size} · รหัส {product.sku})</span>
          </p>
          <p className="mt-3 text-sm text-ink/65">ข้อความสำหรับส่งถึงร้าน</p>
          <p className="mt-1 whitespace-pre-line break-all rounded-xl bg-ivory p-3" data-testid="inquiry-message">{inquiryMessage(product, ref)}</p>
          <div className="mt-3">
            <CopyButton text={inquiryMessage(product, ref)} />
          </div>
          <p className="mt-3 text-sm text-ink/70">
            {hasChannel
              ? "ส่งข้อความนี้ผ่านช่องทางของร้านด้านล่าง หรือแจ้งชื่อสินค้ากับพนักงานที่ร้าน"
              : "ร้านกำลังยืนยันเบอร์โทรและ LINE ระหว่างนี้คัดลอกข้อความนี้เก็บไว้ หรือแจ้งรหัสสินค้ากับพนักงานที่ร้านได้เลยค่ะ"}
          </p>
          <Link href={`/products/${encodeURIComponent(product.sku)}${ref ? `?ref=${ref}` : ""}`} className="mt-3 inline-block text-sm font-medium text-forest-700 underline underline-offset-4">
            กลับไปหน้าสินค้า
          </Link>
        </section>
      )}

      <p className="mb-8 mt-6 text-ink/80">
        ร้าน N-light ตั้งอยู่ในกรุงเทพมหานคร ข้อมูลที่ร้านยังไม่ได้ให้จะแสดงว่า &ldquo;{PENDING}&rdquo;
        และจะอัปเดตเมื่อได้รับข้อมูลแล้วค่ะ
      </p>
      <VisitInfo />
    </div>
  );
}
