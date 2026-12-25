import { notFound } from "next/navigation";
import { ActivationForm } from "./ActivationForm";
export const dynamic = "force-dynamic";
export const metadata = { title: "เปิดบัญชี N-Light Beta", robots: { index: false, follow: false } };
export default function ActivateMemberPage() {
  if (process.env.NLIGHT_MANUAL_BETA !== "1") notFound();
  return <main className="mx-auto max-w-sm space-y-5 px-4 py-12">
    <h1 className="text-2xl font-bold">เปิดบัญชี N-Light Beta</h1>
    <p>ใช้รหัสเปิดบัญชีที่ได้รับจากร้านครั้งเดียว แล้วตั้งรหัสผ่านของคุณเอง สำหรับผู้มีอายุ 20 ปีขึ้นไป</p>
    <ActivationForm />
  </main>;
}
