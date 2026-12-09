"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { filtersToQuery, parseFilters } from "@nlight/catalog/search";

const RESTORE = "nlight:restore";
const key = (query: string) => `nlight:scroll:${query}`;
/** The same results always map to the same key, however the URL was spelled. */
const canonical = (search: string) => filtersToQuery(parseFilters(new URLSearchParams(search)));

/** Marks the next visit to the results page with this query as a return, so its scroll position comes back. */
export function markReturn(search: string) {
  try {
    sessionStorage.setItem(RESTORE, canonical(search));
  } catch {}
}

/**
 * Remembers how far down the results list the customer was. When they come back from a product page
 * (by the back link or the browser's Back button) the same results open at the same position.
 */
export function ScrollMemory() {
  const params = useSearchParams().toString();
  useEffect(() => {
    const search = canonical(params);
    try {
      if (sessionStorage.getItem(RESTORE) === search) {
        sessionStorage.removeItem(RESTORE);
        const y = Number(sessionStorage.getItem(key(search)) ?? 0);
        if (y > 0) {
          // Wait for layout (card sizes are reserved, so one frame is enough) then jump without animation.
          requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
        }
      }
    } catch {}
    let frame = 0;
    // Once the visitor follows a link, freeze the saved position: during the page transition the
    // outgoing list is still mounted while the router scrolls the new page to the top.
    let leaving = false;
    const write = () => {
      try {
        sessionStorage.setItem(key(search), String(Math.round(window.scrollY)));
      } catch {}
    };
    const save = () => {
      if (leaving) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(write);
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("a[href]")) {
        cancelAnimationFrame(frame);
        write();
        leaving = true;
      }
    };
    window.addEventListener("scroll", save, { passive: true });
    document.addEventListener("click", onClick, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", save);
      document.removeEventListener("click", onClick, true);
    };
  }, [params]);
  return null;
}
