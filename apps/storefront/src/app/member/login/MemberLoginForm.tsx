"use client";

import { useActionState } from "react";
import { memberLoginAction } from "../actions";

export function MemberLoginForm() {
  const [state, action, pending] = useActionState(memberLoginAction, null);
  const input = "mt-1 w-full rounded-xl border border-ivory-300 bg-white px-4 py-3";
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        รหัสสมาชิก
        <input name="code" defaultValue={state?.code} key={state?.code} autoComplete="username" required placeholder="เช่น M0001" className={input} />
      </label>
      <label className="block">
        รหัสผ่าน
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      {state && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-red-800">{state.error}</p>}
      <button disabled={pending} className="min-h-12 w-full rounded-full bg-forest font-bold text-ivory disabled:opacity-60">
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </button>
    </form>
  );
}
