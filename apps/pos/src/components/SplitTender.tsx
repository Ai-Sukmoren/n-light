"use client";

import { formatBaht } from "@/lib/format";
import { deriveSplitTender, type SplitTenderDraft } from "@/lib/splitTender";

export function SplitTender({
  totalSatang, draft, onChange, disabled,
}: {
  totalSatang: number;
  draft: SplitTenderDraft;
  onChange: (draft: SplitTenderDraft) => void;
  disabled?: boolean;
}) {
  const { cashAmountSatang, changeSatang } = deriveSplitTender(totalSatang, draft);
  const field = "mt-1 w-full rounded-lg border border-forest/25 bg-white px-3 py-2";
  return <fieldset disabled={disabled} className="nl-split space-y-3 text-sm">
    <legend className="font-semibold">เงินสด + QR</legend>
    <label className="nl-split-qr block">ยอด QR (บาท)
      <input type="text" inputMode="decimal" maxLength={12} className={field} placeholder="0.00"
        value={draft.transfer} onChange={(e) => onChange({ ...draft, transfer: e.target.value, transferConfirmed: false })} />
    </label>
    <p className="nl-split-due">เงินสดที่ต้องชำระ: <strong>{cashAmountSatang === null ? "—" : formatBaht(cashAmountSatang)}</strong></p>
    <label className="nl-split-cash block">รับเงินสด (บาท)
      <input type="text" inputMode="decimal" maxLength={12} className={field} placeholder="0.00"
        value={draft.cashReceived} onChange={(e) => onChange({ ...draft, cashReceived: e.target.value })} />
    </label>
    <p className="nl-split-change">เงินทอน: <strong>{changeSatang === null ? "—" : formatBaht(changeSatang)}</strong></p>
    <label className="nl-split-confirm flex items-center gap-2">
      <input type="checkbox" checked={draft.transferConfirmed} disabled={cashAmountSatang === null}
        onChange={(e) => onChange({ ...draft, transferConfirmed: e.target.checked })} />
      ตรวจสอบว่าได้รับยอด QR นี้แล้ว
    </label>
  </fieldset>;
}