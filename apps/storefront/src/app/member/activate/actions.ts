"use server";
import { notFound, redirect } from "next/navigation";
import { db, redeemMemberActivationWithCompliance } from "@nlight/db/public";

const checked = (v: FormDataEntryValue | null) => v === "on" || v === "true" || v === "1";

export async function activateMember(_: string | null, form: FormData): Promise<string | null> {
  if (process.env.NLIGHT_MANUAL_BETA !== "1") notFound();
  const password = String(form.get("password") ?? "");
  if (password.length < 12 || password.length > 128 || /^[+\d\s()-]+$/.test(password)) return "ใช้ 12–128 ตัวอักษร ไม่ใช้เบอร์โทรหรือเลขอย่างเดียว";
  if (password !== form.get("confirm")) return "รหัสผ่านไม่ตรงกัน";

  // Server-side checks (the browser checks are only a convenience).
  const result = redeemMemberActivationWithCompliance(db(), String(form.get("token") ?? "").trim(), password, {
    dateOfBirth: String(form.get("dob") ?? ""),
    privacyAccepted: checked(form.get("privacy")),
    marketingOptIn: checked(form.get("marketing")),
    channel: "activate",
  });
  if (!result.ok) {
    switch (result.reason) {
      case "dob_required": return "กรุณากรอกวันเกิด";
      case "dob_invalid": return "วันเกิดไม่ถูกต้อง กรุณากรอกเป็นวัน/เดือน/ปี ค.ศ.";
      case "underage": return "เปิดบัญชีสมาชิกได้เฉพาะผู้มีอายุ 20 ปีขึ้นไป";
      case "privacy_required": return "กรุณายืนยันว่าได้อ่านและรับทราบประกาศความเป็นส่วนตัว";
      default: return "รหัสเปิดบัญชีไม่ถูกต้อง หมดอายุ หรือใช้แล้ว";
    }
  }
  redirect("/member/login");
}
