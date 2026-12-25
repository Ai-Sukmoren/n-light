import type { Metadata } from "next";
import Link from "next/link";
import { academyCopy, rankViews } from "@/lib/academy";
import { COMP_DISPLAY_VERSION, compV216RankReference, compV216Summary } from "@/lib/comp-display-v216";
import { getLang } from "@/lib/i18n/server";
import { requireMember } from "@/lib/member";
import { Practice } from "./Practice";
import { RankCriteria } from "./RankCriteria";

export async function generateMetadata(): Promise<Metadata> {
  return { title: academyCopy(await getLang()).title, robots: { index: false } };
}

/** Members only. Teaching content and the reference rank table; it reads no sales, credit or rank of the member. */
export default async function Academy() {
  await requireMember();
  const lang = await getLang();
  const A = academyCopy(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
      <Link href="/member" className="text-forest-700 underline">{A.back}</Link>

      <header className="theme-fixed relative mt-4 overflow-hidden rounded-2xl bg-forest p-6 text-ivory sm:p-8">
        <span aria-hidden className="absolute inset-0 opacity-[0.10] [background:repeating-linear-gradient(115deg,transparent_0_9px,#c5ae80_9px_10px)]" />
        <div className="relative grid items-center gap-6 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="eyebrow text-champagne">{A.eyebrow}</p>
            <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">{A.title}</h1>
            <p className="mt-3 max-w-xl text-sm text-ivory/85">{A.intro}</p>
          </div>
          <OpusWheel className="mx-auto h-32 w-32 sm:h-40 sm:w-40" />
        </div>
      </header>

      <nav aria-label={A.title} className="mt-6 flex flex-wrap gap-2">
        {([["#lessons", A.nav.lessons], ["#practice", A.nav.practice], ["#ranks", A.nav.ranks]] as const).map(([href, label]) => (
          <a key={href} href={href} className="inline-flex min-h-11 items-center rounded-full border border-forest/30 px-4 text-sm font-medium text-forest hover:bg-forest/5">{label}</a>
        ))}
      </nav>

      <section id="lessons" aria-labelledby="lessons-title" className="mt-8 scroll-mt-24">
        <h2 id="lessons-title" className="text-xl font-bold text-forest">{A.lessonsTitle}</h2>
        <div className="mt-3 grid gap-4">
          {A.lessons.map((l) => (
            <article key={l.id} className="rounded-2xl border border-forest/10 bg-white/80 p-5" data-testid={`lesson-${l.id}`}>
              <p className="eyebrow text-tagline">{l.stage}</p>
              <h3 className="mt-1 text-lg font-bold text-forest">{l.title}</h3>
              <p className="mt-1 text-sm text-ink/75">{l.summary}</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink/85">
                {l.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <div className="mt-10">
        <Practice
          questions={A.questions}
          copy={{ title: A.practiceTitle, intro: A.practiceIntro, note: A.practiceNote, correct: A.correct, incorrect: A.incorrect, score: A.score, reset: A.reset }}
        />
      </div>

      <div className="mt-10">
        <RankCriteria views={rankViews(lang)} copy={A.rank} />
        <CompV216Table lang={lang} />
      </div>
    </div>
  );
}

/** N-Light's own mark for the four refining stages (dark, white, gold, red) around a flask. Decorative only. */
function OpusWheel({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={className} fill="none" strokeLinecap="round">
      <circle cx="60" cy="60" r="54" stroke="#c5ae80" strokeOpacity="0.35" />
      <path d="M60 16 A44 44 0 0 1 104 60" stroke="#0f1411" strokeWidth="7" />
      <path d="M104 60 A44 44 0 0 1 60 104" stroke="#f7f4ec" strokeWidth="7" />
      <path d="M60 104 A44 44 0 0 1 16 60" stroke="#d9b44a" strokeWidth="7" />
      <path d="M16 60 A44 44 0 0 1 60 16" stroke="#b5523b" strokeWidth="7" />
      <path d="M52 38 h16 M55 38 v15 l-12 21 a6 6 0 0 0 5.2 9 h23.6 a6 6 0 0 0 5.2 -9 l-12 -21 v-15" stroke="#c5ae80" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M46.5 70 h27 l4.2 7.4 a3.5 3.5 0 0 1 -3 5.1 h-29.4 a3.5 3.5 0 0 1 -3 -5.1z" fill="#c5ae80" fillOpacity="0.45" />
      <circle cx="58" cy="62" r="1.6" fill="#c5ae80" />
      <circle cx="63" cy="56" r="1.1" fill="#c5ae80" />
    </svg>
  );
}

/** Full Comp Plan v2.1.6 differential table (display only), so every rank and its D% is visible at once. */
function CompV216Table({ lang }: { lang: "th" | "en" }) {
  const th = lang === "th";
  return (
    <section className="mt-6 rounded-2xl border border-forest/10 bg-white/80 p-5 sm:p-6" data-testid="comp-v216" aria-labelledby="comp-v216-title">
      <h2 id="comp-v216-title" className="text-lg font-bold text-forest">
        {th ? `อัตรา Differential ตามแผนค่าตอบแทน ${COMP_DISPLAY_VERSION} (5%–17%)` : `Differential rates, Compensation Plan ${COMP_DISPLAY_VERSION} (5%–17%)`}
      </h2>
      <p className="mt-1 text-sm text-ink/75">{compV216Summary[lang]}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[280px] text-sm">
          <thead>
            <tr className="text-left text-ink/65">
              <th scope="col" className="p-2 font-normal">{th ? "ยศ" : "Rank"}</th>
              <th scope="col" className="p-2 text-right font-normal">D%</th>
            </tr>
          </thead>
          <tbody>
            {compV216RankReference().map((r) => (
              <tr key={r.label} className="border-t border-ivory-300">
                <th scope="row" className="p-2 text-left font-normal">{r.label}</th>
                <td className="p-2 text-right">{r.differentialPct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
