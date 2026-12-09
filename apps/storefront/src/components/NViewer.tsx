"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useRef, useState } from "react";
import type { NScene } from "./three/n-scene";

type State = "still" | "loading" | "ready" | "error";

/**
 * Still image first; the interactive 3D sculpture loads only when the visitor asks for it.
 * The scene is generated in code, so download progress can't be measured: the frame says
 * "กำลังโหลดโมเดล…" rather than showing a made-up percentage. On failure the still stays.
 */
export function NViewer({ still, alt }: { still: StaticImageData; alt: string }) {
  const [state, setState] = useState<State>("still");
  const [attempt, setAttempt] = useState(0);
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<NScene | null>(null);

  useEffect(() => {
    if (state !== "loading") return;
    let cancelled = false;
    (async () => {
      try {
        const { mountNScene } = await import("./three/n-scene");
        if (cancelled || !mountRef.current) return;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sceneRef.current = mountNScene(mountRef.current, { reducedMotion });
        // Reveal after the first frame has been drawn, so the still never flashes away early.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (cancelled) return;
            setState("ready");
            mountRef.current?.focus({ preventScroll: true });
          }),
        );
      } catch (err) {
        console.error("3D model failed to load", err);
        sceneRef.current?.dispose();
        sceneRef.current = null;
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, attempt]);

  // Leaving 3D (or the page) releases the GPU resources.
  useEffect(() => {
    if (state === "still" || state === "error") {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    }
  }, [state]);
  useEffect(() => () => sceneRef.current?.dispose(), []);

  const live = state === "loading" || state === "ready";

  /** Arrow keys rotate, + / − zoom, Home resets, Escape returns to the still image. */
  function onKey(e: React.KeyboardEvent) {
    const s = sceneRef.current;
    if (!s || state !== "ready") return;
    const step = Math.PI / 12;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => s.rotate(step, 0),
      ArrowRight: () => s.rotate(-step, 0),
      ArrowUp: () => s.rotate(0, -step / 2),
      ArrowDown: () => s.rotate(0, step / 2),
      "+": () => s.zoom(0.85),
      "=": () => s.zoom(0.85),
      "-": () => s.zoom(1 / 0.85),
      Home: () => s.reset(),
      Escape: () => setState("still"),
    };
    const run = actions[e.key];
    if (run) {
      e.preventDefault();
      run();
    }
  }

  return (
    <figure className="relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] bg-[#f3ecdf]" data-state={state}>
      <Image src={still} alt={alt} fill priority sizes="(min-width: 1024px) 520px, 100vw" placeholder="blur" className="object-cover" />
      {live && (
        <div
          ref={mountRef}
          aria-label="โมเดล 3 มิติของตัวอักษร N ลากหรือปัดเพื่อหมุน หรือใช้ปุ่มลูกศรบนแป้นพิมพ์ ปุ่ม + และ − เพื่อซูม ปุ่ม Home เพื่อรีเซ็ต"
          aria-roledescription="โมเดล 3 มิติ"
          role="application"
          tabIndex={state === "ready" ? 0 : -1}
          onKeyDown={onKey}
          className={`absolute inset-0 rounded-[2rem] transition-opacity duration-300 focus-visible:outline-offset-[-4px] ${state === "ready" ? "opacity-100" : "opacity-0"}`}
        />
      )}

      <figcaption className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-end gap-2">
        {state === "still" && (
          <button type="button" onClick={() => setState("loading")} className="min-h-11 rounded-full bg-ivory/95 px-5 text-sm font-bold text-forest shadow-sm hover:bg-white">
            ดูแบบ 3D
          </button>
        )}
        {state === "loading" && (
          <p role="status" className="min-h-11 rounded-full bg-ivory/95 px-5 py-2.5 text-sm text-forest shadow-sm">
            กำลังโหลดโมเดล…
          </p>
        )}
        {state === "ready" && (
          <>
            <p className="mr-auto hidden rounded-full bg-ivory/80 px-3 py-1 text-xs text-ink/70 sm:block">ลากเพื่อหมุน · ลูกศรบนแป้นพิมพ์ก็ได้</p>
            <button type="button" onClick={() => sceneRef.current?.reset()} className="min-h-11 rounded-full bg-ivory/95 px-4 text-sm font-bold text-forest shadow-sm hover:bg-white">
              รีเซ็ตมุมมอง
            </button>
            <button type="button" onClick={() => setState("still")} className="min-h-11 rounded-full bg-forest px-4 text-sm font-bold text-ivory shadow-sm hover:bg-forest-700">
              กลับไปดูภาพนิ่ง
            </button>
          </>
        )}
        {state === "error" && (
          <div role="alert" className="flex items-center gap-2 rounded-full bg-ivory/95 py-1 pl-4 pr-1 text-sm text-ink shadow-sm">
            โหลดโมเดลไม่สำเร็จ
            <button type="button" onClick={() => { setAttempt((a) => a + 1); setState("loading"); }} className="min-h-10 rounded-full bg-forest px-4 font-bold text-ivory">
              ลองอีกครั้ง
            </button>
          </div>
        )}
      </figcaption>
    </figure>
  );
}
