import ExcelJS from "exceljs";
import { statSync } from "node:fs";
import path from "node:path";
import { categories, type CategorySlug } from "./categories.ts";

/**
 * The product list is the owner's Excel workbook (data/products.xlsx, sheet "สินค้า").
 * Each column is found by its Thai header, so the owner may reorder columns.
 */
export const SHEET = "สินค้า";
export const COLUMNS = {
  sku: "รหัสสินค้า",
  name: "ชื่อสินค้า",
  category: "หมวด",
  size: "ขนาด/ปริมาณ",
  description: "รายละเอียดสั้น",
  price: "ราคา (บาท)",
  image: "ไฟล์รูป",
  public: "แสดงบนเว็บ",
  cannabisFlower: "ช่อดอกกัญชา",
  sample: "ข้อมูลตัวอย่าง",
  staffPick: "ทีมงานแนะนำ",
  staffNote: "เหตุผลที่ทีมงานแนะนำ",
} as const;
type Column = keyof typeof COLUMNS;
/** Added after the first workbook was made; a sheet without them still loads. */
const OPTIONAL: Column[] = ["staffPick", "staffNote"];

export type Product = {
  sku: string;
  name: string;
  category: CategorySlug;
  size: string;
  description: string;
  priceSatang: number;
  /** File names in apps/storefront/public/products, in gallery order. */
  images: string[];
  public: boolean;
  cannabisFlower: boolean;
  sample: boolean;
  staffPick: boolean;
  staffNote: string;
};

export function productsFile() {
  return path.resolve(
    process.env.NLIGHT_PRODUCTS_XLSX ?? path.join(/* turbopackIgnore: true */ process.cwd(), "../../data/products.xlsx"),
  );
}

const YES = new Set(["ใช่", "yes", "y", "true", "1", "✓"]);
const isYes = (s: string) => YES.has(s.trim().toLowerCase());

/** "120", "1,200.50" → satang; null when not a valid non-negative amount. */
export function parsePrice(text: string): number | null {
  const s = text.trim().replace(/,/g, "").replace(/บาท|฿/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

type ReadResult = { products: Product[]; errors: string[] };

async function parseWorkbook(file: string): Promise<ReadResult> {
  const products: Product[] = [];
  const errors: string[] = [];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet(SHEET);
  if (!ws) return { products, errors: [`ไม่พบชีต "${SHEET}"`] };

  const col: Partial<Record<Column, number>> = {};
  ws.getRow(1).eachCell((cell, n) => {
    const key = (Object.keys(COLUMNS) as Column[]).find((k) => COLUMNS[k] === cell.text.trim());
    if (key) col[key] = n;
  });
  const missing = (Object.keys(COLUMNS) as Column[]).filter((k) => !col[k] && !OPTIONAL.includes(k));
  if (missing.length) return { products, errors: [`ไม่พบหัวคอลัมน์: ${missing.map((k) => COLUMNS[k]).join(", ")}`] };

  const seen = new Set<string>();
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const get = (k: Column) => (col[k] ? row.getCell(col[k]).text.trim() : "");
    const sku = get("sku");
    if (!sku && !get("name")) return; // blank row
    const at = `แถว ${n}${sku ? ` (${sku})` : ""}`;
    const category = categories.find((c) => c.name === get("category") || c.slug === get("category"));
    const priceSatang = parsePrice(get("price"));
    const problems = [
      !sku && "ไม่มีรหัสสินค้า",
      sku && seen.has(sku) && "รหัสสินค้าซ้ำ",
      sku && !/^[\w.-]+$/.test(sku) && "รหัสสินค้าใช้ได้เฉพาะ A-Z 0-9 - _ .",
      !get("name") && "ไม่มีชื่อสินค้า",
      !get("size") && "ไม่มีขนาด/ปริมาณ",
      !category && `หมวดต้องเป็น ${categories.map((c) => c.name).join(" / ")}`,
      priceSatang === null && "ราคาไม่ถูกต้อง",
    ].filter(Boolean);
    seen.add(sku);
    if (problems.length) return void errors.push(`${at}: ${problems.join(", ")}`);
    products.push({
      sku,
      name: get("name"),
      category: category!.slug,
      size: get("size"),
      description: get("description"),
      priceSatang: priceSatang!,
      // Several photos may be listed, separated by commas or new lines; path parts are dropped.
      images: get("image")
        .split(/[,\n]/)
        .map((s) => path.basename(s.trim()))
        .filter(Boolean),
      public: isYes(get("public")),
      cannabisFlower: isYes(get("cannabisFlower")),
      sample: isYes(get("sample")),
      staffPick: isYes(get("staffPick")),
      staffNote: get("staffNote"),
    });
  });
  return { products, errors };
}

// Parsed once per saved version of the file: an edit in Excel changes mtime and is picked up on the next request.
let cache: { key: string; result: Promise<ReadResult> } | undefined;

/** Reads every row; rows with problems are reported in `errors` and left out of `products`. */
export async function readProducts(file = productsFile()): Promise<ReadResult> {
  let key: string;
  try {
    const st = statSync(file);
    key = `${file}:${st.mtimeMs}:${st.size}`;
  } catch {
    return { products: [], errors: [`ไม่พบไฟล์ ${file}`] };
  }
  if (cache?.key !== key) {
    const result = parseWorkbook(file);
    cache = { key, result };
    result.catch(() => cache?.key === key && (cache = undefined));
  }
  return cache.result;
}

/**
 * What the public website may list: rows the owner marked "แสดงบนเว็บ = ใช่",
 * never cannabis flowers, and sample rows only outside production.
 */
export function publicProducts(products: Product[], { includeSamples }: { includeSamples: boolean }) {
  return products.filter((p) => p.public && !p.cannabisFlower && (includeSamples || !p.sample));
}

/**
 * What the staff POS may sell: every valid row, whether or not it is shown on the website,
 * so an in-store item can be sold without being published. Sample rows only outside production.
 * Cannabis flowers are not sold through the POS until the owner confirms the licence and rules for them.
 */
export function sellableProducts(products: Product[], { includeSamples }: { includeSamples: boolean }) {
  return products.filter((p) => !p.cannabisFlower && (includeSamples || !p.sample));
}
