"use client";
import { useActionState } from "react";
import { pinLoginAction } from "../staff-pin/actions";

export function PinLoginForm() {
  const [state, action, pending] = useActionState(pinLoginAction, null);
  return <form action={action} className="mt-5 space-y-3 border-t border-forest/10 pt-4">
    <h2 className="font-semibold">เข้าเครื่องขายด้วย PIN</h2>
    <label className="block text-sm">ชื่อผู้ใช้แคชเชียร์<input name="username" autoComplete="username" maxLength={96} required
      className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2" /></label>
    <label className="block text-sm">PIN 4 หลัก<input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
      autoComplete="off" required className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2 tracking-[0.45em]" /></label>
    <button disabled={pending} className="w-full inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-4 py-2 text-ivory disabled:opacity-50">{pending ? "กำลังตรวจสอบ" : "เข้าสู่ระบบด้วย PIN"}</button>
    {state && <p role="alert" className="text-sm text-red-800">{state.message}</p>}
  </form>;
}