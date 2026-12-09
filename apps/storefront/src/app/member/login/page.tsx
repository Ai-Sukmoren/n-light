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
      <p className="mt-2 text-ink/75">{M.loginIntro}</p>
      <MemberLoginForm />
      <p className="mt-6 text-sm text-ink/65">{M.loginHelp}</p>
    </div>
  );
}
