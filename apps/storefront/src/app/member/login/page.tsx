import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import { currentMember } from "@/lib/member";
import { MemberLoginForm } from "./MemberLoginForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.member.loginTitle, robots: { index: false } };
}

export default async function MemberLogin() {
  if (await currentMember()) redirect("/member");
  const M = (await getT()).t.member;
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="font-display text-3xl font-bold text-forest">{M.title}</h1>
      <p className="mt-2 text-sm text-ink/65">{M.loginIntro}</p>
      <MemberLoginForm />
      {process.env.NLIGHT_MANUAL_BETA === "1" && <Link className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-forest/40 px-5 font-medium text-forest hover:bg-forest/5" href="/member/activate">{M.loginActivateBeta}</Link>}
      <p className="mt-8 text-sm text-ink/65">{M.loginHelp}</p>
    </div>
  );
}
