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
    ...(user.role === "manager" ? [{ href: "/reports", label: "สรุปยอด" }] : []),
  ];
  return (
    <header className="no-print border-b border-neutral-800 bg-neutral-950 text-white">
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2 lg:flex lg:gap-5">
        <span className="whitespace-nowrap font-bold tracking-wide">N·light POS</span>
        <nav aria-label="เมนู POS" className="col-span-2 row-start-2 flex flex-wrap gap-1 text-sm">
          {links.map((l) => (
            <PosNavLink key={l.href} href={l.href} label={l.label} />
          ))}
        </nav>
        <form action={logoutAction} className="col-start-2 row-start-1 ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-2 text-xs sm:text-sm">
          <span className="max-w-28 truncate sm:max-w-48">
            {user.display_name} · {user.role === "manager" ? "ผู้จัดการ" : "แคชเชียร์"}
          </span>
          <button className="min-h-11 rounded-lg border border-white/40 px-2.5 hover:bg-white/15">ออกจากระบบ</button>
        </form>
      </div>
    </header>
  );
}
