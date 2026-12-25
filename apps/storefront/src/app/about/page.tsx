import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ButtonLink";
import { getT } from "@/lib/i18n/server";
import { localOpening } from "@/lib/i18n/shared";
import { store } from "@/lib/store";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.about.title };
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="text-2xl font-bold text-leaf-900">{title}</h2>
      <div className="mt-4 space-y-4 text-ink/85">{children}</div>
    </section>
  );
}

export default async function AboutPage() {
  const { lang, t } = await getT();
  const a = t.about;
  const team = [
    { name: a.teamNames[0], latin: "Pete" },
    { name: a.teamNames[1], latin: "Ai" },
  ];
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="text-3xl font-bold text-leaf-900">{a.h1}</h1>
      <p className="mt-4 text-lg text-ink/85">{a.intro}</p>

      <Section title={a.team}>
        <ul className="grid gap-4 sm:grid-cols-2">
          {team.map((m) => (
            <li key={m.latin} className="rounded-sm border border-leaf-100 bg-white p-5">
              <p className="text-xl font-bold text-leaf-700">{m.name}</p>
              {lang === "th" && <p className="text-sm text-ink/60">{m.latin}</p>}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="membership" title={a.membership}>
        <p>{a.membershipIntro}</p>
        <ul className="list-disc space-y-2 pl-6">
          {a.membershipRules.map((r) => <li key={r}>{r}</li>)}
        </ul>
        <p className="rounded-xl bg-leaf-50 p-4 text-sm">{a.membershipNote}</p>
        <p className="text-sm">
          <Link href="/member/points-terms" className="underline">{lang === "th" ? "เงื่อนไขสิทธิ์และแต้มสมาชิก" : "Member benefits and points terms"}</Link>
          {" · "}
          <Link href="/privacy" className="underline">{lang === "th" ? "ประกาศความเป็นส่วนตัว" : "Privacy Notice"}</Link>
        </p>
      </Section>

      <Section title={a.nowTitle}>
        <ul className="list-disc space-y-2 pl-6">
          {a.now(localOpening(store.opening, lang)).map((x) => <li key={x}>{x}</li>)}
        </ul>
      </Section>

      <Section title={a.goalsTitle}>
        <p className="text-sm text-ink/60">{a.goalsNote}</p>
        <ul className="list-disc space-y-2 pl-6">
          {a.goals.map((x) => <li key={x}>{x}</li>)}
        </ul>
      </Section>

      <div className="mt-12 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/products">{a.ctaProducts}</ButtonLink>
        <ButtonLink href="/contact" variant="secondary">{a.ctaContact}</ButtonLink>
      </div>
    </div>
  );
}
