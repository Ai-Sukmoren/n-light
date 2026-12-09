"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, staffLogin, staffLogout } from "@nlight/db";
import { STAFF_COOKIE } from "@/lib/session";

// The staff cookie is scoped to the POS path, so it is never sent to the storefront or other sites on the same host.
const cookiePath = process.env.NEXT_PUBLIC_BASE_PATH || "/";

/** The typed username is returned with the error, so the form keeps it after a failed attempt. */
export type LoginState = { error: string; username: string } | null;

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!username || !password) return { error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน", username };
  const result = staffLogin(db(), username, password);
  if (!result.ok) {
    return {
      username,
      error: result.reason === "locked" ? "เข้าสู่ระบบผิดหลายครั้ง บัญชีนี้ถูกพักไว้ 15 นาที" : "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง",
    };
  }
  (await cookies()).set(STAFF_COOKIE, result.token, { httpOnly: true, secure: true, sameSite: "strict", path: cookiePath, maxAge: 12 * 3600 });
  redirect("/");
}

export async function logoutAction() {
  const jar = await cookies();
  staffLogout(db(), jar.get(STAFF_COOKIE)?.value);
  jar.delete({ name: STAFF_COOKIE, path: cookiePath });
  redirect("/login");
}
