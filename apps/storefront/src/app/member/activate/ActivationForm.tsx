"use client";
import { useActionState } from "react";
import { activateMember } from "./actions";
export function ActivationForm() {
  const [error, run, pending] = useActionState(activateMember, null);
  const input = "mt-1 w-full rounded-lg border px-3 py-2";
  return <form action={run} className="space-y-4">
    <label className="block">รหัสเปิดบัญชี<input className={input} name="token" required minLength={43} maxLength={43} spellCheck={false} autoComplete="off" /></label>
    <label className="block">ตั้งรหัสผ่าน (อย่างน้อย 12 ตัวอักษร)<input className={input} name="password" required type="password" autoComplete="new-password" minLength={12} maxLength={128} /></label>
    <label className="block">ยืนยันรหัสผ่าน<input className={input} name="confirm" required type="password" autoComplete="new-password" minLength={12} maxLength={128} /></label>
    <button disabled={pending} className="rounded-full bg-forest px-5 py-2 text-ivory">{pending ? "กำลังตรวจสอบ…" : "เปิดบัญชี"}</button>
    {error && <p role="alert" className="text-red-800">{error}</p>}
  </form>;
}
