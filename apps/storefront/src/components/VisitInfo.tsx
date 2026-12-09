import { store, telHref, mapHref, hasValue, orPending, validTaxId, PENDING } from "@/lib/store";
import { ButtonLink } from "./ButtonLink";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-leaf-100 py-4 sm:grid-cols-[10rem_1fr]">
      <dt className="font-bold text-leaf-700">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Every value comes from the single store config; a missing one prints "(รอข้อมูล)". */
const pending = <span className="text-ink/60">{PENDING}</span>;

export function VisitInfo() {
  return (
    <div>
      <dl className="border-t border-leaf-100">
        <Row label="ที่ตั้ง">
          {hasValue(store.address) ? store.address.trim() : pending}
          <span className="text-ink/60"> · {store.city}</span>
        </Row>
        <Row label="เวลาเปิด–ปิด">
          {hasValue(store.hours) ? store.hours.trim() : pending}
          <span className="text-ink/60"> · เตรียมเปิดให้บริการ {store.opening}</span>
        </Row>
        <Row label="โทรศัพท์">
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
        <Row label="ชื่อนิติบุคคล">{hasValue(store.legalName) ? store.legalName.trim() : pending}</Row>
        <Row label="เลขประจำตัวผู้เสียภาษี">{orPending(validTaxId(store.taxId))}</Row>
      </dl>
      {store.map && (
        <div className="mt-6">
          <ButtonLink href={mapHref(store.map)} external>
            เปิดแผนที่
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
