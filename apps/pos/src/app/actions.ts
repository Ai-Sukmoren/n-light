"use server";

import { checkout, db, findMember, quoteSale, SaleError, type SaleTender } from "@nlight/db";
import { requireStaff } from "@/lib/session";
import { priceLookup } from "@/lib/products";

export type CheckoutRequest = {
  idempotencyKey: string;
  expectedTotalSatang: number;
  lines: { sku: string; qty: number }[];
  payment: SaleTender;
  customerMemberCode: string;
  sellingMemberCode: string;
};
export type CheckoutResult = { ok: true; receiptNo: string; duplicate: boolean } | { ok: false; error: string; refreshQuote?: boolean };

type QuoteRequest = Pick<CheckoutRequest, "lines" | "customerMemberCode">;

export async function quoteAction(req: QuoteRequest): Promise<
  { ok: true; subtotal: number; discount: number; total: number } | { ok: false; error: string }
> {
  await requireStaff();
  try {
    return { ok: true, ...quoteSale(db(), { lines: (req.lines ?? []).map((l) => ({ sku: String(l.sku), qty: Number(l.qty) })), customerMemberCode: req.customerMemberCode, priceOf: await priceLookup() }) };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error("quote failed", e);
    return { ok: false, error: "ตรวจยอดไม่ได้ กรุณาลองอีกครั้ง" };
  }
}

/** Prices and tier discounts come from the server; the client sends only SKUs, quantities, and member codes. */
export async function checkoutAction(req: CheckoutRequest): Promise<CheckoutResult> {
  const user = await requireStaff();
  try {
    if (!Number.isSafeInteger(req.expectedTotalSatang) || req.expectedTotalSatang < 0) {
      return { ok: false, error: "กรุณาตรวจยอดชำระก่อน", refreshQuote: true };
    }
    if (req.payment?.method === "split" && process.env.NLIGHT_ENABLE_SPLIT_TENDER !== "1") {
      return { ok: false, error: "ยังไม่เปิดใช้ชำระแบบเงินสดร่วมกับเงินโอน" };
    }
    if (req.payment?.method === "card" && process.env.NLIGHT_ENABLE_CARD_TENDER !== "1") {
      return { ok: false, error: "ยังไม่เปิดใช้บัตรเครดิตใน POS" };
    }
    const r = checkout(db(), {
      expectedTotalSatang: req.expectedTotalSatang,
      idempotencyKey: String(req.idempotencyKey),
      cashier: { id: user.id, role: user.role },
      requireOpenShift: process.env.NLIGHT_REQUIRE_POS_SHIFT === "1",
      lines: (req.lines ?? []).map((l) => ({ sku: String(l.sku), qty: Number(l.qty) })),
      priceOf: await priceLookup(),
      payment: req.payment?.method === "split" || req.payment?.method === "card" ? req.payment : {
        method: req.payment?.method,
        cashReceivedSatang: req.payment?.cashReceivedSatang == null ? null : Number(req.payment.cashReceivedSatang),
      },
      customerMemberCode: req.customerMemberCode,
      sellingMemberCode: req.sellingMemberCode,
    });
    return { ok: true, receiptNo: r.receiptNo, duplicate: r.duplicate };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message, refreshQuote: e.code === "price_changed" };
    console.error("checkout failed", e);
    return { ok: false, error: "บันทึกการขายไม่สำเร็จ ยังไม่มีการตัดสต็อกหรือบันทึกยอด กดยืนยันอีกครั้งได้" };
  }
}

/** Shows the member's name next to a typed code, so the cashier can confirm with the customer. */
export async function lookupMemberAction(code: string): Promise<string | null> {
  await requireStaff();
  const m = code.trim() ? findMember(db(), code) : null;
  return m && m.status === "active" ? `${m.display_name} (${m.member_code} · ${m.tier})` : null;
}

// A till may check only its own attempt after a disconnect; never expose another cashier's receipt.
export async function recoverCheckoutAction(key: string): Promise<{ receiptNo: string | null }> {
  const user = await requireStaff();
  if (typeof key !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { receiptNo: null };
  }
  const row = db().prepare("SELECT receipt_no FROM sales WHERE idempotency_key = ? AND cashier_user_id = ?")
    .get(key, user.id) as { receipt_no: string } | undefined;
  return { receiptNo: row?.receipt_no ?? null };
}
