"use server";
import { revalidatePath } from "next/cache";
import { db, endShift, parseCashAmount, recordShiftCash, ShiftError, startShift } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { requireStaff } from "@/lib/session";

async function change(action: "open" | "cash" | "close", form: FormData): Promise<FormState> {
  const user = await requireStaff();
  try {
    const amount = parseCashAmount(String(form.get("amount") ?? ""));
    const id = Number(form.get("id"));
    if (action === "open") startShift(db(), user.id, amount);
    if (action === "close") endShift(db(), user.id, id, amount);
    if (action === "cash") {
      const kind = form.get("kind");
      if (kind !== "paid_in" && kind !== "paid_out") throw new ShiftError("ประเภทรายการไม่ถูกต้อง");
      recordShiftCash(db(), user.id, id, kind, amount, String(form.get("reason") ?? ""), String(form.get("request") ?? ""));
    }
    revalidatePath("/shifts");
    return { ok: true, message: "บันทึกแล้ว" };
  } catch (error) {
    if (error instanceof ShiftError) return { ok: false, message: error.message };
    console.error("Shift action failed", error);
    return { ok: false, message: "บันทึกไม่สำเร็จ กรุณาโหลดหน้าใหม่" };
  }
}
export async function openAction(_: FormState, form: FormData) { return change("open", form); }
export async function cashAction(_: FormState, form: FormData) { return change("cash", form); }
export async function closeAction(_: FormState, form: FormData) { return change("close", form); }