import { getT } from "@/lib/i18n/server";
import { localOpening } from "@/lib/i18n/shared";
import { store, telHref, mapHref, hasValue, validTaxId } from "@/lib/store";
import { ButtonLink } from "./ButtonLink";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-leaf-100 py-4 sm:grid-cols-[10rem_1fr]">
      <dt className="font-bold text-leaf-700">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Every value comes from the single store config; a missing one prints the "to be confirmed" placeholder. */
export async function VisitInfo() {
  const { lang, t } = await getT();
  const v = t.visit;
  const pending = <span className="text-ink/60">{t.pending}</span>;
  const taxId = validTaxId(store.taxId);
  return (
    <div>
      <dl className="border-t border-leaf-100">
        <Row label={v.location}>
          {hasValue(store.address) ? store.address.trim() : pending}
          <span className="text-ink/60"> · {lang === "th" ? store.city : t.city}</span>
        </Row>
        <Row label={v.hours}>
          {hasValue(store.hours) ? store.hours.trim() : pending}
          <span className="text-ink/60"> · {v.opening(localOpening(store.opening, lang))}</span>
        </Row>
        <Row label={v.phone}>
          {hasValue(store.phone) ? (
            <a className="font-medium text-leaf-700 underline underline-offset-4" href={telHref(store.phone)}>
              {store.phone.trim()}
            </a>
          ) : (
            pending
          )}
        </Row>
        <Row label="LINE">
          {store.line ? (
            <a className="font-medium text-leaf-700 underline underline-offset-4" href={store.line.url} target="_blank" rel="noopener noreferrer">
              {store.line.id}
            </a>
          ) : (
            pending
          )}
        </Row>
        <Row label={v.legalName}>{hasValue(store.legalName) ? store.legalName.trim() : pending}</Row>
        <Row label={v.taxId}>{taxId ?? t.pending}</Row>
      </dl>
      {store.map && (
        <div className="mt-6">
          <ButtonLink href={mapHref(store.map)} external>
            {v.map}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
