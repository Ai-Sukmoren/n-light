"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatBaht } from "@nlight/catalog/money";
import type { RefundMethod } from "@nlight/db";
import { returnAction } from "./actions";

type Line = { id: number; name: string; size: string; sku: string; qty: number; returned: number; paidSatang: number };

/** Same cumulative rounding as the server (centi-units), so the preview matches the recorded refund. */
const refundFor = (l: Line, n: number) => {
  const qtyC = Math.round(l.qty * 100);
  const retC = Math.round(l.returned * 100);
  const nC = Math.round(n * 100);
  return Math.floor((l.paidSatang * (retC + nC)) / qtyC) - Math.floor((l.paidSatang * retC) / qtyC);
};

export function ReturnForm({
  receiptNo,
  lines,
  defaultMethod = "cash",
}: {
  receiptNo: string;
  lines: Line[];
  defaultMethod?: RefundMethod;
}) {
  const router = useRouter();
  const [qty, setQty] = useState<Record<number, number>>({});
  const [restock, setRestock] = useState<Record<number, boolean>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<RefundMethod>(defaultMethod);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const touch = () => setKey(crypto.randomUUID());

  const refund = lines.reduce((a, l) => a + refundFor(l, qty[l.id] ?? 0), 0);

  function submit() {
    setError(null);
    start(async () => {
      try {
        const r = await returnAction({
          idempotencyKey: key, receiptNo, reason, refundMethod: method,
          lines: lines.map((l) => ({ saleLineId: l.id, qty: qty[l.id] ?? 0, restock: restock[l.id] ?? true })),
        });
        if (!r.ok) return setError(r.error);
        router.push(`/returns/${r.returnNo}`);
      } catch {
        setError("เชื่อมต่อไม่สำเร็จ กดยืนยันอีกครั้งได้ ระบบจะไม่บันทึกซ้ำ");
      }
    });
  }

  return (
    <div className="mt-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-ink/70"><th className="py-1 font-normal">สินค้า</th><th className="font-normal">คืนได้</th><th className="font-normal">จำนวนที่คืน</th><th className="font-normal">นำกลับเข้าสต็อก</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const left = l.qty - l.returned;
            return (
              <tr key={l.id} className="border-t border-forest/10">
                <td className="py-2">{l.name} <span className="text-ink/60">({l.size})</span><br /><span className="text-xs text-ink/60">ซื้อ {l.qty} · จ่ายสุทธิ {formatBaht(l.paidSatang)}</span></td>
                <td>{left}</td>
                <td>
                  <input
                    type="number" min={0} max={left} step={0.01} disabled={left === 0} value={qty[l.id] ?? 0}
                    onChange={(e) => { setQty({ ...qty, [l.id]: Math.max(0, Math.min(left, Number(e.target.value) || 0)) }); touch(); }}
                    aria-label={`จำนวนที่คืน ${l.name}`} className="w-16 rounded border border-forest/25 px-2 py-1"
                  />
                </td>
                <td>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={restock[l.id] ?? true} onChange={(e) => { setRestock({ ...restock, [l.id]: e.target.checked }); touch(); }} />
                    <span className="text-xs">สภาพขายต่อได้</span>
                  </label>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          เหตุผลการคืน
          <input value={reason} onChange={(e) => { setReason(e.target.value); touch(); }} className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2" placeholder="เช่น สินค้าชำรุด / ลูกค้าเปลี่ยนใจ" />
        </label>
        <label className="text-sm">
          คืนเงินโดย
          <select value={method} onChange={(e) => { setMethod(e.target.value as RefundMethod); touch(); }} className="mt-1 w-full rounded-lg border border-forest/25 px-3 py-2">
            <option value="cash">เงินสด</option>
            <option value="transfer">QR</option>
            <option value="card">บัตรเครดิต (Card)</option>
          </select>
        </label>
      </div>
      <p className="mt-3 font-bold text-forest">ยอดคืนเงิน {formatBaht(refund)}</p>
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <button onClick={submit} disabled={pending || (refund === 0 && !Object.values(qty).some(Boolean))} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-forest px-6 py-2.5 text-ivory disabled:opacity-50" data-testid="confirm-return">
        {pending ? "กำลังบันทึก…" : "ยืนยันการคืนสินค้า"}
      </button>
    </div>
  );
}
