"use client";
import Link from "next/link";
import { useActionState } from "react";
import { activateMember } from "./actions";
export function ActivationForm() {
  const [error, run, pending] = useActionState(activateMember, null);
  const input = "mt-1 w-full rounded-lg border px-3 py-2";
  return <form action={run} className="space-y-4">
    <label className="block">รหัสเปิดบัญชี<input className={input} name="token" required minLength={43} maxLength={43} spellCheck={false} autoComplete="off" /></label>
    <label className="block">ตั้งรหัสผ่าน (อย่างน้อย 12 ตัวอักษร)<input className={input} name="password" required type="password" autoComplete="new-password" minLength={12} maxLength={128} /></label>
    <label className="block">ยืนยันรหัสผ่าน<input className={input} name="confirm" required type="password" autoComplete="new-password" minLength={12} maxLength={128} /></label>
    <label className="block">วันเกิด (ค.ศ.)
      <input className={input} name="dob" type="date" required autoComplete="bday" data-testid="dob" />
      <span className="mt-1 block text-xs text-ink/65">เปิดบัญชีสมาชิกได้เฉพาะผู้มีอายุ 20 ปีขึ้นไป</span>
    </label>

    <div className="rounded-lg border border-forest/15 p-3">
      <label className="flex items-start gap-2 text-sm">
        <input className="mt-1" type="checkbox" name="privacy" required data-testid="privacy-ack" />
        <span>ฉันได้อ่านและรับทราบ <Link href="/privacy" target="_blank" className="underline">ประกาศความเป็นส่วนตัว</Link> (จำเป็นต่อการเปิดบัญชี)</span>
      </label>
    </div>

    <div className="rounded-lg border border-dashed border-forest/15 p-3">
      <label className="flex items-start gap-2 text-sm">
        <input className="mt-1" type="checkbox" name="marketing" defaultChecked={false} data-testid="marketing-opt-in" />
        <span>ฉันยินยอมรับข่าวสารและโปรโมชันจาก N-light (ไม่บังคับ เลือกหรือไม่เลือกก็เปิดบัญชีได้ และถอนความยินยอมได้ภายหลัง)</span>
      </label>
    </div>

    <button disabled={pending} className="rounded-full bg-forest px-5 py-2 text-ivory">{pending ? "กำลังตรวจสอบ…" : "เปิดบัญชี"}</button>
    {error && <p role="alert" className="text-red-800">{error}</p>}
  </form>;
}
