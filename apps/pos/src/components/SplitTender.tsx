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
  return <fieldset disabled={disabled} className="space-y-3 text-sm">
    <legend className="font-semibold">เงินสด + โอน</legend>
    <label className="block">ยอดโอน (บาท)
      <input type="text" inputMode="decimal" maxLength={12} className={field} placeholder="0.00"
        value={draft.transfer} onChange={(e) => onChange({ ...draft, transfer: e.target.value, transferConfirmed: false })} />
    </label>
    <p>เงินสดที่ต้องชำระ: <strong>{cashAmountSatang === null ? "—" : formatBaht(cashAmountSatang)}</strong></p>
    <label className="block">รับเงินสด (บาท)
      <input type="text" inputMode="decimal" maxLength={12} className={field} placeholder="0.00"
        value={draft.cashReceived} onChange={(e) => onChange({ ...draft, cashReceived: e.target.value })} />
    </label>
    <p>เงินทอน: <strong>{changeSatang === null ? "—" : formatBaht(changeSatang)}</strong></p>
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={draft.transferConfirmed} disabled={cashAmountSatang === null}
        onChange={(e) => onChange({ ...draft, transferConfirmed: e.target.checked })} />
      ตรวจสอบว่าได้รับยอดโอนนี้แล้ว
    </label>
    <p>บิลแบบนี้ยังคืนเงินผ่าน POS ไม่ได้</p>
  </fieldset>;
}