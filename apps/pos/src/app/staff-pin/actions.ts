"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, pairPinDevice, PIN_DEVICE_SECONDS, revokePairedDevices, setStaffPin, StaffPinError, staffPinLogin } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { requireStaff, STAFF_COOKIE } from "@/lib/session";
import { POS_COOKIE_PATH, PIN_DEVICE_COOKIE, staffPinKey } from "@/lib/staffPin";

const scope = { httpOnly: true, secure: true, sameSite: "strict", path: POS_COOKIE_PATH } as const;
function errorState(err: unknown): FormState {
  if (err instanceof StaffPinError) return { ok: false, message: err.message };
  console.error("Staff PIN operation failed", err);
  return { ok: false, message: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" };
}

export async function managerDeviceAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff("manager");
  if (!staffPinKey()) return { ok: false, message: "ยังไม่เปิดใช้ PIN" };
  const jar = await cookies();
  const password = String(form.get("password") ?? "");
  const operation = form.get("op");
  try {
    if (operation === "revoke") {
      revokePairedDevices(db(), user.id, password);
    } else if (operation === "pair") {
      const token = pairPinDevice(db(), user.id, password, jar.get(PIN_DEVICE_COOKIE)?.value);
      jar.set(PIN_DEVICE_COOKIE, token, { ...scope, maxAge: PIN_DEVICE_SECONDS });
    } else return { ok: false, message: "รายการไม่ถูกต้อง" };
    revalidatePath("/staff-pin");
    return { ok: true, message: operation === "revoke" ? "ยกเลิกทุกเครื่องที่คุณจับคู่แล้ว" : "จับคู่เครื่องนี้แล้ว (30 วัน)" };
  } catch (err) {
    return errorState(err);
  }
}

export async function ownPinAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff();
  const key = staffPinKey();
  if (!key || user.role !== "cashier") return { ok: false, message: "บัญชีนี้ใช้ PIN ไม่ได้" };
  const jar = await cookies();
  const password = String(form.get("password") ?? "");
  const operation = form.get("op");
  if (operation !== "remove" && operation !== "save") return { ok: false, message: "รายการไม่ถูกต้อง" };
  const pin = operation === "remove" ? null : String(form.get("pin") ?? "");
  if (pin !== null && pin !== form.get("confirm")) return { ok: false, message: "PIN ที่ยืนยันไม่ตรงกัน" };
  try {
    setStaffPin(db(), user.id, password, jar.get(PIN_DEVICE_COOKIE)?.value, pin, key);
    revalidatePath("/staff-pin");
    return { ok: true, message: pin === null ? "ปิด PIN สำหรับบัญชีคุณแล้ว" : "บันทึก PIN แล้ว" };
  } catch (err) {
    return errorState(err);
  }
}

export async function pinLoginAction(_: FormState, form: FormData): Promise<FormState> {
  const key = staffPinKey();
  if (!key) return { ok: false, message: "ยังไม่เปิดใช้ PIN" };
  const jar = await cookies();
  try {
    const result = staffPinLogin(db(), jar.get(PIN_DEVICE_COOKIE)?.value, String(form.get("username") ?? "").trim(), String(form.get("pin") ?? ""), key);
    if (!result.ok) return { ok: false, message: result.reason === "locked"
      ? "PIN ถูกพัก 15 นาที ใช้รหัสผ่านเข้าได้ตามปกติ" : "PIN ไม่ถูกต้องหรือเครื่องยังไม่ได้จับคู่" };
    jar.set(STAFF_COOKIE, result.token, { ...scope, maxAge: 12 * 3600 });
  } catch (err) {
    return errorState(err);
  }
  redirect("/");
}