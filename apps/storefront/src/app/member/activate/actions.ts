"use server";
import { notFound, redirect } from "next/navigation";
import { db, redeemMemberActivation } from "@nlight/db/public";
export async function activateMember(_: string | null, form: FormData): Promise<string | null> {
  if (process.env.NLIGHT_MANUAL_BETA !== "1") notFound();
  const password = String(form.get("password") ?? "");
  if (password.length < 12 || password.length > 128 || /^[+\d\s()-]+$/.test(password)) return "ใช้ 12–128 ตัวอักษร ไม่ใช้เบอร์โทรหรือเลขอย่างเดียว";
  if (password !== form.get("confirm")) return "รหัสผ่านไม่ตรงกัน";
  if (!redeemMemberActivation(db(), String(form.get("token") ?? "").trim(), password)) return "รหัสเปิดบัญชีไม่ถูกต้อง หมดอายุ หรือใช้แล้ว";
  redirect("/member/login");
}
