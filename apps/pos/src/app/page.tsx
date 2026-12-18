import { db, stockLevels } from "@nlight/db";
import { Register } from "@/components/Register";
import { getSellable } from "@/lib/products";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "ขาย" };

export default async function SellPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireStaff();
  const { denied } = await searchParams;
  const { products, errors } = await getSellable();
  const stock = stockLevels(db());
  const items = products.map((p) => ({
    sku: p.sku,
    name: p.name,
    category: p.category,
    size: p.size,
    priceSatang: p.priceSatang,
    bv: p.bv,
    pvDeci: p.pvDeci,
    stock: stock.get(p.sku) ?? 0,
    public: p.public,
    simulationOnly: p.simulationOnly,
    memberCapPct: p.memberCapPct,
    boCapPct: p.boCapPct,
  }));
  return (
    <>
      {denied && <p role="alert" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">หน้านั้นสำหรับผู้จัดการเท่านั้น</p>}
      {errors.length > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ไฟล์รายการสินค้ามีแถวที่ไม่ครบ {errors.length} แถว แถวเหล่านั้นยังขายไม่ได้ (ตรวจด้วย npm run products:check)
        </p>
      )}
      <Register key={user.id} items={items} isManager={user.role === "manager"} staffId={user.id} splitTenderEnabled={process.env.NLIGHT_ENABLE_SPLIT_TENDER === "1"} cardTenderEnabled={process.env.NLIGHT_ENABLE_CARD_TENDER === "1"} />
    </>
  );
}
