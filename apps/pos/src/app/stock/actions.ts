"use server";

import { revalidatePath } from "next/cache";
import { db, receiveStock, setCountedStock } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { getSellable } from "@/lib/products";
import { requireStaff } from "@/lib/session";

async function knownSku(sku: string) {
  return (await getSellable()).products.some((p) => p.sku === sku);
}

export async function receiveAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff();
  const sku = String(form.get("sku") ?? "");
  const qty = Number(form.get("qty"));
  if (!(await knownSku(sku))) return { ok: false, message: "ไม่พบรหัสสินค้านี้ในรายการสินค้า" };
  try {
    receiveStock(db(), sku, qty, user.id, String(form.get("note") ?? ""));
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  revalidatePath("/stock");
  return { ok: true, message: `รับเข้า ${sku} จำนวน ${qty} แล้ว` };
}

/** Count corrections can hide losses, so only managers may make them. */
export async function countAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff("manager");
  const sku = String(form.get("sku") ?? "");
  const counted = Number(form.get("counted"));
  if (!(await knownSku(sku))) return { ok: false, message: "ไม่พบรหัสสินค้านี้ในรายการสินค้า" };
  try {
    setCountedStock(db(), sku, counted, user.id, String(form.get("note") ?? ""));
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  revalidatePath("/stock");
  return { ok: true, message: `ปรับยอด ${sku} เป็น ${counted} แล้ว` };
}
