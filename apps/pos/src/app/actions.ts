"use server";

import { checkout, db, findMember, SaleError } from "@nlight/db";
import { requireStaff } from "@/lib/session";
import { priceLookup } from "@/lib/products";

export type CheckoutRequest = {
  idempotencyKey: string;
  lines: { sku: string; qty: number }[];
  discountSatang: number;
  payment: { method: "cash" | "transfer"; cashReceivedSatang: number | null };
  customerMemberCode: string;
  sellingMemberCode: string;
};
export type CheckoutResult = { ok: true; receiptNo: string; duplicate: boolean } | { ok: false; error: string };

/** Prices come from the product list on the server; the client sends only SKUs and quantities. */
export async function checkoutAction(req: CheckoutRequest): Promise<CheckoutResult> {
  const user = await requireStaff();
  try {
    const r = checkout(db(), {
      idempotencyKey: String(req.idempotencyKey),
      cashier: { id: user.id, role: user.role },
      lines: (req.lines ?? []).map((l) => ({ sku: String(l.sku), qty: Number(l.qty) })),
      priceOf: await priceLookup(),
      discountSatang: Number(req.discountSatang) || 0,
      payment: {
        method: req.payment?.method,
        cashReceivedSatang: req.payment?.cashReceivedSatang == null ? null : Number(req.payment.cashReceivedSatang),
      },
      customerMemberCode: req.customerMemberCode,
      sellingMemberCode: req.sellingMemberCode,
    });
    return { ok: true, receiptNo: r.receiptNo, duplicate: r.duplicate };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error("checkout failed", e);
    return { ok: false, error: "บันทึกการขายไม่สำเร็จ ยังไม่มีการตัดสต็อกหรือบันทึกยอด กดยืนยันอีกครั้งได้" };
  }
}

/** Shows the member's name next to a typed code, so the cashier can confirm with the customer. */
export async function lookupMemberAction(code: string): Promise<string | null> {
  await requireStaff();
  const m = code.trim() ? findMember(db(), code) : null;
  return m && m.status === "active" ? `${m.display_name} (${m.member_code})` : null;
}
