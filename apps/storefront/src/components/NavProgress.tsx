"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { markReturn } from "./ScrollMemory";

const START = "nlight:navstart";

/** Call before a programmatic router.push so the bar (and skeletons) appear for it too. */
export function startNavProgress(href?: string) {
  window.dispatchEvent(new CustomEvent(START, { detail: href }));
}

// Where the pending navigation is going, shared with components that show skeletons.
let pendingUrl: URL | null = null;
const listeners = new Set<() => void>();
function setPending(url: URL | null) {
  pendingUrl = url;
  listeners.forEach((l) => l());
}
/** The destination of the navigation in progress, or null. */
export function usePendingNavigation() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => pendingUrl,
    () => null,
  );
}

/**
 * Thin deep-green bar at the top of the window while a navigation is pending.
 * It starts on a same-site link click or form submit and finishes when the URL changes;
 * there is no minimum display time.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [state, setStateRaw] = useState<"idle" | "loading" | "done">("idle");
  const stateRef = useRef(state);
  const setState = (s: typeof state) => {
    stateRef.current = s;
    setStateRaw(s);
  };
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  // URL changed: navigation finished.
  useEffect(() => {
    if (stateRef.current !== "loading") return;
    clear();
    setPending(null);
    setState("done");
    timers.current.push(window.setTimeout(() => setState("idle"), 250));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  // Browser Back/Forward into the results list restores its scroll position (see ScrollMemory).
  useEffect(() => {
    const onPop = () => markReturn(location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const start = (to?: URL) => {
      clear();
      setState("loading");
      setPending(to ?? null);
      // Safety net: never leave the bar up if a navigation is abandoned.
      timers.current.push(window.setTimeout(() => { setState("idle"); setPending(null); }, 15000));
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page or #hash
      start(url);
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if ((form.method || "get").toLowerCase() !== "get") return;
      const url = new URL(form.action, location.href);
      url.search = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
      start(url);
    };
    const onStart = (e: Event) => {
      const href = (e as CustomEvent<string | undefined>).detail;
      start(href ? new URL(href, location.href) : undefined);
    };
    // Capture phase: runs before next/link calls preventDefault.
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener(START, onStart);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener(START, onStart);
      clear();
    };
  }, []);

  return (
    <div
      aria-hidden
      data-state={state}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] data-[state=idle]:opacity-0"
    >
      <div
        className={`h-full origin-left bg-forest transition-transform ${
          state === "loading" ? "scale-x-[0.8] duration-[8000ms] ease-out" : state === "done" ? "scale-x-100 duration-200" : "scale-x-0 duration-0"
        }`}
      />
    </div>
  );
}
