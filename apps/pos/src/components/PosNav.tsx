import { PosNavLink } from "./PosNavLink";
import type { StaffUser } from "@nlight/db";
import { staffPinKey } from "@/lib/staffPin";
import { logoutAction } from "@/app/login/actions";

export function PosNav({ user }: { user: StaffUser }) {
  const links = [
    { href: "/", label: "ขาย" },
    { href: "/returns", label: "คืนสินค้า" },
    { href: "/stock", label: "สต็อก" },
    { href: "/members", label: "สมาชิก" },
    { href: "/shifts", label: "กะขาย" },
    ...(staffPinKey() ? [{ href: "/staff-pin", label: "PIN เครื่องขาย" }] : []),
    ...(user.role === "manager" ? [{ href: "/customers", label: "ประวัติลูกค้า" }] : []),
    ...(user.role === "manager" ? [{ href: "/reports", label: "สรุปยอด" }] : []),
  ];
  return (
    <header className="no-print nl-pos-nav text-white">
      <div className="nl-nav-inner mx-auto">
        <span className="nl-brand"><svg aria-hidden="true" viewBox="0 0 28 28" width="29" height="29"><rect width="28" height="28" rx="7" fill="white" fillOpacity=".16"/><path d="M6 17l4-7 4 7 4-7 4 5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>N-light POS</span>
        <nav aria-label="เมนู POS" className="nl-nav-links text-sm">
          {links.map((l) => (
            <PosNavLink key={l.href} href={l.href} label={l.label} />
          ))}
        </nav>
        <form action={logoutAction} className="nl-staff flex min-w-0 items-center justify-end gap-x-2 text-xs sm:text-sm">
          <span className="max-w-28 truncate sm:max-w-48">
            {user.display_name} · {user.role === "manager" ? "ผู้จัดการ" : "แคชเชียร์"}
          </span>
          <button className="min-h-11 rounded-lg border border-white/40 px-2.5 hover:bg-white/15">ออกจากระบบ</button>
        </form>
      </div>
    </header>
  );
}
