import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/session";
import { cookies } from "next/headers";
import { db, isPinDevice } from "@nlight/db";
import { PinLoginForm } from "./PinLoginForm";
import { PIN_DEVICE_COOKIE, staffPinKey } from "@/lib/staffPin";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage() {
  if (await currentStaff()) redirect("/");
  return (
    <div className="mx-auto mt-10 max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-forest/10">
      <h1 className="text-xl font-bold text-forest">N·light POS</h1>
      <p className="mt-1 text-sm text-ink/70">สำหรับพนักงานร้านเท่านั้น</p>
      <LoginForm />
      {staffPinKey() && isPinDevice(db(), (await cookies()).get(PIN_DEVICE_COOKIE)?.value) && <PinLoginForm />}
    </div>
  );
}
