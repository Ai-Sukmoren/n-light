"use client";

import { useRef } from "react";

/**
 * Sets --px / --py (−1…1) from the mouse position, for layers that drift a few pixels against the
 * pointer. Touch and reduced-motion visitors get a still composition.
 */
export function Parallax({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  function onMove(e: React.PointerEvent) {
    if (e.pointerType !== "mouse" || raf.current) return;
    const { clientX, clientY } = e;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const node = el.current;
      if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const r = node.getBoundingClientRect();
      node.style.setProperty("--px", (((clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      node.style.setProperty("--py", (((clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    });
  }
  return (
    <div ref={el} onPointerMove={onMove} className={className} style={{ "--px": 0, "--py": 0 } as React.CSSProperties}>
      {children}
    </div>
  );
}
