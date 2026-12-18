"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createItemSplitAction } from "@/app/item-split-actions";

type Line = {sku:string;qty:number};
export function ItemSplitSetup({ lines, cartId, disabled, onLock, onSaved, nameOf }: {
  lines:Line[];cartId:string;disabled:boolean;onLock:(lock:boolean)=>void;onSaved:()=>void;nameOf:(sku:string)=>string;
}) {
  const router=useRouter();
  const [open,setOpen]=useState(false),[groups,setGroups]=useState(2),[allocation,setAllocation]=useState<number[]>([]);
  const [working,setWorking]=useState(false),[error,setError]=useState("");
  const [uncertain,setUncertain]=useState(false);
  function start() {
    setAllocation(lines.map((_,i)=>i === 0 ? 0 : 1));
    setGroups(2);setError("");setOpen(true);onLock(true);
  }
  function close() {setOpen(false);onLock(false);}
  async function save() {
    if (working || new Set(allocation).size !== groups) return;
    setWorking(true);setError("");
    try {
      const r=await createItemSplitAction(cartId,lines,allocation);
      if (!r.ok) {setError(r.error);return;}
      onSaved();close();router.push("/split-bills?plan=" + encodeURIComponent(r.id));
    } catch {
      setUncertain(true);
      setError("ยังไม่ทราบว่าบันทึกแล้วหรือไม่ ตรวจหน้าแยกบิลหรือกดบันทึกซ้ำ ห้ามชำระจากบิลเดิม");
    } finally {setWorking(false);}
  }
  return <section className="mb-4 rounded-xl border border-neutral-300 bg-white p-3" aria-label="แยกบิลตามรายการ">
    <div className="flex flex-wrap items-center gap-3">
      {!open && <button type="button" disabled={disabled || lines.length < 2} onClick={start}
        className="min-h-11 rounded-lg border px-3 font-semibold disabled:opacity-40" data-testid="split-items-open">แยกบิลตามสินค้า</button>}
      <Link className="inline-flex min-h-11 items-center underline" href="/split-bills">บิลย่อยของฉัน</Link>
    </div>
    {open && <div className="space-y-3">
      <p className="text-sm">แยกทั้งบรรทัดเท่านั้น แต่ละบิลย่อยจ่ายแยก รายการสมาชิกและค่าคอมมิชชั่นไม่รองรับ</p>
      <label className="block text-sm">จำนวนบิลย่อย
        <select value={groups} disabled={working || uncertain} onChange={(event)=>{
          const count=Number(event.target.value);
          setGroups(count);setAllocation(lines.map((_,i)=>i%count));
        }} className="ml-2 min-h-11 rounded-lg border px-3">
          {Array.from({length:Math.min(lines.length,10)-1},(_,i)=><option key={i} value={i+2}>{i+2}</option>)}
        </select>
      </label>
      {lines.map((line,i)=><label key={line.sku} className="flex flex-wrap items-center justify-between gap-2">
        <span>{nameOf(line.sku)} × {line.qty}</span>
        <select value={allocation[i]} disabled={working || uncertain} onChange={(event)=>{
          setAllocation((a)=>a.map((v,n)=>n===i?Number(event.target.value):v));
        }} className="min-h-11 rounded-lg border px-3">
          {Array.from({length:groups},(_,g)=><option key={g} value={g}>บิล {g+1}</option>)}
        </select>
      </label>)}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={working || new Set(allocation).size !== groups} onClick={save}
          className="min-h-11 rounded-lg bg-neutral-950 px-3 text-white disabled:opacity-40" data-testid="split-items-create">บันทึกแผนแยกบิล</button>
        {!uncertain && <button type="button" disabled={working} className="min-h-11 px-3 underline" onClick={close}>ยกเลิก</button>}
      </div>
    </div>}
  </section>;
}
