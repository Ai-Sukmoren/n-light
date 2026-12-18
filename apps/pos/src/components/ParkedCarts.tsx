"use client";

import { useEffect, useRef, useState } from "react";
import { listRegisterCarts, parkRegisterCart, resumeRegisterCart } from "@/app/park-actions";

type Line = { sku: string; qty: number };
type Ticket = Awaited<ReturnType<typeof listRegisterCarts>>[number];
type Intent = { type: "park"; id: string } | { type: "resume"; id: string; claimant: string };
const ticketTime = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });

export function ParkedCarts({ staffId, cartId, lines, disabled, onLock, onPark, onResume, onSold }: {
  staffId: number; cartId: string; lines: Line[]; disabled: boolean;
  onLock: (lock: boolean) => void; onPark: () => void;
  onResume: (lines: Line[], key: string) => void; onSold: () => void;
}) {
  const slot = "nlight-pos:park-intent:" + staffId;
  const [intent, setIntent] = useState<Intent | null>(null);
  const [working, setWorking] = useState(false);
  const running = useRef(false);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(slot) || "null") as Intent | null;
      if (saved && (saved.type === "park" || saved.type === "resume")) {
        setIntent(saved); onLock(true);
      }
    } catch { /* Recovery runs only when tab storage is available. */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot]);

  async function list() {
    try { setTickets(await listRegisterCarts()); }
    catch { setNotice("เปิดรายการบิลพักไม่ได้ ลองอีกครั้งค่ะ"); }
  }

  function finish() {
    try { sessionStorage.removeItem(slot); } catch {}
    setIntent(null);
    onLock(false);
  }

  async function run(next: Intent) {
    if (running.current || disabled) return;
    running.current = true;
    setIntent(next);
    onLock(true);
    setWorking(true);
    setNotice("");
    try { sessionStorage.setItem(slot, JSON.stringify(next)); } catch {}
    try {
      if (next.type === "park") {
        const result = await parkRegisterCart(next.id, lines);
        if (result === "parked") {
          onPark();
          setNotice("พักบิลแล้ว เปิดได้ในเครื่องที่ใช้บัญชีแคชเชียร์เดียวกัน");
        } else if (result === "already_sold") {
          onSold();
        } else {
          setNotice(result === "full" ? "มีบิลพักครบ 25 บิลแล้ว" : "พักบิลไม่ได้ โปรดตรวจสินค้าและจำนวน");
        }
      } else {
        const result = await resumeRegisterCart(next.id, next.claimant);
        if (result.ok) {
          onResume(result.lines, next.claimant);
          setNotice("เปิดบิลแล้ว ตรวจยอดปัจจุบันก่อนรับชำระ");
        } else {
          setNotice(result.reason === "catalog" ? "สินค้าในบิลไม่พร้อมขายแล้ว บิลยังไม่ถูกเปิด" : "บิลไม่อยู่ในรายการแล้ว หรือเปิดไปจากอีกเครื่อง");
        }
      }
      finish();
      await list();
    } catch {
      setNotice("ยังไม่ทราบผล กดตรวจซ้ำก่อนทำรายการต่อ");
    } finally {
      running.current = false;
      setWorking(false);
    }
  }

  return (
    <section className="mb-4 rounded-xl border border-black/20 bg-white p-3" aria-label="บิลพัก">
      {intent ? (
        <button type="button" disabled={working || disabled} onClick={() => run(intent)} className="min-h-11 rounded-lg border px-3">
          ตรวจบิลพักซ้ำ
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled || lines.length === 0} onClick={() => run({ type: "park", id: cartId })}
            className="min-h-11 rounded-lg border px-3 disabled:opacity-40" data-testid="park-bill">พักบิล</button>
          <button type="button" disabled={disabled} onClick={list}
            className="min-h-11 rounded-lg border px-3 disabled:opacity-40" data-testid="list-parked">บิลพักของฉัน</button>
        </div>
      )}
      {notice && <p className="mt-2 text-sm" role="status">{notice}</p>}
      {tickets && !intent && (
        <div className="mt-2 text-sm" data-testid="parked-list">
          {tickets.length === 0 ? <p>ไม่มีบิลพักที่เปิดได้</p> : (
            <>
              {lines.length > 0 && <p>พักบิลปัจจุบันหรือเอาสินค้าออกก่อนเปิดบิลอื่น</p>}
              <ul className="mt-1 divide-y divide-black/10">
                {tickets.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{ticketTime.format(t.createdMs)} · {t.lineCount} รายการ</span>
                    <button type="button" disabled={disabled || lines.length > 0}
                      onClick={() => run({ type: "resume", id: t.id, claimant: crypto.randomUUID() })}
                      className="min-h-11 rounded-lg border px-3 disabled:opacity-40" data-testid="resume-bill">เปิดบิล</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
