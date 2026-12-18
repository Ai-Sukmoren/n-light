"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RefreshStock() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())}
      className="rounded-lg border border-forest/25 px-3 py-2 text-sm text-forest disabled:opacity-50">
      {pending ? "กำลังอ่าน…" : "อ่านยอดใหม่"}
    </button>
  );
}
