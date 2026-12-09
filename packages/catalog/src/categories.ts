export const categories = [
  { slug: "herbal", name: "ผลิตภัณฑ์สมุนไพร", blurb: "ชาสมุนไพร ยาหม่อง น้ำมันนวด และผลิตภัณฑ์จากพืชไทย" },
  { slug: "skincare", name: "ดูแลผิว", blurb: "สบู่ โลชั่น ครีมบำรุง และผลิตภัณฑ์ดูแลผิวประจำวัน" },
  { slug: "essentials", name: "ของใช้ประจำวัน", blurb: "ของใช้ในบ้านและของใช้ส่วนตัวที่หยิบใช้ได้ทุกวัน" },
  { slug: "fnb", name: "อาหารและเครื่องดื่ม", blurb: "เครื่องดื่ม ของว่าง และสินค้า F&B ในร้าน" },
  { slug: "accessories", name: "อุปกรณ์", blurb: "อุปกรณ์และของใช้ประกอบที่ขายหน้าร้าน" },
  { slug: "merch", name: "ของที่ระลึก", blurb: "เสื้อและของที่ระลึกแบรนด์ Broccoli / N-light" },
  { slug: "flowers", name: "ดอกไม้", blurb: "สินค้าจำลองน้ำหนักกรัม สำหรับฝึกขายหน้าร้านเท่านั้น" },
] as const;

export type CategorySlug = (typeof categories)[number]["slug"];

/** Categories that hold at least one of the given items, in menu order. Public pages pass only public
 * products, so a category with nothing public (e.g. staff-only simulation flowers) is never linked. */
export function categoriesIn(items: readonly { category: CategorySlug }[]) {
  const used = new Set(items.map((i) => i.category));
  return categories.filter((c) => used.has(c.slug));
}

/**
 * Maps BCL / D10 source category labels onto Excel Thai category names.
 * D10 uses F&B / Accessories / Flowers; bcl-products.csv is more granular.
 */
export const BCL_CATEGORY_MAPPING: { source: string; slug: CategorySlug; note: string }[] = [
  { source: "F&B", slug: "fnb", note: "D10 bucket for beverages + snacks" },
  { source: "Beverages", slug: "fnb", note: "bcl-products beverages → อาหารและเครื่องดื่ม" },
  { source: "Snacks", slug: "fnb", note: "bcl-products snacks → อาหารและเครื่องดื่ม" },
  { source: "Accessories", slug: "accessories", note: "D10 + bcl accessories / papers / inhalers / CBD / balm" },
  { source: "Rolling papers", slug: "accessories", note: "treated as accessories" },
  { source: "Herbal Inhaler", slug: "accessories", note: "treated as accessories" },
  { source: "CBD", slug: "accessories", note: "treated as accessories" },
  { source: "Herbal Balm", slug: "accessories", note: "treated as accessories" },
  { source: "Broccolli Merch", slug: "merch", note: "merch SKUs keep BCL-ACC-* codes" },
  { source: "Flowers", slug: "flowers", note: "D10 flower strains" },
  { source: "Flower Strain", slug: "flowers", note: "bcl-products flower strains → simulation-only" },
];

export function mapBclCategory(source: string): CategorySlug | null {
  const hit = BCL_CATEGORY_MAPPING.find((m) => m.source.toLowerCase() === source.trim().toLowerCase());
  return hit?.slug ?? null;
}
