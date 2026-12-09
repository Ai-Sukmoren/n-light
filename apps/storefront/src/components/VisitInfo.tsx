import { store, telHref, mapHref } from "@/lib/store";
import { ButtonLink } from "./ButtonLink";

const PENDING = "รอยืนยันข้อมูลจากร้าน";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-leaf-100 py-4 sm:grid-cols-[10rem_1fr]">
      <dt className="font-bold text-leaf-700">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const pending = <span className="text-ink/60">{PENDING}</span>;

export function VisitInfo() {
  return (
    <div>
      <dl className="border-t border-leaf-100">
        <Row label="ที่ตั้ง">
          {store.address ?? (
            <>
              {store.city} <span className="text-ink/60">(ที่อยู่เต็ม{PENDING})</span>
            </>
          )}
        </Row>
        <Row label="เวลาเปิด–ปิด">
          {store.hours ?? (
            <>
              เตรียมเปิดให้บริการ {store.opening} <span className="text-ink/60">(เวลาทำการ{PENDING})</span>
            </>
          )}
        </Row>
        <Row label="โทรศัพท์">
          {store.phone ? (
            <a className="font-medium text-leaf-700 underline underline-offset-4" href={telHref(store.phone)}>
              {store.phone}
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
