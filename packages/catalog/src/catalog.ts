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
  bv: "BV",
  pv: "PV",
  memberCap: "เพดานส่วนลดสมาชิก (%)",
  boCap: "เพดานส่วนลด BO (%)",
  simulationOnly: "จำลองเท่านั้น",
} as const;
type Column = keyof typeof COLUMNS;
/** Added after the first workbook was made; a sheet without them still loads. */
const OPTIONAL: Column[] = ["staffPick", "staffNote", "bv", "pv", "memberCap", "boCap", "simulationOnly"];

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
  /** D10 business volume per unit (gram or piece). */
  bv: number;
  /** D10 point value ×10 (1.5 → 15). */
  pvDeci: number;
  memberCapPct: number;
  boCapPct: number;
  /** Simulation SKUs (flowers): POS-sellable, never public, excluded from member credits. */
  simulationOnly: boolean;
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

function parseNonNegInt(text: string, fallback = 0): number | null {
  const s = text.trim();
  if (!s) return fallback;
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

/** PV may be "1.5" or "51.7" → deci (×10). */
function parsePvDeci(text: string): number | null {
  const s = text.trim().replace(/,/g, "");
  if (!s) return 0;
  if (!/^\d+(\.\d)?$/.test(s)) return null;
  const [w, f = "0"] = s.split(".");
  return Number(w) * 10 + Number(f.padEnd(1, "0").slice(0, 1));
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
    const bv = parseNonNegInt(get("bv"), 0);
    const pvDeci = parsePvDeci(get("pv"));
    const memberCapPct = parseNonNegInt(get("memberCap"), 0);
    const boCapPct = parseNonNegInt(get("boCap"), 0);
    const problems = [
      !sku && "ไม่มีรหัสสินค้า",
      sku && seen.has(sku) && "รหัสสินค้าซ้ำ",
      sku && !/^[\w.-]+$/.test(sku) && "รหัสสินค้าใช้ได้เฉพาะ A-Z 0-9 - _ .",
      !get("name") && "ไม่มีชื่อสินค้า",
      !get("size") && "ไม่มีขนาด/ปริมาณ",
      !category && `หมวดต้องเป็น ${categories.map((c) => c.name).join(" / ")}`,
      priceSatang === null && "ราคาไม่ถูกต้อง",
      bv === null && "BV ไม่ถูกต้อง",
      pvDeci === null && "PV ไม่ถูกต้อง",
      memberCapPct === null && "เพดานส่วนลดสมาชิกไม่ถูกต้อง",
      boCapPct === null && "เพดานส่วนลด BO ไม่ถูกต้อง",
      memberCapPct !== null && memberCapPct > 10 && "เพดานสมาชิกสูงสุด 10",
      boCapPct !== null && boCapPct > 15 && "เพดาน BO สูงสุด 15",
    ].filter(Boolean);
    seen.add(sku);
    if (problems.length) return void errors.push(`${at}: ${problems.join(", ")}`);
    const simulationOnly = isYes(get("simulationOnly"));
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
      public: isYes(get("public")) && !simulationOnly,
      cannabisFlower: isYes(get("cannabisFlower")),
      sample: isYes(get("sample")),
      staffPick: isYes(get("staffPick")),
      staffNote: get("staffNote"),
      bv: bv!,
      pvDeci: pvDeci!,
      memberCapPct: memberCapPct!,
      boCapPct: boCapPct!,
      simulationOnly,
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

/** A product as the public website may see it: no BV/PV fields exist on the object at all. */
export type PublicProduct = Omit<Product, "bv" | "pvDeci">;
/** A product for a signed-in member: the public fields plus purchase points. */
export type MemberProduct = PublicProduct & Pick<Product, "bv" | "pvDeci">;

const publicRule = (p: Product, includeSamples: boolean) =>
  p.public && !p.cannabisFlower && !p.simulationOnly && (includeSamples || !p.sample);

/**
 * What the public website may list: rows the owner marked "แสดงบนเว็บ = ใช่",
 * never cannabis flowers or simulation-only SKUs, and sample rows only outside production.
 * BV/PV are removed here, so nothing downstream (pages, client props, JSON) can carry them.
 */
export function publicProducts(products: Product[], { includeSamples }: { includeSamples: boolean }): PublicProduct[] {
  return products
    .filter((p) => publicRule(p, includeSamples))
    .map((p) => {
      const { bv: _bv, pvDeci: _pvDeci, ...rest } = p;
      void _bv;
      void _pvDeci;
      return rest;
    });
}

/**
 * The same rows as publicProducts, with BV/PV kept. Only call this behind a verified member session
 * (the storefront wraps it in requireMember()); it must never feed a public page.
 */
export function memberProducts(products: Product[], { includeSamples }: { includeSamples: boolean }): MemberProduct[] {
  return products.filter((p) => publicRule(p, includeSamples));
}

/**
 * What the staff POS may sell: every valid row, whether or not it is shown on the website,
 * so an in-store item can be sold without being published. Sample rows only outside production.
 * Cannabis flowers stay blocked unless marked simulation-only (staff training inventory).
 */
export function sellableProducts(products: Product[], { includeSamples }: { includeSamples: boolean }) {
  return products.filter(
    (p) => (p.simulationOnly || !p.cannabisFlower) && (includeSamples || !p.sample),
  );
}
