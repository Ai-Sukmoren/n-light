import Link from "next/link";
import { formatBaht } from "@nlight/catalog/money";
import { db, openShiftFor, ownSplitChildren, ownSplitPlans, quoteSale, stockLevels } from "@nlight/db";
import { ItemSplitPay } from "@/components/ItemSplitPay";
import { requireStaff } from "@/lib/session";
import { priceLookup } from "@/lib/products";

export default async function SplitBillsPage({ searchParams }: {searchParams:Promise<{plan?:string}>}) {
  const user=await requireStaff();
  const {plan}=await searchParams;
  const sales=plan ? ownSplitChildren(db(),user.id,plan) : [];
  const price=await priceLookup();
  const stock = stockLevels(db());
  const shiftReady = process.env.NLIGHT_REQUIRE_POS_SHIFT !== "1" || Boolean(openShiftFor(db(),user.id));
  const ready = (child: (typeof sales)[number]) => {
    if (!shiftReady || child.lines.some((l) => (stock.get(l.sku) ?? 0) < l.qty)) return false;
    try {
      return quoteSale(db(), { lines: child.lines, priceOf: sku => { const item=price(sku); return item?.simulationOnly ? undefined : item; } }).total === child.total;
    } catch { return false; }
  };
  return <section className="space-y-4">
    <h1 className="text-2xl font-bold">แยกบิลตามสินค้า</h1>
    <div className="flex flex-wrap gap-4"><Link href="/" className="underline">หน้าขาย</Link><Link href="/split-bills" className="underline">บิลย่อยของฉัน</Link></div>
    {plan ? sales.length===0 ? <p>ไม่พบบิลแยกของบัญชีนี้</p> :
      <div className="grid gap-3 lg:grid-cols-2">{sales.map((child)=>
        <article key={child.ordinal} className="rounded-xl border bg-white p-4" data-testid={"split-child-"+child.ordinal}>
          <h2 className="text-lg font-bold">บิลย่อย {child.ordinal}</h2>
          <ul>{child.lines.map((line)=><li key={line.sku}>{price(line.sku)?.name ?? line.sku} × {line.qty}</li>)}</ul>
          <p className="py-2 font-semibold">ยอดบิล {formatBaht(child.total)}</p>
          {child.receipt ? <Link className="underline" href={"/receipt/"+encodeURIComponent(child.receipt)}>ดูใบเสร็จ {child.receipt}</Link>
            : ready(child) ? <ItemSplitPay planId={plan} ordinal={child.ordinal} total={child.total} />
              : <p role="alert">ยังชำระไม่ได้ กรุณาตรวจราคา สต็อก หรือสถานะกะก่อนรับเงิน</p>}
        </article>
      )}</div> : (
        <ul className="divide-y rounded-xl border bg-white px-3">
          {ownSplitPlans(db(),user.id).map((p)=><li key={p.id} className="py-3">
            <Link className="underline" href={"/split-bills?plan="+encodeURIComponent(p.id)}>
              {new Date(p.created_at).toLocaleString("th-TH",{timeZone:"Asia/Bangkok"})} · ชำระแล้ว {p.paid}/{p.total} บิล
            </Link>
          </li>)}
        </ul>
      )}
  </section>;
}
