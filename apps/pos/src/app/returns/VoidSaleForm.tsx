"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voidSaleAction } from "./actions";

export function VoidSaleForm({ receiptNo, hasCoupon }: { receiptNo: string; hasCoupon: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirmVoid() {
    setError(null);
    start(async () => {
      try {
        const r = await voidSaleAction({ receiptNo, reason });
        if (!r.ok) return setError(r.error);
        setOpen(false);
        router.refresh();
      } catch {
        setError("เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      }
    });
  }

  if (!open) {
    return (
      <div className="mt-4 border-t border-forest/10 pt-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-red-800 underline underline-offset-4 hover:text-red-900"
          data-testid="open-void-sale"
        >
          ยกเลิกทั้งบิล (Void · ผู้จัดการ)
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-4 text-sm" data-testid="void-sale-panel">
      <p className="font-bold text-red-900">ยืนยันการยกเลิกทั้งบิล (Void) {receiptNo}</p>
      <p className="mt-1 text-red-900/80">
        ระบบจะคืนสต็อกเต็มจำนวน หัก BV/PV และเครดิตสมาชิกที่ได้รับจากบิลนี้คืน
        {hasCoupon ? " และคืนสิทธิ์คูปอง Founding กลับเป็นพร้อมใช้งาน" : ""} (ข้อมูลบิลเดิมยังเก็บไว้ตรวจสอบ)
      </p>
      <label className="mt-3 block">
        เหตุผลการยกเลิกบิล
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="เช่น คิดเงินผิด / ลูกค้ายกเลิกทันที"
          className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2"
          data-testid="void-reason"
        />
      </label>
      {error && <p role="alert" className="mt-2 rounded bg-red-100 px-3 py-1.5 text-red-900">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={confirmVoid}
          disabled={pending || !reason.trim()}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-red-700 px-5 py-2 font-medium text-white disabled:opacity-50"
          data-testid="confirm-void-sale"
        >
          {pending ? "กำลังยกเลิก…" : "ยืนยันยกเลิกทั้งบิล (Void)"}
        </button>
        <button
          type="button"
          onClick={() => { setOpen(false); setError(null); }}
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 ring-1 ring-forest/30"
        >
          ยกเลิก
        </button>
      </div>
    </div>
  );
}
