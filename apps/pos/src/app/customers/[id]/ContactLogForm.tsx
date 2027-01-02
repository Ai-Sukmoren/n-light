"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/components/FormStatus";
import { addContactLogAction } from "../actions";

type Text = {
  type: string; service: string; promotion: string; channel: string; channels: [string, string][];
  outcome: string; outcomes: [string, string][]; note: string; noteWarn: string; save: string; saving: string;
};

/** Manager contact-log form. Promotion is disabled when the member may not receive marketing contact. */
export function ContactLogForm({
  memberId, lang, promoAllowed, promoBlockedText, text,
}: {
  memberId: number; lang: "th" | "en"; promoAllowed: boolean; promoBlockedText: string; text: Text;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(addContactLogAction, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  const input = "mt-1 w-full rounded-lg border border-forest/25 bg-white px-3 py-2";
  return (
    <form
      ref={ref}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
      className="space-y-3"
    >
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="lang" value={lang} />
      <fieldset>
        <legend className="text-sm font-medium">{text.type}</legend>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="contactType" value="service" defaultChecked className="size-4 accent-forest" />
            {text.service}
          </label>
          <label className={`inline-flex min-h-11 items-center gap-2 text-sm ${promoAllowed ? "" : "text-ink/50"}`}>
            <input type="radio" name="contactType" value="promotion" disabled={!promoAllowed} className="size-4 accent-forest" />
            {text.promotion}
          </label>
        </div>
        {!promoAllowed && <p className="text-xs text-ink/70">{promoBlockedText}</p>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          {text.channel}
          <select name="channel" defaultValue="phone" className={input}>
            {text.channels.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          {text.outcome}
          <select name="outcome" defaultValue="reached" className={input}>
            {text.outcomes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <div>
        <label className="block text-sm font-medium" htmlFor="crm-note">{text.note}</label>
        <textarea id="crm-note" name="note" rows={3} maxLength={200} aria-describedby="crm-note-warn" className={input} />
        <p id="crm-note-warn" className="mt-1 text-xs font-medium text-amber-900">{text.noteWarn}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="inline-flex min-h-11 items-center rounded-lg bg-forest px-5 text-sm text-ivory disabled:opacity-60">
          {pending ? text.saving : text.save}
        </button>
        {state && (
          <p role="status" className={`text-sm ${state.ok ? "text-forest-700" : "text-red-800"}`}>{state.message}</p>
        )}
      </div>
    </form>
  );
}
