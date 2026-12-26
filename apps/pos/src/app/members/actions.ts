"use server";

import { revalidatePath } from "next/cache";
import { createMember, db, formatMemberCode, issueMemberActivation, setMemberPassword, setMemberStatus } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { requireStaff } from "@/lib/session";

/** Registers a member. Joining never creates credit; only confirmed sales do. */
export async function createMemberAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff();
  try {
    const m = createMember(db(), {
      displayName: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      sponsorCode: String(form.get("sponsor") ?? ""),
      createdByUserId: user.id,
    });
    revalidatePath("/members");
    return { ok: true, message: `สมัครสมาชิกแล้ว รหัส ${formatMemberCode(m.code)}` };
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

export async function issueActivationAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff("manager");
  if (process.env.NLIGHT_MANUAL_BETA !== "1") return { ok: false, message: "Beta is disabled." };
  const code = issueMemberActivation(db(), user.id, String(form.get("code") ?? ""));
  if (!code) return { ok: false, message: "This member is not eligible for activation." };
  return { ok: true, message: "One-time code (valid 30 minutes): " + code };
}
