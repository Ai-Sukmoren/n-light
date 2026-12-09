import type { Metadata } from "next";
import Link from "next/link";
import { VisitInfo } from "@/components/VisitInfo";
import { getPublicCatalog } from "@/lib/catalog";
import { CopyButton } from "@/components/CopyButton";
import { getT } from "@/lib/i18n/server";
import { localSize } from "@/lib/i18n/shared";
import { hasValue, inquiryMessage, parseRef, store } from "@/lib/store";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).t.contact.title };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ContactPage({ searchParams }: Props) {
  // "สอบถามสินค้านี้" arrives here with ?product=<SKU>; the name shown is the catalog's, not the URL's.
  const { lang, t } = await getT();
  const C = t.contact;
  const sp = await searchParams;
  const sku = sp.product;
  const ref = parseRef(sp.ref);
  const product = typeof sku === "string" ? (await getPublicCatalog()).find((p) => p.sku === sku) : undefined;
  const hasChannel = Boolean(hasValue(store.phone) || store.line);
  const message = product ? inquiryMessage(product, ref, lang) : "";

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-3xl font-bold text-forest sm:text-4xl">{C.title}</h1>

      {product && (
        <section aria-labelledby="ask" className="mt-6 rounded-sm bg-white p-5 ring-1 ring-ivory-300">
          <h2 id="ask" className="text-sm font-bold text-forest-700">{C.ask}</h2>
          <p className="mt-1 text-lg font-bold">
            {product.name} <span className="font-normal text-ink/65">({localSize(product.size, lang)} · {C.code} {product.sku})</span>
          </p>
          <p className="mt-3 text-sm text-ink/65">{C.messageLabel}</p>
          <p className="mt-1 whitespace-pre-line break-all rounded-xl bg-ivory p-3" data-testid="inquiry-message">{message}</p>
          <div className="mt-3">
            <CopyButton text={message} />
          </div>
          <p className="mt-3 text-sm text-ink/70">
            {hasChannel ? C.withChannel : C.noChannel}
          </p>
          <Link href={`/products/${encodeURIComponent(product.sku)}${ref ? `?ref=${ref}` : ""}`} className="mt-3 inline-block text-sm font-medium text-forest-700 underline underline-offset-4">
            {C.backToProduct}
          </Link>
        </section>
      )}

      <p className="mb-8 mt-6 text-ink/80">
        {C.intro(t.pending)}
      </p>
      <VisitInfo />
    </div>
  );
}
