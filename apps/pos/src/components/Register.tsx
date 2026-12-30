"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CustomerDisplay } from "./CustomerDisplay";
import { ItemSplitSetup } from "./ItemSplitSetup";
import { ParkedCarts } from "./ParkedCarts";
import { useRouter } from "next/navigation";
import { formatBaht } from "@nlight/catalog/money";
import { cartLinePoints, cartPointsTotals, formatBv, formatPv } from "@nlight/catalog/points";
import { categoriesIn, type CategorySlug } from "@nlight/catalog/categories";
import { normalize } from "@nlight/catalog/search";
import { checkoutAction, foundingCouponsAction, lookupMemberAction, quoteAction, recoverCheckoutAction } from "@/app/actions";
import { decodeCartDraft } from "@/lib/cart-recovery";
import { SplitTender } from "./SplitTender";
import { deriveSplitTender, EMPTY_SPLIT_TENDER } from "@/lib/splitTender";

type Item = {
  sku: string;
  name: string;
  category: CategorySlug;
  size: string;
  priceSatang: number;
  /** Purchase points per unit (per gram for flowers), same snapshot the sale stores. PV is in tenths. */
  bv: number;
  pvDeci: number;
  stock: number;
  public: boolean;
  simulationOnly: boolean;
  memberCapPct: number;
  boCapPct: number;
};
type Line = { sku: string; qty: number };

const newKey = () => crypto.randomUUID();

function toSatang(text: string): number | null {
  const s = text.trim().replace(/,/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const [w, f = ""] = s.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}

export function Register({ items, isManager, staffId, splitTenderEnabled = false, cardTenderEnabled = false }: { items: Item[]; isManager: boolean; staffId: number; splitTenderEnabled?: boolean; cardTenderEnabled?: boolean }) {
  const router = useRouter();
  const bySku = useMemo(() => new Map(items.map((i) => [i.sku.toUpperCase(), i])), [items]);
  const [category, setCategory] = useState<CategorySlug | "all">("all");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const categoryChoices = useMemo(() => categoriesIn(items), [items]);
  const [query, setQuery] = useState("");
  const [displayClosed, setDisplayClosed] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState("");
  const [seller, setSeller] = useState("");
  const [names, setNames] = useState<{ customer?: string | null; seller?: string | null }>({});
  const [method, setMethod] = useState<"cash" | "transfer" | "split" | "card">("cash");
  const [split, setSplit] = useState(EMPTY_SPLIT_TENDER);
  const [cardTotal, setCardTotal] = useState<number | null>(null);
  const paymentMethods: ("cash" | "transfer" | "split" | "card")[] = ["cash", "transfer"];
  if (cardTenderEnabled) paymentMethods.push("card");
  if (splitTenderEnabled) paymentMethods.push("split");
  const [cash, setCash] = useState("");
  const [quote, setQuote] = useState<{ subtotal: number; discount: number; couponDiscount: number; grossAfterMemberDiscount: number; total: number; bv: number; pvDeci: number } | null>(null);
  // Founding Wave 1 coupon: the cashier only ticks it; the server checks the member, the ฿1,000 minimum and the ฿250.
  const [useCoupon, setUseCoupon] = useState(false);
  const [coupons, setCoupons] = useState<{ available: number; granted: number; minSpendSatang: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // One key per cart content: a double-click or retry reuses it, so the server records the sale once.
  const [key, setKey] = useState(newKey);
  const [pending, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const keepAttempt = useRef(false);
  const restoredSlot = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [parkLocked, setParkLocked] = useState(false);
  const [splitLocked, setSplitLocked] = useState(false);
  const [recovery, setRecovery] = useState<"none" | "restored" | "check" | "retry">("none");
  const cartSlot = "nlight-pos:cart-v1:" + staffId;

  function remember(savedLines: Line[], attemptKey: string, submitted: boolean) {
    try {
      if (savedLines.length || submitted) sessionStorage.setItem(cartSlot, JSON.stringify({
        key: attemptKey, lines: savedLines, submitted, savedAt: Date.now(),
      }));
      else sessionStorage.removeItem(cartSlot);
    } catch { /* The register can still be used if browser storage is disabled. */ }
  }

  useEffect(() => {
    if (restoredSlot.current === cartSlot) return;
    restoredSlot.current = cartSlot;
    try {
      const recovered = decodeCartDraft(sessionStorage.getItem(cartSlot));
      if (recovered) {
        const validLines = recovered.lines.filter(l => bySku.has(l.sku.toUpperCase()));
        setKey(recovered.key);
        setLines(validLines);
        keepAttempt.current = recovered.submitted;
        setRecovery(recovered.submitted ? "check" : validLines.length ? "restored" : "none");
      } else sessionStorage.removeItem(cartSlot);
    } catch { /* Continue without restore for this tab. */ }
    setReady(true);
  }, [cartSlot, bySku]);

  useEffect(() => {
    if (ready && !submitting.current) remember(lines, key, recovery === "check" || recovery === "retry");
    // Storage is deliberately scoped to this authenticated cashier and browser tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, lines, key, recovery, cartSlot]);

  function openReceipt(receiptNo: string, duplicate: boolean) {
    setDisplayClosed(true);
    remember([], key, false);
    router.push("/receipt/" + encodeURIComponent(receiptNo) + "?new=1" + (duplicate ? "&dup=1" : ""));
  }

  function verifyAttempt() {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    start(async () => {
      try {
        const r = await recoverCheckoutAction(key);
        if (r.receiptNo) {
          openReceipt(r.receiptNo, true);
          return;
        }
        setQuote(null);
        setCash("");
        setMethod("cash");
        setSplit(EMPTY_SPLIT_TENDER); setCardTotal(null);
        setRecovery("retry");
        setError(null);
      } catch {
        setError("ยังตรวจสถานะไม่ได้ โปรดตรวจอีกครั้งก่อนรับเงินซ้ำ");
      } finally {
        submitting.current = false;
      }
    });
  }

  // Keep the ticket within the viewport when a notice or the parked-bill list expands above it.
  useEffect(() => {
    const cart = document.getElementById("pos-cart");
    const products = cart?.parentElement?.querySelector<HTMLElement>(".nl-products");
    if (!cart || !products) return;
    const update = () => {
      const top = products.getBoundingClientRect().top + window.scrollY;
      cart.style.setProperty("--nl-ticket-top", String(Math.max(0, Math.ceil(top))) + "px");
    };
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    const tools = document.querySelector(".nl-register-tools");
    if (tools) observer.observe(tools);
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const changed = () => {
    if (!keepAttempt.current) setKey(newKey());
    setSplit(EMPTY_SPLIT_TENDER); setCardTotal(null);
    setQuote(null);
    setError(null);
  };

  const matches = useMemo(() => {
    const q = normalize(query);
    if (!q) return [];
    return items.filter((i) => normalize(i.name).includes(q) || normalize(i.sku).includes(q));
  }, [query, items]);

  const visibleItems = (normalize(query) ? matches : items).filter((i) =>
    (category === "all" || i.category === category) && (!inStockOnly || i.stock > 0));
  const changeCategory = (value: CategorySlug | "all") => {
    setCategory(value); setVisibleCount(24); setNotice(null);
  };

  function add(sku: string) {
    const item = bySku.get(sku.toUpperCase());
    if (!item) return;
    const step = item.simulationOnly ? 0.01 : 1;
    setLines((ls) => {
      const found = ls.find((l) => l.sku === item.sku);
      return found
        ? ls.map((l) => (l.sku === item.sku ? { ...l, qty: Math.min(Number((l.qty + step).toFixed(2)), 999) } : l))
        : [...ls, { sku: item.sku, qty: item.simulationOnly ? 0.01 : 1 }];
    });
    setQuery("");
    setNotice(null);
    changed();
    if (window.matchMedia("(pointer: fine)").matches) search.current?.focus();
  }

  function setQty(sku: string, qty: number) {
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.sku !== sku) : ls.map((l) => (l.sku === sku ? { ...l, qty: Math.min(qty, 999) } : l))));
    changed();
  }

  /** Enter in the search box: an exact SKU (typed or scanned) or a single match is added. */
  function onEnter() {
    const exact = bySku.get(query.trim().toUpperCase());
    if (exact) {
      if (exact.stock <= 0) return setNotice("สินค้านี้หมดสต็อก");
      changeCategory("all"); // Scanned SKUs always resolve, even with another category selected.
      return add(exact.sku);
    }
    if (visibleItems.length === 1 && visibleItems[0].stock > 0 && normalize(query)) return add(visibleItems[0].sku);
    setNotice(visibleItems.length ? "พบหลายรายการ แตะเลือกสินค้าจากรายการด้านล่าง" : `ไม่พบสินค้า “${query.trim()}”`);
  }

  const subtotal = lines.reduce((a, l) => a + (bySku.get(l.sku.toUpperCase())?.priceSatang ?? 0) * l.qty, 0);
  // The list price is only an estimate; do not accept payment until server pricing returns.
  const total = quote?.total ?? null;
  // Points use the same functions as checkout, so the cart preview equals the receipt. Discounts never reduce them.
  const pointLines = lines.flatMap((l) => {
    const i = bySku.get(l.sku.toUpperCase());
    return i ? [{ bv: i.bv, pvDeci: i.pvDeci, qtyUnits: l.qty }] : [];
  });
  const pointTotals = cartPointsTotals(pointLines);
  const hasSimulation = lines.some((l) => bySku.get(l.sku.toUpperCase())?.simulationOnly);
  const cashSatang = toSatang(cash);
  const splitPayment = method === "split" && splitTenderEnabled && total !== null ? deriveSplitTender(total, split).payment : null;
  const change = method === "cash" && cashSatang !== null && total !== null && Number.isSafeInteger(cashSatang) ? cashSatang - total : null;

  function checkTotal() {
    setError(null);
    start(async () => {
      try {
        const r = await quoteAction({ lines, customerMemberCode: customer, foundingCoupon: useCoupon });
        if (r.ok) setQuote(r);
        else setError(r.error);
      } catch {
        setError("ตรวจยอดไม่ได้ กรุณาลองอีกครั้ง");
      }
    });
  }

  async function check(which: "customer" | "seller", code: string) {
    const name = code.trim() ? await lookupMemberAction(code) : undefined;
    setNames((n) => ({ ...n, [which]: name }));
    if (which === "customer") {
      try {
        setCoupons(code.trim() && name ? await foundingCouponsAction(code) : null);
      } catch {
        setCoupons(null);
      }
    }
  }

  function submit() {
    if (submitting.current || !ready || recovery === "check" || parkLocked || splitLocked) return;
    setError(null);
    if (lines.length === 0) return setError("ยังไม่มีสินค้าในตะกร้า");
    if (total === null) return setError("กรุณาตรวจยอดชำระก่อนรับเงิน");
    if (method === "cash" && (cashSatang === null || !Number.isSafeInteger(cashSatang) || cashSatang < total))
      return setError("กรอกจำนวนเงินสดที่รับมาให้ครบยอดชำระ");
    if (method === "split" && !splitPayment) return setError("ระบุยอดเงินสดและ QR ให้ครบ แล้วยืนยันว่าได้รับยอด QR แล้ว");
    if (method === "card" && (!cardTenderEnabled || total <= 0 || cardTotal !== total)) return setError("ยืนยันยอดที่เครื่องรูดบัตรอนุมัติก่อนบันทึก");
    const payment = method === "card" ? { method: "card" as const, terminalConfirmed: true, terminalTotalSatang: total } : splitPayment ?? (method === "cash" ? { method: "cash" as const, cashReceivedSatang: cashSatang! } : { method: "transfer" as const, cashReceivedSatang: null });
    submitting.current = true;
    keepAttempt.current = true;
    remember(lines, key, true);
    start(async () => {
      try {
        const r = await checkoutAction({
          idempotencyKey: key,
          expectedTotalSatang: total,
          lines,
          payment,
          customerMemberCode: customer,
          sellingMemberCode: seller,
          foundingCoupon: useCoupon,
        });
        if (!r.ok) {
          if (r.refreshQuote) { setQuote(null); setSplit(EMPTY_SPLIT_TENDER); setCardTotal(null); }
          setRecovery("check");
          return setError(r.error);
        }
        openReceipt(r.receiptNo, r.duplicate);
      } catch {
        setRecovery("check");
        setError("การเชื่อมต่อสะดุด โปรดตรวจบิลเดิมก่อนรับเงินซ้ำ");
      } finally {
        submitting.current = false;
      }
    });
  }

  const input = "mt-1 min-h-11 w-full rounded-lg border border-neutral-400 bg-white px-3 py-2 text-base";

  function replaceCart(cart: Line[], newCartKey: string) {
    keepAttempt.current = false;
    remember(cart, newCartKey, false);
    setKey(newCartKey);
    setLines(cart);
    setQuote(null);
    setCustomer("");
    setSeller("");
    setNames({});
    setUseCoupon(false);
    setCoupons(null);
    setCash("");
    setMethod("cash");
    setSplit(EMPTY_SPLIT_TENDER); setCardTotal(null);
    setError(null);
    setRecovery("none");
  }

  return (
    <>
      <div className="nl-register-tools">
      <ParkedCarts staffId={staffId} cartId={key} lines={lines}
        disabled={pending || !ready || splitLocked || recovery === "check" || recovery === "retry"}
        onLock={setParkLocked} onPark={() => replaceCart([], newKey())} onResume={replaceCart}
        onSold={() => { keepAttempt.current = true; remember(lines, key, true); setRecovery("check"); }} />
      <ItemSplitSetup lines={lines} cartId={key}
        disabled={pending || !ready || parkLocked || recovery === "check" || recovery === "retry" || Boolean(customer.trim() || seller.trim() || cash.trim())}
        nameOf={(sku)=>bySku.get(sku.toUpperCase())?.name ?? sku} onLock={setSplitLocked}
        onSaved={()=>replaceCart([],newKey())} />
      </div>
      <fieldset disabled={pending || !ready || parkLocked || splitLocked} className="nl-register grid min-w-0 gap-4">
      {recovery !== "none" && (
        <aside className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 lg:col-span-2" data-testid="cart-recovery">
          <p role="status">{recovery === "check"
            ? "มีบิลที่ยังไม่ยืนยันสถานะ ตรวจใบเสร็จก่อนรับเงินซ้ำ"
            : recovery === "retry"
              ? "ยังไม่พบใบเสร็จของบิลนี้ ตรวจยอดใหม่และยืนยันการชำระเอง ระบบจะใช้รหัสบิลเดิม"
              : "กู้ตะกร้าค้างแล้ว กรุณาตรวจยอดและกรอกข้อมูลสมาชิกหรือการชำระใหม่"}</p>
          {recovery === "check" && (
            <button type="button" onClick={verifyAttempt} className="mt-2 rounded-lg border px-3 py-2 font-semibold" data-testid="recover-receipt">
              ตรวจใบเสร็จเดิม
            </button>
          )}
          {recovery === "restored" && (
            <button type="button" className="mt-2 underline" onClick={() => {
              setLines([]); setRecovery("none"); setQuote(null); setKey(newKey());
            }}>ล้างตะกร้า</button>
          )}
        </aside>
      )}
      <section className="nl-products" aria-label="ค้นหาสินค้า">
        <div className="nl-toolbar">
          <div><p className="text-xs font-bold tracking-widest text-white/85">N-light POS</p>
            <h1 className="text-xl font-bold text-white">ขายหน้าร้าน</h1></div>
          <a href="#pos-cart" className="nl-cart-bar"
            data-testid="cart-jump"><span>บิล · {lines.length} รายการ</span><span className="tnum">{formatBaht(total ?? Math.round(subtotal))}</span></a>
        </div>
        {!displayClosed && (
          <div className="mb-3">
            <CustomerDisplay bill={{
              lines: lines.flatMap((line) => {
                const item = bySku.get(line.sku.toUpperCase());
                return item ? [{ name: item.name, quantity: line.qty, amountSatang: Math.round(item.priceSatang * line.qty) }] : [];
              }),
              totalSatang: total,
              subtotalSatang: Math.round(subtotal),
            }} />
          </div>
        )}
        <label className="nl-search block text-sm font-medium">
          ค้นหาชื่อสินค้า หรือสแกน/พิมพ์รหัสสินค้า
          <input
            ref={search}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(24);
              setNotice(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onEnter();
              }
            }}
            placeholder="เช่น สบู่ หรือ SAMPLE-S001"
            className="mt-1 w-full rounded-xl border border-neutral-400 bg-white px-4 py-3 text-base"
            data-testid="pos-search"
          />
        </label>
        {notice && <p className="mt-2 text-sm text-amber-800">{notice}</p>}
        <div className="nl-category" role="group" aria-label="หมวดสินค้า">
          {[{ slug: "all" as const, name: "ทั้งหมด" }, ...categoryChoices].map((c) => (
            <button key={c.slug} type="button" onClick={() => changeCategory(c.slug)} aria-pressed={category === c.slug}
              className="nl-category-tab">
              {c.name}
            </button>
          ))}
          <label className="nl-stock-toggle">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => { setInStockOnly(e.target.checked); setVisibleCount(24); }} className="size-5 accent-neutral-950" />
            มีสต็อก
          </label>
        </div>
        <p className="nl-result-count" role="status" data-testid="catalog-count">
          {visibleItems.length ? "พบ " + visibleItems.length + " รายการ" : "ไม่พบสินค้า ลองเปลี่ยนคำค้นหาหรือหมวดสินค้า"}
        </p>
        <ul className="nl-catalog">
          {visibleItems.slice(0, visibleCount).map((i) => (
            <li key={i.sku}>
              <button
                onClick={() => add(i.sku)}
                disabled={i.stock <= 0}
                className="nl-product" data-lane={categoryChoices.findIndex((c) => c.slug === i.category) % 5}
              >
                <span className="nl-product-title min-w-0 break-words">
                  <span className="block font-bold text-neutral-950">{i.name}</span>
                  <span className="block text-xs text-ink/60">
                    {i.sku} · {i.size}
                    {!i.public && " · ขายเฉพาะหน้าร้าน"}
                    {i.simulationOnly && " · จำลอง"}
                  </span>
                </span>
                <span className="nl-product-meta tnum">
                  <span className="block font-bold">{formatBaht(i.priceSatang)}</span>
                  <span className="block text-xs text-forest-700" data-testid="pick-points">
                    PV {formatPv(i.pvDeci)} · BV {formatBv(i.bv)}
                    {i.size.includes("กรัม") || i.simulationOnly ? " /กรัม" : ""}
                  </span>
                  <span className={`block text-xs ${i.stock > 0 ? "text-ink/60" : "text-red-700"}`}>
                    {i.stock > 0 ? `คงเหลือ ${i.stock}` : "หมดสต็อก"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {visibleCount < visibleItems.length && (
          <button type="button" className="mt-3 min-h-11 w-full rounded-xl border border-neutral-400 bg-white font-semibold"
            onClick={() => setVisibleCount((n) => n + 24)}>ดูสินค้าเพิ่ม ({visibleItems.length - visibleCount})</button>
        )}
      </section>

      <section aria-label="ตะกร้า" id="pos-cart" className="nl-ticket min-w-0 scroll-mt-3 bg-white p-4">
        <div className="nl-ticket-head">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-neutral-950">บิลปัจจุบัน</h2>
          <span className="rounded-lg bg-neutral-100 px-2 py-1 text-xs font-semibold">{lines.length} รายการ</span>
        </div>
        <label className="nl-buyer mt-2 block text-sm">
          <span className="nl-buyer-label">รหัสสมาชิกหรือเบอร์โทรผู้ซื้อ (ถ้ามี)</span>
          <input value={customer} onChange={(e) => { setCustomer(e.target.value); setUseCoupon(false); setCoupons(null); changed(); }} onBlur={() => check("customer", customer)} className={input} placeholder="รหัสสมาชิกหรือเบอร์โทร เช่น NL27-001-000001" />
          {customer.trim() && names.customer !== undefined && (
            <span className={`nl-buyer-status text-xs ${names.customer ? "text-forest-700" : "text-red-700"}`}>{names.customer ?? "ไม่พบรหัสสมาชิกนี้"}</span>
          )}
        </label>
        </div>
        <div className="nl-ticket-body">
        {lines.length === 0 ? (
          <p className="mt-2 text-sm text-ink/60">ยังไม่มีสินค้า</p>
        ) : (
          <ul className="mt-2 divide-y divide-forest/10" data-testid="cart">
            {lines.map((l) => {
              const i = bySku.get(l.sku.toUpperCase())!;
              const step = i.simulationOnly ? 0.01 : 1;
              const pts = cartLinePoints({ bv: i.bv, pvDeci: i.pvDeci, qtyUnits: l.qty });
              return (
                <li key={l.sku} className="py-2">
                  <div className="flex justify-between gap-2 text-sm">
                    <span>{i.name}</span>
                    <span className="tnum font-medium">{formatBaht(Math.round(i.priceSatang * l.qty))}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <button aria-label={`ลด ${i.name}`} onClick={() => setQty(l.sku, Number((l.qty - step).toFixed(2)))} className="size-11 shrink-0 rounded-xl border border-neutral-400 font-bold">−</button>
                    <input
                      aria-label={`จำนวน ${i.name}`}
                      inputMode="decimal"
                      value={l.qty}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setQty(l.sku, Number.isFinite(v) ? v : 0);
                      }}
                      className="h-11 w-14 rounded-lg border border-neutral-400 text-center text-base"
                    />
                    <button aria-label={`เพิ่ม ${i.name}`} onClick={() => setQty(l.sku, Number((l.qty + step).toFixed(2)))} className="size-11 shrink-0 rounded-xl border border-neutral-400 font-bold">+</button>
                    <span className="text-xs text-ink/60">× {formatBaht(i.priceSatang)}</span>
                    {l.qty > i.stock && <span className="text-xs text-red-700">เกินสต็อก ({i.stock})</span>}
                  </div>
                  <p className="mt-1 text-xs text-forest-700" data-testid="line-points">PV {formatPv(pts.pvDeci)} · BV {formatBv(pts.bv)}</p>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 space-y-3 border-t border-forest/10 pt-3 text-sm">
          <label className="block">
            สมาชิกผู้ขายที่ได้รับเครดิต — รหัสสมาชิกหรือเบอร์โทร (ถ้ามี)
            <input value={seller} onChange={(e) => { setSeller(e.target.value); changed(); }} onBlur={() => check("seller", seller)} className={input} placeholder="รหัสสมาชิกหรือเบอร์โทรของผู้แนะนำการขายนี้" data-testid="seller-code" />
            {seller.trim() && names.seller !== undefined && (
              <span className={`text-xs ${names.seller ? "text-forest-700" : "text-red-700"}`}>{names.seller ?? "ไม่พบรหัสสมาชิกนี้"}</span>
            )}
          </label>
          {customer.trim() && coupons && (
            <div className="rounded-lg bg-sage/40 px-3 py-2" data-testid="founding-coupon">
              <p>คูปอง Founding Wave 1 คงเหลือ {coupons.available} ใบ{coupons.granted > 0 ? " (จาก " + coupons.granted + ")" : ""}</p>
              {coupons.available > 0 ? (
                <label className="mt-1 flex items-center gap-2">
                  <input type="checkbox" checked={useCoupon} className="size-5 accent-neutral-950" data-testid="founding-coupon-toggle"
                    onChange={(e) => { setUseCoupon(e.target.checked); changed(); }} />
                  ใช้คูปอง 1 ใบ ลด ฿250 (ยอดหลังหักส่วนลดสมาชิกตั้งแต่ ฿1,000)
                </label>
              ) : (
                <p className="text-xs text-ink/60">{coupons.granted > 0 ? "ใช้ครบแล้ว" : "สมาชิกนี้ไม่มีคูปอง Founding"}</p>
              )}
            </div>
          )}
        </div>
        <dl className="tnum mt-3 space-y-1 text-sm">
          <div className="flex justify-between text-forest-700"><dt>รวม PV</dt><dd data-testid="total-pv">{formatPv(quote?.couponDiscount ? quote.pvDeci : pointTotals.pvDeci)}</dd></div>
          <div className="flex justify-between text-forest-700"><dt>รวม BV</dt><dd data-testid="total-bv">{formatBv(quote?.couponDiscount ? quote.bv : pointTotals.bv)}</dd></div>
          <p className="text-xs text-ink/60">{quote?.couponDiscount ? "PV / BV = คะแนนสะสมจากการซื้อ ลดตามสัดส่วนยอดที่จ่ายจริงหลังหักคูปอง Founding" : "PV / BV = คะแนนสะสมจากการซื้อ ส่วนลดไม่ลดค่านี้"}{hasSimulation && " (รวมสินค้าจำลองของฝึกอบรม)"}</p>
        </dl>
        {isManager && (
          <p className="mt-2 text-xs text-ink/60">ส่วนลดสมาชิก/BO คำนวณที่เซิร์ฟเวอร์ตามระดับสมาชิกผู้ซื้อและเพดาน SKU</p>
        )}
        </div>
        <div className={method === "split" ? "nl-pay-dock nl-pay-dock-split" : "nl-pay-dock"}>
        <div className="nl-pay-scroll">
        <div className="nl-pay-methods space-y-2 pt-2 text-sm">
          <fieldset>
            <legend>ชำระเงิน</legend>
            <div className="mt-1 flex gap-2">
              {paymentMethods.map((m) => (
                <label key={m} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl px-3 py-2 text-center ring-1 ${method === m ? "bg-neutral-950 text-white ring-neutral-950" : "ring-forest/30"}`}>
                  <input type="radio" name="method" value={m} checked={method === m} onChange={() => { setMethod(m); setSplit(EMPTY_SPLIT_TENDER); setCardTotal(null); setError(null); }} className="sr-only" />
                  {m === "cash" ? "เงินสด" : m === "transfer" ? "QR" : m === "card" ? "บัตรเครดิต" : "สด + QR"}
                </label>
              ))}
            </div>
          </fieldset>
          {method === "split" && total !== null && <SplitTender totalSatang={total} draft={split} onChange={setSplit} disabled={pending || recovery === "check"} />}
          {method === "card" && (total !== null ? <div className="space-y-1 text-sm">
            <p>รับชำระที่เครื่องรูดบัตรแยกก่อน POS จะบันทึกยอดเท่านั้น ไม่ตัดบัตร</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cardTotal === total} disabled={total <= 0}
              onChange={(e) => setCardTotal(e.target.checked ? total : null)} /> เครื่องอนุมัติยอด {formatBaht(total)} แล้ว</label>
            <p className="text-xs text-ink/70">ถ้าบันทึกไม่สำเร็จ ตรวจบิลและเครื่องรูดบัตรก่อน ห้ามรูดซ้ำ</p>
          </div> : <p className="text-sm">ตรวจยอดสุทธิใน POS ก่อนทำรายการที่เครื่องรูดบัตร</p>)}
        </div>
        {method === "cash" && (
          <label className="nl-cash mt-2 block text-sm">
            รับเงินสด (บาท)
            <input value={cash} onChange={(e) => setCash(e.target.value)} inputMode="decimal" className={input} data-testid="cash" />
          </label>
        )}
        <dl className="nl-breakdown tnum mt-4 space-y-1 border-t border-forest/10 pt-3 text-sm">
          <div className="flex justify-between"><dt>รวม (ราคายังไม่หักส่วนลดสมาชิก)</dt><dd>{formatBaht(quote?.subtotal ?? Math.round(subtotal))}</dd></div>
          {quote && quote.discount > 0 && <div className="flex justify-between"><dt>ส่วนลดสมาชิก</dt><dd>{formatBaht(quote.discount)}</dd></div>}
          {quote && quote.couponDiscount > 0 && <div className="flex justify-between" data-testid="coupon-line"><dt>คูปอง Founding Wave 1</dt><dd>−{formatBaht(quote.couponDiscount)}</dd></div>}
        </dl>
        </div>
        <div className="nl-pay-final">
        <dl className="nl-final-amounts tnum text-sm">
          <div className="nl-amount tnum flex items-baseline justify-between gap-3"><dt className="text-sm font-semibold">ยอดที่ต้องชำระ</dt><dd data-testid="total" className={total === null ? "text-lg font-semibold text-forest-700/80" : "text-4xl font-bold leading-tight tracking-tight"}>{total === null ? "รอตรวจยอด" : formatBaht(total)}</dd></div>
          {change !== null && change >= 0 && <div className="tnum flex items-baseline justify-between gap-3 pt-1"><dt className="text-sm font-semibold text-ink/70">เงินทอน</dt><dd className="text-2xl font-bold leading-tight" data-testid="change-due">{formatBaht(change)}</dd></div>}
        </dl>

        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button
          onClick={total === null ? checkTotal : submit}
          disabled={pending || recovery === "check" || lines.length === 0 || (method === "split" && total !== null && !splitPayment) || (method === "card" && total !== null && (total <= 0 || cardTotal !== total))}
          className="mt-4 min-h-12 w-full rounded-xl bg-neutral-950 py-3 text-lg font-bold text-white disabled:opacity-50"
          data-testid="checkout"
        >
          {pending ? "กำลังดำเนินการ…" : total === null ? "ตรวจยอดชำระ" : "ยืนยันการขาย"}
        </button>
        </div>
        </div>
      </section>
      </fieldset>
    </>
  );
}
