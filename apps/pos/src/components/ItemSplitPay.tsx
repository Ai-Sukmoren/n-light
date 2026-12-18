"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { formatBaht } from "@nlight/catalog/money";
import { payItemSplitAction } from "@/app/item-split-actions";

export function ItemSplitPay({ planId, ordinal, total }: {planId:string;ordinal:number;total:number}) {
  const [method,setMethod]=useState<"cash"|"transfer">("cash");
  const [cash,setCash]=useState(""),[confirmed,setConfirmed]=useState(false),[working,setWorking]=useState(false);
  const [error,setError]=useState(""),[receipt,setReceipt]=useState<string|null>(null);
  const running=useRef(false);
  const match=/^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(cash.trim());
  const cashSatang=match ? Number(match[1])*100+Number((match[2]??"").padEnd(2,"0")) : null;
  async function pay() {
    if (running.current || !confirmed) return;
    running.current=true;setWorking(true);setError("");
    try {
      const r=await payItemSplitAction({planId,ordinal,method,cashSatang,confirmed});
      if(r.ok) setReceipt(r.receipt);else setError(r.error);
    } catch {setError("ยังไม่ทราบผล ตรวจหน้าแยกบิลก่อนรับเงินซ้ำ");}
    finally {running.current=false;setWorking(false);setConfirmed(false);}
  }
  if(receipt) return <p role="status">ชำระแล้ว · <Link className="underline" href={"/receipt/"+encodeURIComponent(receipt)}>ดูใบเสร็จ {receipt}</Link></p>;
  return <fieldset disabled={working} className="space-y-2" data-testid={"split-child-pay-"+ordinal}>
    <legend className="font-semibold">ชำระบิลย่อย {ordinal}</legend>
    <label>ช่องทาง <select className="min-h-11 rounded-lg border px-3" value={method} onChange={(event)=>{setMethod(event.target.value==="transfer"?"transfer":"cash");setConfirmed(false);}}>
      <option value="cash">เงินสด</option><option value="transfer">เงินโอน</option>
    </select></label>
    {method==="cash" && <label className="block">เงินสดที่รับ (บาท) <input className="min-h-11 w-32 rounded-lg border px-2" value={cash} inputMode="decimal" onChange={(event)=>{setCash(event.target.value);setConfirmed(false);}} />
      {cashSatang!==null && cashSatang>=total && <span className="block">เงินทอน {formatBaht(cashSatang-total)}</span>}
    </label>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={(event)=>setConfirmed(event.target.checked)} />ยืนยันว่าได้รับเงินสำหรับบิลนี้แล้ว</label>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={pay} disabled={!confirmed || (method==="cash" && (cashSatang===null || cashSatang<total))}
      className="min-h-11 rounded-lg bg-neutral-950 px-3 text-white disabled:opacity-40">บันทึกชำระ {formatBaht(total)}</button>
  </fieldset>;
}
