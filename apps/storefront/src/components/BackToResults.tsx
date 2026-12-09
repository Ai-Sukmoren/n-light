"use client";

import Link from "next/link";
import { markReturn } from "./ScrollMemory";

/** "กลับไปผลการค้นหา": reopens the same filtered results at the same scroll position. */
export function BackToResults({ query, children }: { query: string; children: React.ReactNode }) {
  return (
    <Link href={`/products${query}`} scroll={false} onClick={() => markReturn(query)} className="inline-flex min-h-11 items-center gap-1 font-medium text-forest-700 hover:underline">
      {children}
    </Link>
  );
}
