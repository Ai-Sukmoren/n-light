import { cookies } from "next/headers";
import { db, isPinDevice } from "@nlight/db";
import { ActionForm } from "@/components/FormStatus";
import { requireStaff } from "@/lib/session";
import { PIN_DEVICE_COOKIE, staffPinKey } from "@/lib/staffPin";
import { managerDeviceAction, ownPinAction } from "./actions";

export const metadata = { title: "PIN เครื่องขาย" };
const field = "mt-1 w-full rounded-lg border border-forest/25 px-3 py-2";
const box = "space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10";
function Password() { return <label className="block text-sm">รหัสผ่านบัญชีปัจจุบัน
  <input name="password" type="password" className={field} autoComplete="current-password" maxLength={512} required />
</label>; }

export default async function StaffPinPage() {
  const user = await requireStaff();
  if (!staffPinKey()) return <p>ยังไม่เปิดใช้งาน PIN สำหรับเครื่องขาย</p>;
  const paired = isPinDevice(db(), (await cookies()).get(PIN_DEVICE_COOKIE)?.value);
  return <div className="max-w-lg space-y-4">
    <h1 className="text-xl font-bold">PIN เครื่องขาย</h1>
    <p>{paired ? "เครื่องนี้จับคู่แล้ว" : "เครื่องนี้ยังไม่ได้จับคู่"} · PIN ใช้ได้เฉพาะแคชเชียร์</p>
    {user.role === "manager" ? <>
      <ActionForm className={box} submit="จับคู่เครื่องนี้ (30 วัน)" action={managerDeviceAction}>
        <input type="hidden" name="op" value="pair" /><Password />
      </ActionForm>
      <ActionForm className={box} submit="ยืนยันยกเลิกเครื่องที่ฉันจับคู่" action={managerDeviceAction}>
        <input type="hidden" name="op" value="revoke" />
        <p className="text-sm">เครื่องที่คุณจับคู่ทั้งหมดจะเข้าได้ด้วยรหัสผ่านเท่านั้น</p><Password />
      </ActionForm>
    </> : <>
      {paired && <ActionForm className={box} submit="บันทึก PIN ของฉัน" action={ownPinAction}>
        <input type="hidden" name="op" value="save" /><Password />
        <label className="block text-sm">PIN 4 หลัก<input name="pin" className={field} type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" required /></label>
        <label className="block text-sm">ยืนยัน PIN<input name="confirm" className={field} type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" required /></label>
      </ActionForm>}
      <ActionForm className={box} submit="ปิด PIN ของฉัน" action={ownPinAction}>
        <input type="hidden" name="op" value="remove" /><Password />
      </ActionForm>
    </>}
  </div>;
}