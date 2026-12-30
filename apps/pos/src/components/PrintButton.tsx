"use client";

export function PrintButton({ label = "พิมพ์ใบเสร็จ" }: { label?: string }) {
  return (
    <button onClick={() => window.print()} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-5 py-2.5 font-medium text-ivory">
      {label}
    </button>
  );
}
