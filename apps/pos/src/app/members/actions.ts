"use server";

import { revalidatePath } from "next/cache";
import { createMember, db, setMemberPassword, setMemberStatus } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { requireStaff } from "@/lib/session";

/** Registers a member. Joining never creates credit; only confirmed sales do. */
export async function createMemberAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff();
  try {
    const m = createMember(db(), {
      displayName: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      sponsorCode: String(form.get("sponsor") ?? ""),
      createdByUserId: user.id,
    });
    revalidatePath("/members");
    return { ok: true, message: `สมัครสมาชิกแล้ว รหัส ${m.code}` };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export async function memberPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff("manager");
  try {
    setMemberPassword(db(), String(form.get("code") ?? ""), String(form.get("password") ?? ""));
    revalidatePath("/members");
    return { ok: true, message: "ตั้งรหัสผ่านเข้าหน้าสมาชิกแล้ว" };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export async function memberStatusAction(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff("manager");
  const status = form.get("status") === "inactive" ? "inactive" : "active";
  try {
    setMemberStatus(db(), String(form.get("code") ?? ""), status);
    revalidatePath("/members");
    return { ok: true, message: status === "active" ? "เปิดใช้งานแล้ว" : "ระงับแล้ว" };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
