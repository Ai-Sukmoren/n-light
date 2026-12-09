"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useTransition } from "react";
import { clientDict } from "@/lib/i18n/client-dict";
import { LANG_COOKIE, THEME_COOKIE, type Lang } from "@/lib/i18n/shared";

const LangContext = createContext<Lang>("th");

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext value={lang}>{children}</LangContext>;
}

export const useLang = () => use(LangContext);
export const useT = () => clientDict[use(LangContext)];

const cookiePath = process.env.NEXT_PUBLIC_BASE_PATH || "/";
function remember(name: string, value: string) {
  document.cookie = `${name}=${value}; path=${cookiePath}; max-age=31536000; samesite=lax`;
}

const chip = "grid h-10 min-w-10 place-items-center rounded-full border border-forest/15 px-2.5 text-xs font-bold text-forest transition hover:border-forest/50 active:scale-95 disabled:opacity-50";

/** Language and light/dark switches for the header. */
export function Prefs({ className = "" }: { className?: string }) {
  const lang = use(LangContext);
  const t = clientDict[lang].prefs;
  const router = useRouter();
  const [pending, start] = useTransition();

  function switchLang() {
    remember(LANG_COOKIE, lang === "th" ? "en" : "th");
    start(() => router.refresh());
  }

  function switchTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    root.dataset.theme = next;
    remember(THEME_COOKIE, next);
  }

  return (
    <div className={`items-center gap-1.5 ${className}`}>
      <button type="button" onClick={switchLang} disabled={pending} aria-label={t.switchLabel} lang={lang === "th" ? "en" : "th"} className={chip}>
        {lang === "th" ? "EN" : "ไทย"}
      </button>
      <button type="button" onClick={switchTheme} className={chip}>
        {/* Which icon shows is decided by CSS, so it is right on the first paint whatever the device prefers. */}
        <span className="flex dark:hidden" aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>
        </span>
        <span className="hidden dark:flex" aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        </span>
        <span className="sr-only dark:hidden">{t.dark}</span>
        <span className="sr-only hidden dark:inline">{t.light}</span>
      </button>
    </div>
  );
}
