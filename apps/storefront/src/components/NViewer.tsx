"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useRef, useState } from "react";
import type { NScene, Quality } from "./three/n-scene";

type State = "still" | "loading" | "ready" | "error";

/** Start the live scene without a tap only where it will run well and nobody has asked for less. */
function canAutoStart() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

function pickQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse || (navigator.hardwareConcurrency ?? 8) <= 4 ? "low" : "high";
}

/**
 * The still image is always painted first. The live scene (three.js, ~150 KB gzip) is fetched only
 * when the stage nears the viewport on a capable device, or when the visitor taps "ดูแบบ 3D".
 * The scene is generated in code, so there is no byte count to report: the loader says what is
 * happening instead of showing a made-up percentage. Offscreen, rendering pauses.
 */
export function NViewer({ still, alt, className = "" }: { still: StaticImageData; alt: string; className?: string }) {
  const [state, setState] = useState<State>("still");
  const [attempt, setAttempt] = useState(0);
  const stageRef = useRef<HTMLElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<NScene | null>(null);
  const autoTried = useRef(false);

  // Auto-start once, when the stage comes within reach.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !autoTried.current) {
          autoTried.current = true;
          if (canAutoStart()) setState((s) => (s === "still" ? "loading" : s));
        }
        sceneRef.current?.setActive(e.isIntersecting);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (state !== "loading") return;
    let cancelled = false;
    (async () => {
      try {
        const { mountNScene } = await import("./three/n-scene");
        if (cancelled || !mountRef.current) return;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sceneRef.current = mountNScene(mountRef.current, { reducedMotion, quality: pickQuality() });
        // Reveal after the first frames are drawn, so the still never flashes away early.
        requestAnimationFrame(() => requestAnimationFrame(() => !cancelled && setState("ready")));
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

  // Scroll progress through the viewport drives a slow turn of the sculpture.
  useEffect(() => {
    if (state !== "ready") return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = stageRef.current;
      if (!el || !sceneRef.current) return;
      const r = el.getBoundingClientRect();
      sceneRef.current.progress((innerHeight - r.top) / (innerHeight + r.height));
    };
    const onScroll = () => (raf ||= requestAnimationFrame(update));
    update();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [state]);

  useEffect(() => {
    if (state === "still" || state === "error") {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    }
  }, [state]);
  useEffect(() => () => sceneRef.current?.dispose(), []);

  const live = state === "loading" || state === "ready";

  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerType !== "mouse" || !sceneRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    sceneRef.current.pointer(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  }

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
    <figure ref={stageRef} onPointerMove={onPointerMove} className={`relative overflow-hidden bg-forest ${className}`} data-state={state}>
      <Image src={still} alt={alt} fill sizes="(min-width: 1024px) 60vw, 100vw" placeholder="blur" className="object-cover" />
      {live && (
        <div
          ref={mountRef}
          aria-label="โมเดล 3 มิติของตัวอักษร N ลากเพื่อหมุน หรือใช้ปุ่มลูกศรบนแป้นพิมพ์ ปุ่ม + และ − เพื่อซูม ปุ่ม Home เพื่อรีเซ็ต"
          aria-roledescription="โมเดล 3 มิติ"
          role="application"
          tabIndex={state === "ready" ? 0 : -1}
          onKeyDown={onKey}
          className={`absolute inset-0 transition-opacity duration-700 focus-visible:outline-offset-[-4px] ${state === "ready" ? "opacity-100" : "opacity-0"}`}
        />
      )}

      {state === "loading" && (
        <div role="status" className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="flex flex-col items-center gap-3 rounded-2xl bg-forest-900/40 px-6 py-4 text-sm text-ivory backdrop-blur-sm">
            <span aria-hidden className="loader-n font-display text-4xl font-bold">N</span>
            กำลังเตรียมโมเดล 3D…
          </span>
        </div>
      )}

      <figcaption className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-end gap-2">
        {state === "still" && (
          <button type="button" onClick={() => setState("loading")} className="min-h-11 rounded-full bg-ivory/95 px-5 text-sm font-bold text-forest shadow-sm transition hover:bg-white active:scale-95">
            ดูแบบ 3D
          </button>
        )}
        {state === "ready" && (
          <>
            <p className="mr-auto hidden rounded-full bg-forest-900/50 px-3 py-1 text-xs text-ivory/85 backdrop-blur-sm sm:block">ลากเพื่อหมุน · ลูกศรบนแป้นพิมพ์ก็ได้</p>
            <button type="button" onClick={() => sceneRef.current?.reset()} className="min-h-11 rounded-full bg-ivory/95 px-4 text-sm font-bold text-forest shadow-sm transition hover:bg-white active:scale-95">
              รีเซ็ตมุมมอง
            </button>
            <button type="button" onClick={() => setState("still")} className="min-h-11 rounded-full bg-forest-900/70 px-4 text-sm font-bold text-ivory ring-1 ring-ivory/30 backdrop-blur-sm transition hover:bg-forest-900 active:scale-95">
              ภาพนิ่ง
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
