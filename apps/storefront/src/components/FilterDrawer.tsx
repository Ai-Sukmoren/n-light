"use client";

import { useSearchParams } from "next/navigation";
import { useT } from "./Prefs";
import { useEffect, useRef } from "react";

/**
 * Mobile filter sheet: a native modal <dialog> (focus trap, Escape, inert background for free).
 * It closes itself once a filter link or the price form changes the URL.
 */
export function FilterDrawer({ active, children }: { active: number; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const params = useSearchParams().toString();
  const t = useT().filter;
  useEffect(() => {
    dialog.current?.close();
  }, [params]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-forest/30 bg-white px-4 text-sm font-bold text-forest transition active:scale-95"
      >
        <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 4h12M4 8h8M6 12h4" strokeLinecap="round" /></svg>
        {t.open}
        {active > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-forest px-1 text-xs text-ivory">{active}</span>}
      </button>
      <dialog
        ref={dialog}
        aria-label={t.label}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="sheet fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none rounded-t-2xl bg-ivory p-0 text-ink backdrop:bg-forest-900/40 backdrop:backdrop-blur-sm"
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-forest/10 bg-ivory px-5 py-3">
          <p className="font-display text-lg font-bold text-forest">{t.open}</p>
          <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 rounded-full px-4 text-sm font-bold text-forest">
            {t.close}
          </button>
        </div>
        <div className="px-5 pb-8 pt-4">{children}</div>
      </dialog>
    </>
  );
}
