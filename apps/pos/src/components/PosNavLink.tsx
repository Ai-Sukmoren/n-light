"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PosNavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  return (
    <Link href={href} aria-current={pathname === href || (href === "/customers" && pathname.startsWith("/customers/")) ? "page" : undefined} className="flex min-h-11 items-center rounded-lg px-2.5 hover:bg-white/15 aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-neutral-950">
      {label}
    </Link>
  );
}
