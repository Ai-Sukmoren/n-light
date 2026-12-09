import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mt-10 text-center">
      <h1 className="text-xl font-bold text-forest">ไม่พบหน้านี้</h1>
      <Link href="/" className="mt-4 inline-block underline">กลับหน้าขาย</Link>
    </div>
  );
}
