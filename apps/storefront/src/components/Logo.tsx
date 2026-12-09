import Image from "next/image";
import forest from "@/assets/logo-forest.png";
import ivory from "@/assets/logo-ivory.png";

/** The N-Light script wordmark. `tone="ivory"` for dark backgrounds. Size it with a height class. */
export function Logo({ tone = "forest", className = "h-9", priority, decorative }: { tone?: "forest" | "ivory"; className?: string; priority?: boolean; decorative?: boolean }) {
  return (
    <Image
      src={tone === "ivory" ? ivory : forest}
      alt={decorative ? "" : "N-Light"}
      priority={priority}
      sizes="(min-width: 1024px) 400px, 240px"
      className={`w-auto select-none ${className}`}
      draggable={false}
    />
  );
}
