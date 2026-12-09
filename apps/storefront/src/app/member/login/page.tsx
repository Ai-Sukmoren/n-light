import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/member";
import { MemberLoginForm } from "./MemberLoginForm";

export const metadata: Metadata = { title: "เข้าสู่หน้าสมาชิก", robots: { index: false } };

export default async function MemberLogin() {
  if (await currentMember()) redirect("/member");
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="font-display text-3xl font-bold text-forest">หน้าสมาชิก</h1>
      <p className="mt-2 text-ink/75">ใช้รหัสสมาชิกและรหัสผ่านที่ได้รับจากพนักงานที่ร้าน</p>
      <MemberLoginForm />
      <p className="mt-6 text-sm text-ink/65">ยังไม่เป็นสมาชิก หรือลืมรหัสผ่าน? ติดต่อพนักงานที่ร้าน N-light</p>
    </div>
  );
}
