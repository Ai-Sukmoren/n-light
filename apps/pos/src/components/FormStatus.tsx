"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";

export type FormState = { ok: boolean; message: string } | null;

/**
 * A form wrapper that shows the action's Thai result message. What staff typed is kept when the
 * action reports a problem, and cleared only after a successful save.
 */
export function ActionForm({
  action, children, className, submit,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  children: React.ReactNode;
  className?: string;
  submit: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
      className={className}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-5 py-2 text-sm text-ivory disabled:opacity-60">
          {pending ? "กำลังบันทึก…" : submit}
        </button>
        {state && (
          <p role="status" className={`text-sm ${state.ok ? "text-forest-700" : "text-red-800"}`}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
