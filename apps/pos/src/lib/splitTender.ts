import type { SaleTender } from "@nlight/db";

export type SplitTenderDraft = { transfer: string; cashReceived: string; transferConfirmed: boolean };
export const EMPTY_SPLIT_TENDER: SplitTenderDraft = { transfer: "", cashReceived: "", transferConfirmed: false };

function parseSatang(raw: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null;
}

type SplitTenderState = {
  cashAmountSatang: number | null;
  changeSatang: number | null;
  payment: Extract<SaleTender, { method: "split" }> | null;
};

export function deriveSplitTender(totalSatang: number, draft: SplitTenderDraft): SplitTenderState {
  const transferAmountSatang = parseSatang(draft.transfer);
  if (!Number.isSafeInteger(totalSatang) || transferAmountSatang === null || transferAmountSatang <= 0 || transferAmountSatang >= totalSatang) {
    return { cashAmountSatang: null, changeSatang: null, payment: null };
  }
  const cashAmountSatang = totalSatang - transferAmountSatang;
  const cashReceivedSatang = parseSatang(draft.cashReceived);
  if (cashReceivedSatang === null || cashReceivedSatang < cashAmountSatang) {
    return { cashAmountSatang, changeSatang: null, payment: null };
  }
  return { cashAmountSatang, changeSatang: cashReceivedSatang - cashAmountSatang,
    payment: draft.transferConfirmed
      ? { method: "split", cashAmountSatang, transferAmountSatang, cashReceivedSatang, transferConfirmed: true }
      : null };
}