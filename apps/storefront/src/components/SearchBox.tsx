"use client";

import Form from "next/form";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CategorySlug } from "@nlight/catalog/categories";
import { matchScore, normalize } from "@nlight/catalog/search";
import { localSize } from "@/lib/i18n/shared";
import { startNavProgress } from "./NavProgress";
import { useLang, useT } from "./Prefs";

export type SearchEntry = { sku: string; name: string; size: string; category: CategorySlug };

type Suggestion =
  | { kind: "query"; label: string; href: string }
  | { kind: "category"; label: string; href: string }
  | { kind: "product"; label: string; detail: string; href: string };

const MAX_PRODUCTS = 6;

/** Header search. Suggestions come only from published catalog records passed in by the layout. */
export function SearchBox({ entries, cats }: { entries: SearchEntry[]; cats: { slug: CategorySlug; name: string }[] }) {
  const lang = useLang();
  const t = useT().search;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlQuery = pathname === "/products" ? (params.get("q") ?? "") : "";
  const [value, setValue] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);

  // Keep the box in step with the URL (e.g. after "ล้างตัวกรอง" or the back button).
  useEffect(() => setValue(urlQuery), [urlQuery]);

  const suggestions = useMemo<Suggestion[]>(() => {
    const q = value.trim();
    if (!normalize(q)) return [];
    const out: Suggestion[] = [{ kind: "query", label: t.suggest(q), href: `/products?q=${encodeURIComponent(q)}` }];
    for (const c of cats) {
      if (normalize(c.name).includes(normalize(q))) out.push({ kind: "category", label: c.name, href: `/products?cat=${c.slug}` });
    }
    entries
      .map((e) => ({ e, s: matchScore(e, q) }))
      .filter((x) => x.s > 1) // name or SKU matches; category matches are covered above
      .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name, lang))
      .slice(0, MAX_PRODUCTS)
      .forEach(({ e }) => out.push({ kind: "product", label: e.name, detail: `${localSize(e.size, lang)} · ${e.sku}`, href: `/products/${encodeURIComponent(e.sku)}` }));
    return out;
  }, [value, entries, cats, lang, t]);

  useEffect(() => {
    const close = (ev: PointerEvent) => {
      if (!wrapRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  function go(href: string) {
    setOpen(false);
    startNavProgress(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${href}`);
    router.push(href);
  }

  const showList = open && suggestions.length > 1;

  return (
    <div ref={wrapRef} className="relative w-full">
      <Form
        action="/products"
        role="search"
        aria-label={t.label}
        onSubmit={(e) => {
          if (showList && active > 0) {
            e.preventDefault();
            go(suggestions[active].href);
          } else setOpen(false);
        }}
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          {t.label}
        </label>
        <div className="flex h-11 items-center rounded-full border border-ivory-300 bg-white pl-4 pr-1 focus-within:border-forest-500 focus-within:ring-2 focus-within:ring-forest-500/20">
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-forest-500" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id={`${listId}-input`}
            name="q"
            type="search"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (!showList) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => (i + 1) % suggestions.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
              } else if (e.key === "Escape") setOpen(false);
            }}
            placeholder={t.placeholder}
            enterKeyHint="search"
            autoComplete="off"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none placeholder:text-ink/45 [&::-webkit-search-cancel-button]:hidden"
          />
          <button type="submit" className="h-9 shrink-0 rounded-full bg-forest px-4 text-sm font-bold text-ivory hover:bg-forest-700">
            {t.submit}
          </button>
        </div>
      </Form>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t.list}
          className="absolute inset-x-0 top-12 z-50 overflow-hidden rounded-2xl border border-ivory-300 bg-white py-1 shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li
              key={`${s.kind}-${s.href}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => go(s.href)}
              className={`flex cursor-pointer items-baseline gap-2 px-4 py-2.5 ${i === active ? "bg-sage" : "hover:bg-ivory"}`}
            >
              {s.kind === "category" && <span className="shrink-0 rounded bg-glow-100 px-1.5 text-xs text-ink/70">{t.cat}</span>}
              <span className={s.kind === "query" ? "font-bold text-forest-700" : "text-ink"}>{s.label}</span>
              {s.kind === "product" && <span className="ml-auto shrink-0 text-xs text-ink/55">{s.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
