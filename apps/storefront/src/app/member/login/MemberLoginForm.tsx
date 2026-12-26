"use client";

import { useActionState } from "react";
import { useT } from "@/components/Prefs";
import { memberLoginAction } from "../actions";

export function MemberLoginForm() {
  const [state, action, pending] = useActionState(memberLoginAction, null);
  const t = useT().login;
  const input = "mt-1 w-full rounded-xl border border-ivory-300 bg-white px-4 py-3";
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        {t.code}
        <input name="code" defaultValue={state?.code} key={state?.code} autoComplete="username" required placeholder={t.codeHint} className={input} />
      </label>
      <label className="block">
        {t.password}
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      <label className="flex items-start gap-2.5 text-sm text-ink/80">
        <input name="remember" type="checkbox" className="mt-1 h-4 w-4 rounded border-ivory-300 accent-forest" />
        <span>
          <span className="font-medium text-ink">{t.remember}</span>
          <span className="block text-xs text-ink/60">{t.rememberHint}</span>
        </span>
      </label>
      {state && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-red-800">{state.error}</p>}
      <button disabled={pending} className="min-h-12 w-full rounded-full bg-forest font-bold text-ivory disabled:opacity-60">
        {pending ? t.busy : t.submit}
      </button>
    </form>
  );
}
