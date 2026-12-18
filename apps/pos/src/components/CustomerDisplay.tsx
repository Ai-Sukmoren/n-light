"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { formatBaht } from "@nlight/catalog/money";

type DisplayLine = { name: string; quantity: number; amountSatang: number };
export type DisplayBill = {
  lines: DisplayLine[];
  subtotalSatang: number;
  totalSatang: number | null;
};

const stylesheet = `
  :root { color-scheme: light; font-family: system-ui, Tahoma, sans-serif; color: #171717; background: #f7f2e8; }
  body { margin: 0; }
  .board { max-width: 1050px; margin: auto; padding: clamp(16px, 5vw, 56px); }
  .brand { color: #1d3a2b; font-size: clamp(1.15rem, 3vw, 1.85rem); font-weight: 750; letter-spacing: .12em; }
  h1 { margin: 16px 0; font-size: clamp(1.65rem, 4vw, 3rem); }
  .panel { border: 1px solid #ccc; background: white; border-radius: 18px; padding: clamp(16px, 3vw, 30px); }
  ul { list-style: none; margin: 0; padding: 0; }
  li, .sum { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  li { padding: 12px 0; border-bottom: 1px solid #e5e5e5; }
  .label { overflow-wrap: anywhere; min-width: 0; }
  .amount { flex-shrink: 0; font-variant-numeric: tabular-nums; }
  .items { font-size: clamp(1rem, 3vw, 1.5rem); }
  .sum { margin: 16px 0 0; color: #1d3a2b; font-size: clamp(1.25rem, 4vw, 2.25rem); font-weight: 750; }
  .note { margin-bottom: 0; color: #444; }
`;

export function CustomerDisplay({ bill }: { bill: DisplayBill }) {
  const popup = useRef<Window | null>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [problem, setProblem] = useState<"blocked" | "offline" | null>(null);

  useEffect(() => {
    function close() {
      if (popup.current && !popup.current.closed) popup.current.close();
      popup.current = null;
    }
    // Full-page navigation, cashier logout, and browser close leave no bill behind.
    window.addEventListener("pagehide", close);
    function disconnect() {
      close();
      setContainer(null);
      setProblem("offline");
    }
    window.addEventListener("offline", disconnect);
    const timer = window.setInterval(() => {
      if (popup.current?.closed) {
        setContainer(null);
        popup.current = null;
      }
    }, 800);
    return () => {
      close();
      window.removeEventListener("pagehide", close);
      window.removeEventListener("offline", disconnect);
      window.clearInterval(timer);
    };
  }, []);

  function open() {
    if (!navigator.onLine) return setProblem("offline");
    if (popup.current && !popup.current.closed) {
      popup.current.focus();
      return;
    }
    // An empty, same-origin window painted by this register; no route, fetch, or broadcast.
    const win = window.open("about:blank", "_blank", "popup,width=960,height=720");
    if (!win) return setProblem("blocked");
    popup.current = win;
    try {
      win.opener = null;
      win.document.title = "N·LIGHT | Customer display";
      win.document.documentElement.lang = "th";
      const viewport = win.document.createElement("meta");
      viewport.name = "viewport";
      viewport.content = "width=device-width, initial-scale=1";
      win.document.head.append(viewport);
      const style = win.document.createElement("style");
      style.textContent = stylesheet;
      win.document.head.append(style);
      const mount = win.document.createElement("div");
      win.document.body.append(mount);
      setProblem(null);
      setContainer(mount);
    } catch {
      win.close();
      popup.current = null;
      setProblem("blocked");
    }
  }

  return (
    <>
      <button type="button" onClick={open}
        className="min-h-11 rounded-xl border border-neutral-400 bg-white px-3 text-sm font-semibold hover:border-neutral-950"
        data-testid="open-customer-display">เปิดจอลูกค้า</button>
      {problem && <p role="status" className="mt-1 text-sm text-red-700">
        {problem === "offline" ? "ขาดการเชื่อมต่อ จอลูกค้าปิดแล้ว เมื่อเชื่อมต่อได้ให้เปิดใหม่" : "เปิดจอลูกค้าไม่ได้ ลองอนุญาตหน้าต่างป๊อปอัปสำหรับหน้านี้แล้วกดอีกครั้ง"}
      </p>}
      {container && createPortal(
        <main className="board">
          <div className="brand">N·LIGHT</div>
          <h1>รายการของคุณ</h1>
          <section className="panel" aria-live="polite" data-testid="customer-display">
            {bill.lines.length === 0 ? <p>ยินดีต้อนรับ · กำลังรอรายการ</p> : (
              <>
                <ul className="items">
                  {bill.lines.map((line, index) => (
                    <li key={index}>
                      <span className="label">{line.name} × {line.quantity}</span>
                      <span className="amount">{formatBaht(line.amountSatang)}</span>
                    </li>
                  ))}
                </ul>
                <p className="sum">
                  <span>{bill.totalSatang === null ? "ยอดเบื้องต้น" : "ยอดชำระ"}</span>
                  <span className="amount">{formatBaht(bill.totalSatang ?? bill.subtotalSatang)}</span>
                </p>
                {bill.totalSatang === null && <p className="note">รอยืนยันยอดจากแคชเชียร์</p>}
              </>
            )}
          </section>
        </main>,
        container
      )}
    </>
  );
}
