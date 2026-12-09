import logo from "@/assets/logo.png";

const mask = `url(${logo.src})`;

/**
 * The owner's N-Light script wordmark, drawn as a mask filled with a theme colour, so it follows
 * light/dark mode on its own. `tone="ivory"` for dark backgrounds. Size it with a height (or width) class.
 */
export function Logo({ tone = "forest", className = "h-9", decorative }: { tone?: "forest" | "ivory"; className?: string; decorative?: boolean }) {
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "N-Light"}
      aria-hidden={decorative || undefined}
      className={`block select-none ${tone === "ivory" ? "bg-ivory" : "bg-forest"} ${className}`}
      style={{ aspectRatio: `${logo.width} / ${logo.height}`, maskImage: mask, WebkitMaskImage: mask, maskSize: "100% 100%", WebkitMaskSize: "100% 100%" }}
    />
  );
}
