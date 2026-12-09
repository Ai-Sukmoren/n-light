import { ButtonLink } from "@/components/ButtonLink";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
      <p className="font-display text-5xl font-bold text-forest">ไม่พบหน้านี้</p>
      <p className="mt-4 text-ink/75">สินค้าหรือหน้าที่คุณค้นหาอาจถูกย้ายหรือยังไม่เปิดแสดง ลองค้นหาจากช่องค้นหาด้านบน หรือดูสินค้าทั้งหมด</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <ButtonLink href="/products">ดูสินค้า</ButtonLink>
        <ButtonLink href="/" variant="secondary">กลับหน้าแรก</ButtonLink>
      </div>
    </div>
  );
}
