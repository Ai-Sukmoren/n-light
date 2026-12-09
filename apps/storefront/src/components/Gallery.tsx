"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

export type GalleryImage = { src: string; alt: string };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Swipeable product gallery (native scroll-snap, so touch, trackpad and keyboard all work).
 * Tapping a photo opens a full-screen view; tapping there toggles 2.5× zoom at the tapped point,
 * and the zoomed photo pans by dragging or scrolling.
 */
export function Gallery({ images, note, fallback }: { images: GalleryImage[]; note?: string; fallback?: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const zoomBox = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  function openZoom() {
    setZoomed(false);
    dialog.current?.showModal();
  }

  function toggleZoom(e: React.MouseEvent<HTMLDivElement>) {
    const box = zoomBox.current!;
    const rect = box.getBoundingClientRect();
    const fx = (e.clientX - rect.left + box.scrollLeft) / box.scrollWidth;
    const fy = (e.clientY - rect.top + box.scrollTop) / box.scrollHeight;
    const next = !zoomed;
    setZoomed(next);
    // After the size change, scroll so the tapped point stays under the finger.
    requestAnimationFrame(() => {
      box.scrollLeft = next ? fx * box.scrollWidth - (e.clientX - rect.left) : 0;
      box.scrollTop = next ? fy * box.scrollHeight - (e.clientY - rect.top) : 0;
    });
  }

  function step(delta: number) {
    const i = Math.min(images.length - 1, Math.max(0, index + delta));
    setZoomed(false);
    goTo(i);
    setIndex(i);
  }

  if (images.length === 0) {
    return (
      <div>
        <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-sm bg-ivory-200 text-ink/55">
          {fallback ?? "ยังไม่มีรูปสินค้า"}
        </div>
        {fallback && <p className="mt-2 text-xs text-ink/55">ยังไม่มีรูปถ่ายสินค้า รูปจริงจะอัปเดตเร็ว ๆ นี้</p>}
      </div>
    );
  }

  const current = images[index] ?? images[0];

  return (
    <div>
      <div className="relative">
        <div
          ref={track}
          className="no-scrollbar flex aspect-square w-full snap-x snap-mandatory overflow-x-auto rounded-sm bg-ivory-200"
          aria-roledescription="แกลเลอรีรูปภาพ"
          aria-label={`รูปสินค้า ${images.length} รูป ปัดซ้าย–ขวาเพื่อดูรูปถัดไป`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") step(1);
            if (e.key === "ArrowLeft") step(-1);
          }}
        >
          {images.map((img, i) => (
            <button
              key={img.src}
              type="button"
              onClick={openZoom}
              className="relative h-full w-full shrink-0 snap-center cursor-zoom-in"
              aria-label={`ขยายรูปที่ ${i + 1}: ${img.alt}`}
            >
              <Image
                src={img.src}
                alt={img.alt}
                fill
                sizes="(min-width: 1024px) 560px, 100vw"
                priority={i === 0}
                loading={i === 0 ? undefined : "lazy"}
                className="object-cover"
              />
            </button>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => step(-1)} disabled={index === 0} aria-label="รูปก่อนหน้า"
              className="absolute left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/90 text-xl text-forest shadow disabled:opacity-0 sm:flex">‹</button>
            <button type="button" onClick={() => step(1)} disabled={index === images.length - 1} aria-label="รูปถัดไป"
              className="absolute right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/90 text-xl text-forest shadow disabled:opacity-0 sm:flex">›</button>
            <p className="absolute bottom-3 right-3 rounded-full bg-ink/60 px-2.5 text-xs text-white" aria-live="polite">
              {index + 1}/{images.length}
            </p>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div className="mt-3 flex gap-2" role="tablist" aria-label="เลือกรูป">
          {images.map((img, i) => (
            <button
              key={img.src}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`รูปที่ ${i + 1}`}
              onClick={() => goTo(i)}
              className={`relative h-16 w-16 overflow-hidden rounded-xl ring-2 ${i === index ? "ring-forest" : "ring-transparent opacity-70"}`}
            >
              <Image src={img.src} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
      {note && <p className="mt-2 text-xs text-ink/55">{note}</p>}

      <dialog
        ref={dialog}
        aria-label="ดูรูปขยาย"
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink/95 p-0 backdrop:bg-ink/80"
        onClose={() => setZoomed(false)}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-4 py-3 text-ivory">
            <p className="text-sm">
              {index + 1}/{images.length} · แตะรูปเพื่อ{zoomed ? "ย่อ" : "ขยาย"}
            </p>
            <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 rounded-full bg-ivory/15 px-5 font-bold">
              ปิด
            </button>
          </div>
          <div
            ref={zoomBox}
            onClick={toggleZoom}
            className={`relative flex-1 overflow-auto ${zoomed ? "cursor-zoom-out" : "cursor-zoom-in"}`}
            data-zoomed={zoomed}
          >
            <div className="relative" style={{ width: zoomed ? "250%" : "100%", height: zoomed ? "250%" : "100%" }}>
              <Image src={current.src} alt={current.alt} fill sizes={zoomed ? "250vw" : "100vw"} quality={85} className="object-contain" />
            </div>
          </div>
          {images.length > 1 && (
            <div className="flex justify-center gap-3 py-3">
              <button type="button" onClick={() => step(-1)} disabled={index === 0} className="min-h-11 rounded-full bg-ivory/15 px-5 text-ivory disabled:opacity-40">‹ ก่อนหน้า</button>
              <button type="button" onClick={() => step(1)} disabled={index === images.length - 1} className="min-h-11 rounded-full bg-ivory/15 px-5 text-ivory disabled:opacity-40">ถัดไป ›</button>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
