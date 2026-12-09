"use client";

import { startTransition, useActionState, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { PointsBadge } from "@/components/PointsBadge";
import { useT } from "@/components/Prefs";
import { saveCollectionAction } from "../../actions";

type Props = {
  collection: { id: number; title: string; intro: string; status: "draft" | "published"; skus: string[] };
  products: { sku: string; name: string; size: string; price: string; bv: number; pvDeci: number }[];
  shareUrl: string;
  pointsNote: string;
};

export function CollectionEditor({ collection: c, products, shareUrl, pointsNote }: Props) {
  const t = useT().editor;
  const copy = useT().copy;
  const [message, action, pending] = useActionState(saveCollectionAction, null);
  const [published, setPublished] = useState(c.status === "published");
  const input = "mt-1 w-full rounded-xl border border-ivory-300 bg-white px-4 py-3";
  return (
    // Submitted without React's automatic form reset, so the member's choices stay on screen after saving.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-6 space-y-5"
    >
      <input type="hidden" name="id" value={c.id} />
      <label className="block">{t.title}<input name="title" defaultValue={c.title} required maxLength={80} className={input} /></label>
      <label className="block">
        {t.intro}
        <textarea name="intro" defaultValue={c.intro} maxLength={300} rows={3} className={input} placeholder={t.introHint} />
      </label>
      <fieldset>
        <legend className="font-medium">{t.pick}</legend>
        <p className="mt-1 text-xs text-ink/65">{t.pointsNote(pointsNote)}</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {products.map((p) => (
            <li key={p.sku}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2 ring-1 ring-ivory-300 has-[:checked]:ring-2 has-[:checked]:ring-forest">
                <input type="checkbox" name="sku" value={p.sku} defaultChecked={c.skus.includes(p.sku)} className="size-5 accent-forest" />
                <span className="flex-1">
                  {p.name} <span className="text-sm text-ink/60">({p.size})</span>
                  <span className="mt-0.5 block"><PointsBadge bv={p.bv} pvDeci={p.pvDeci} note={pointsNote} /></span>
                </span>
                <span className="text-sm font-bold text-forest">{p.price}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-2 font-medium">{t.status}</legend>
        <label className="flex items-center gap-2"><input type="radio" name="status" value="draft" defaultChecked={!published} onChange={() => setPublished(false)} /> {t.draft}</label>
        <label className="flex items-center gap-2"><input type="radio" name="status" value="published" defaultChecked={published} onChange={() => setPublished(true)} /> {t.published}</label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="min-h-12 rounded-full bg-forest px-7 font-bold text-ivory disabled:opacity-60">{pending ? t.saving : t.save}</button>
        {message && <p role="status" className="text-forest-700">{message}</p>}
      </div>
      {c.status === "published" && (
        <div className="rounded-sm bg-sage p-4">
          <p className="font-medium text-forest">{t.share}</p>
          <p className="mt-1 break-all text-sm" data-testid="share-url">{shareUrl}</p>
          <div className="mt-2"><CopyButton text={shareUrl} label={copy.link} /></div>
          <p className="mt-2 text-xs text-ink/65">{t.shareNote}</p>
        </div>
      )}
    </form>
  );
}
