"use client";

import { useState } from "react";
import { formatBaht } from "@/lib/format";

const denominations = [
  ["ธนบัตร 1,000 บาท", 100000], ["ธนบัตร 500 บาท", 50000], ["ธนบัตร 100 บาท", 10000],
  ["ธนบัตร 50 บาท", 5000], ["ธนบัตร 20 บาท", 2000], ["เหรียญ 10 บาท", 1000],
  ["เหรียญ 5 บาท", 500], ["เหรียญ 2 บาท", 200], ["เหรียญ 1 บาท", 100],
  ["เหรียญ 50 สตางค์", 50], ["เหรียญ 25 สตางค์", 25],
] as const;

const input = "mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3";
export function ShiftCashCount() {
  const [byDenomination, setByDenomination] = useState(false);
  const [numbers, setNumbers] = useState<Record<number,string>>({});
  let counted = 0;
  let valid = true;
  for (const [, denom] of denominations) {
    const number = numbers[denom] ?? "";
    if (number !== "" && !/^[0-9]{1,4}$/.test(number)) valid = false;
    else counted += Number(number) * denom;
  }
  const formatted = (counted / 100).toFixed(2);
  return (
    <div className="space-y-2">
      <button type="button" aria-pressed={byDenomination} onClick={() => setByDenomination(!byDenomination)}
        className="min-h-11 rounded-lg border border-neutral-300 px-3 text-sm font-medium">
        {byDenomination ? "กรอกยอดรวมเอง" : "นับแยกธนบัตรและเหรียญ"}
      </button>
      {byDenomination ? (
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="text-sm font-medium">กรอกจำนวนธนบัตรและเหรียญ</legend>
          {denominations.map(([label, value]) => (
            <label key={value} className="min-w-0 text-xs">{label}
              <input className={input} inputMode="numeric" pattern="[0-9]{0,4}" maxLength={4}
                value={numbers[value] ?? ""} placeholder="0"
                onChange={e => setNumbers(old => ({ ...old, [value]: e.target.value }))} />
            </label>
          ))}
          <p className="col-span-2 text-sm" role="status">
            {valid ? "นับได้ " + formatBaht(counted) : "กรอกจำนวนเป็นเลขเต็มเท่านั้น"}
          </p>
          <input type="hidden" name="amount" value={valid ? formatted : ""}/>
        </fieldset>
      ) : (
        <label className="block text-sm">เงินสดที่นับได้จริง (บาท)
          <input className={input} name="amount" inputMode="decimal" required maxLength={12} placeholder="0.00" />
        </label>
      )}
    </div>
  );
}
