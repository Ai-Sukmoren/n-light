"use server";

import { createReturn, db, SaleError } from "@nlight/db";
import { requireStaff } from "@/lib/session";

export type ReturnRequest = {
  idempotencyKey: string;
  receiptNo: string;
  reason: string;
  refundMethod: "cash" | "transfer";
  lines: { saleLineId: number; qty: number; restock: boolean }[];
};

export async function returnAction(req: ReturnRequest): Promise<{ ok: true; returnNo: string } | { ok: false; error: string }> {
  const user = await requireStaff();
  try {
    const r = createReturn(db(), {
      idempotencyKey: String(req.idempotencyKey),
      receiptNo: String(req.receiptNo),
      userId: user.id,
      requireOpenShift: process.env.NLIGHT_REQUIRE_POS_SHIFT === "1",
      reason: String(req.reason ?? ""),
      refundMethod: req.refundMethod,
      lines: (req.lines ?? []).map((l) => ({ saleLineId: Number(l.saleLineId), qty: Number(l.qty), restock: Boolean(l.restock) })),
    });
    return { ok: true, returnNo: r.returnNo };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error("return failed", e);
    return { ok: false, error: "บันทึกการคืนไม่สำเร็จ ยังไม่มีการคืนเงินหรือปรับสต็อก กดยืนยันอีกครั้งได้" };
  }
}
