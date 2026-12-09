import type { Metadata } from "next";
import Link from "next/link";
import { db, myCollections } from "@nlight/db/public";
import { getT } from "@/lib/i18n/server";
import { requireMember } from "@/lib/member";
import { createCollectionAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.member.collections, robots: { index: false } };
}

export default async function Collections() {
  const m = await requireMember();
  const list = myCollections(db(), m.id);
  const M = (await getT()).t.member;
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8">
      <Link href="/member" className="text-forest-700 underline">{M.back}</Link>
      <h1 className="mt-3 font-display text-3xl font-bold text-forest">{M.collections}</h1>
      <form action={createCollectionAction} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input name="title" required maxLength={80} placeholder={M.newPlaceholder} aria-label={M.newLabel} className="flex-1 rounded-xl border border-ivory-300 bg-white px-4 py-3" />
        <button className="min-h-12 rounded-full bg-forest px-6 font-bold text-ivory">{M.create}</button>
      </form>
      <ul className="mt-6 space-y-2">
        {list.map((c) => (
          <li key={c.id} className="rounded-xl bg-white p-4 ring-1 ring-ivory-300">
            <Link href={`/member/collections/${c.id}`} className="font-bold text-forest underline">{c.title}</Link>
            <p className="text-sm text-ink/65">{M.count(c.skus.length)} · {c.status === "published" ? M.published : M.draft}</p>
          </li>
        ))}
        {list.length === 0 && <li className="text-ink/60">{M.noCollections}</li>}
      </ul>
    </div>
  );
}
