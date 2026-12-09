"use client";

import { useState } from "react";
import { useT } from "./Prefs";

/** Copies the enquiry text for channels that cannot be pre-filled (phone, walk-in, other apps). */
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useT().copy;
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button type="button" onClick={copy} className="inline-flex min-h-11 items-center rounded-full border-2 border-forest px-5 text-sm font-bold text-forest hover:bg-forest/5">
        {label ?? t.label}
      </button>
      <span role="status" className="text-sm text-forest-700">
        {state === "done" ? t.done : state === "failed" ? t.failed : ""}
      </span>
    </span>
  );
}
