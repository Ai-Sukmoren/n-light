"use server";

import { revalidatePath } from "next/cache";
import { createReturn, db, SaleError, voidSale, type RefundMethod } from "@nlight/db";
import { requireStaff } from "@/lib/session";

export type ReturnRequest = {
  idempotencyKey: string;
  receiptNo: string;
  reason: string;
  refundMethod: RefundMethod;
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
    revalidatePath("/returns");
    revalidatePath("/shifts");
    return { ok: true, returnNo: r.returnNo };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error("return failed", e);
    return { ok: false, error: "บันทึกการคืนไม่สำเร็จ ยังไม่มีการคืนเงินหรือปรับสต็อก กดยืนยันอีกครั้งได้" };
  }
}

export async function voidSaleAction(req: {
  receiptNo: string;
  reason: string;
}): Promise<{ ok: true; receiptNo: string; restoredCouponCode: string | null } | { ok: false; error: string }> {
  const user = await requireStaff();
  if (user.role !== "manager") {
    return { ok: false, error: "เฉพาะผู้จัดการหรือผู้ดูแลระบบเท่านั้นที่ยกเลิกบิล (Void) ได้" };
  }
  try {
    const r = voidSale(db(), {
      receiptNo: String(req.receiptNo ?? ""),
      userId: user.id,
      reason: String(req.reason ?? ""),
    });
    revalidatePath("/returns");
    revalidatePath(`/receipt/${r.receiptNo}`);
    revalidatePath("/shifts");
    revalidatePath("/reports");
    return { ok: true, receiptNo: r.receiptNo, restoredCouponCode: r.restoredCouponCode };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error("void failed", e);
    return { ok: false, error: "ยกเลิกบิลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" };
  }
}
