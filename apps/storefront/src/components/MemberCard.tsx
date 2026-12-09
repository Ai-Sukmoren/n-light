"use client";

import { useRef } from "react";

/**
 * The N-light membership card in CSS 3D: it tilts toward the pointer with a soft gloss that follows
 * it, and floats gently at rest. No WebGL, so it costs almost nothing. Reduced motion: it stays still.
 */
export function MemberCard({ name, code, tier, className = "" }: { name?: string; code?: string; tier?: string; className?: string }) {
  const card = useRef<HTMLDivElement>(null);
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || reduce()) return;
    const el = card.current!;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${(x - 0.5) * 18}deg`);
    el.style.setProperty("--rx", `${(0.5 - y) * 14}deg`);
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
  }
  function onLeave() {
    const el = card.current!;
    for (const k of ["--rx", "--ry"]) el.style.setProperty(k, "0deg");
    el.style.setProperty("--mx", "30%");
    el.style.setProperty("--my", "20%");
  }

  return (
    <div className={`[perspective:1200px] ${className}`} onPointerMove={onMove} onPointerLeave={onLeave}>
      <div className="animate-[float_7s_ease-in-out_infinite]">
        <div
          ref={card}
          style={{ "--rx": "0deg", "--ry": "0deg", "--mx": "30%", "--my": "20%" } as React.CSSProperties}
          className="relative aspect-[1.586] w-full overflow-hidden rounded-[1.1rem] bg-forest text-ivory shadow-[0_40px_80px_-30px_rgba(16,41,30,0.7),0_12px_24px_-12px_rgba(16,41,30,0.5)] transition-transform duration-300 ease-out [transform-style:preserve-3d] [transform:rotateX(var(--rx))_rotateY(var(--ry))]"
        >
          {/* Fine engraved lines and a champagne gloss that follows the pointer. */}
          <span aria-hidden className="absolute inset-0 opacity-[0.12] [background:repeating-linear-gradient(115deg,transparent_0_9px,#c5ae80_9px_10px)]" />
          <span aria-hidden className="absolute inset-0 [background:radial-gradient(circle_at_var(--mx)_var(--my),rgba(247,244,236,0.28),transparent_45%)]" />
          <span aria-hidden className="absolute -right-[12%] -top-[30%] aspect-square w-[62%] rounded-full border border-champagne/30" />
          <span aria-hidden className="absolute -right-[4%] -top-[18%] aspect-square w-[44%] rounded-full border border-champagne/20" />

          <div className="relative flex h-full flex-col justify-between p-[7%]">
            <div className="flex items-start justify-between">
              <p className="font-display text-[clamp(1.2rem,5cqw,2rem)] font-bold leading-none">
                N<span className="text-champagne">·</span>light
              </p>
              <p className="eyebrow !text-[0.6rem] text-champagne">{tier ?? "Member"}</p>
            </div>
            <span aria-hidden className="h-[14%] w-[13%] rounded-md bg-gradient-to-br from-champagne via-champagne-100 to-champagne/70 opacity-90" />
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-ivory/85">{name ?? "สมาชิก N-light"}</p>
                <p className="font-mono text-base tracking-[0.25em] text-ivory">{code ?? "M · · · ·"}</p>
              </div>
              <p className="shrink-0 text-[0.65rem] text-ivory/60">กรุงเทพฯ</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
