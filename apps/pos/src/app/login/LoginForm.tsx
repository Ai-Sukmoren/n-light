"use client";

import { useActionState } from "react";
import { loginAction } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <form action={action} className="mt-5 space-y-3">
      <label className="block text-sm">
        ชื่อผู้ใช้
        <input name="username" defaultValue={state?.username} key={state?.username} autoComplete="username" required autoFocus className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2.5" />
      </label>
      <label className="block text-sm">
        รหัสผ่าน
        <input name="password" type="password" autoComplete="current-password" required className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2.5" />
      </label>
      {state && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <button disabled={pending} className="w-full inline-flex min-h-11 items-center justify-center rounded-lg bg-forest py-2.5 font-medium text-ivory disabled:opacity-60">
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </button>
    </form>
  );
}
