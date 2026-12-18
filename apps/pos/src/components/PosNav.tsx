import Link from "next/link";
import type { StaffUser } from "@nlight/db";
import { logoutAction } from "@/app/login/actions";

export function PosNav({ user }: { user: StaffUser }) {
  const links = [
    { href: "/", label: "ขาย" },
    { href: "/returns", label: "คืนสินค้า" },
    { href: "/stock", label: "สต็อก" },
    { href: "/members", label: "สมาชิก" },
    { href: "/shifts", label: "กะขาย" },
    ...(user.role === "manager" ? [{ href: "/reports", label: "สรุปยอด" }] : []),
  ];
  return (
    <header className="no-print border-b border-forest/15 bg-forest text-ivory">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
        <span className="font-bold">N·light POS</span>
        <nav className="flex flex-wrap gap-1 text-sm">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-3 py-1.5 hover:bg-white/10">
              {l.label}
            </Link>
          ))}
        </nav>
        <form action={logoutAction} className="ml-auto flex items-center gap-3 text-sm">
          <span>
            {user.display_name} · {user.role === "manager" ? "ผู้จัดการ" : "แคชเชียร์"}
          </span>
          <button className="rounded-full border border-white/40 px-3 py-1 hover:bg-white/10">ออกจากระบบ</button>
        </form>
      </div>
    </header>
  );
}
