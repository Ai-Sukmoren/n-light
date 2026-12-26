import { db, formatMemberCode, listMembers } from "@nlight/db";
import { RankReference } from "./RankReference";
import { ActionForm } from "@/components/FormStatus";
import { thaiDateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { createMemberAction, issueActivationAction, memberPasswordAction, memberStatusAction } from "./actions";

export const metadata = { title: "สมาชิก" };

export default async function MembersPage() {
  const user = await requireStaff();
  const members = listMembers(db());
  const input = "mt-1 w-full rounded-lg border border-forest/25 bg-white px-3 py-2";
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-forest">สมาชิก</h1>
      <p className="max-w-2xl text-sm text-ink/70">
        การสมัครสมาชิกและการแนะนำผู้สมัครใหม่ไม่ทำให้เกิดเครดิตใด ๆ เครดิตเกิดจากยอดขายสินค้าที่ยืนยันแล้วที่หน้าร้านเท่านั้น
        เบอร์โทรและอีเมลของสมาชิกเก็บไว้ในระบบเพื่อการติดต่อและเข้าสู่ระบบ และไม่แสดงในรายการนี้
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <ActionForm action={createMemberAction} submit="สมัครสมาชิก" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
          <h2 className="font-bold">สมัครสมาชิกใหม่</h2>
          <label className="block text-sm">ชื่อที่ใช้แสดง<input name="name" required className={input} /></label>
          <label className="block text-sm">เบอร์โทร (ถ้ามี)<input name="phone" inputMode="tel" className={input} /></label>
          <label className="block text-sm">อีเมล (ถ้ามี)<input name="email" type="email" autoComplete="email" className={input} /></label>
          <label className="block text-sm">รหัสผู้แนะนำ (ถ้ามี)<input name="sponsor" className={input} placeholder="รหัสสมาชิกหรือเบอร์โทร เช่น NL27-001-000001" /></label>
        </ActionForm>
        {user.role === "manager" && (
          <div className="space-y-4">
            {process.env.NLIGHT_MANUAL_BETA === "1" && (
              <ActionForm action={issueActivationAction} submit="Issue one-time activation code" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
                <h2 className="font-bold">Manual member activation (Beta)</h2>
                <p className="text-sm">Create the member first. Share the code only with the verified customer. Ask them to open the member login page and choose Activate account.</p>
                <label className="block text-sm">Member code<input name="code" required maxLength={24} className={input} /></label>
              </ActionForm>
            )}
            <ActionForm action={memberPasswordAction} submit="ตั้งรหัสผ่าน" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
              <h2 className="font-bold">รหัสผ่านเข้าหน้าสมาชิกบนเว็บ (ผู้จัดการ)</h2>
              <label className="block text-sm">รหัสสมาชิก<input name="code" required className={input} /></label>
              <label className="block text-sm">รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)<input name="password" type="password" autoComplete="new-password" required minLength={8} className={input} /></label>
            </ActionForm>
            <ActionForm action={memberStatusAction} submit="บันทึกสถานะ" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
              <h2 className="font-bold">ระงับ / เปิดใช้งานสมาชิก</h2>
              <label className="block text-sm">รหัสสมาชิก<input name="code" required className={input} /></label>
              <select name="status" className={input} aria-label="สถานะ"><option value="inactive">ระงับ</option><option value="active">เปิดใช้งาน</option></select>
            </ActionForm>
          </div>
        )}
      </div>
      {user.role === "manager" && <RankReference />}
      <table className="w-full rounded-2xl bg-white text-sm ring-1 ring-forest/10">
        <thead><tr className="text-left text-ink/70"><th className="p-2 font-normal">รหัส</th><th className="font-normal">ชื่อ</th><th className="font-normal">ผู้แนะนำ</th><th className="font-normal">สถานะ</th><th className="font-normal">หน้าสมาชิก</th><th className="font-normal">สมัครเมื่อ</th></tr></thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id} className="border-t border-forest/10">
              <td className="p-2 font-medium">{formatMemberCode(m.member_code)}</td>
              <td>{m.display_name}</td>
              <td>{m.sponsor_code ? formatMemberCode(m.sponsor_code) : "–"}</td>
              <td>{m.status === "active" ? "ใช้งาน" : "ระงับ"}</td>
              <td>{m.has_login ? "ตั้งรหัสแล้ว" : "ยังไม่ตั้ง"}</td>
              <td className="text-ink/60">{thaiDateTime(m.joined_at)}</td>
            </tr>
          ))}
          {members.length === 0 && <tr><td colSpan={6} className="p-3 text-ink/60">ยังไม่มีสมาชิก</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
