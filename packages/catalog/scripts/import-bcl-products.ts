/**
 * Imports the 101 BCL SKUs from data/bcl-products.csv into data/products.xlsx sheet "สินค้า".
 * Keeps existing SAMPLE_* rows. The CSV holds public catalog data only
 * (sku, name, category, unit, price, bv, pv, member/BO caps, simulationOnly, stockQty):
 * no cost, vendor or margin columns, and no descriptions (short descriptions stay blank).
 *
 * Usage (from repo root):
 *   npm run products:import-bcl
 *   npm run products:import-bcl -- path/to/bcl-products.csv
 *   NLIGHT_BCL_CSV=path/to/bcl-products.csv npm run products:import-bcl
 * Initial stock is not stored in Excel; load it with `npm run db:seed-bcl-stock`.
 */
import ExcelJS from "exceljs";
import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COLUMNS, SHEET, productsFile } from "../src/catalog.ts";
import { categories, mapBclCategory } from "../src/categories.ts";

const yes = "ใช่", no = "ไม่";
/** Neutral, customer-safe short description for simulation-only (in-store) SKUs. */
const IN_STORE_ONLY = "สินค้าในร้านเท่านั้น";

async function readCsv(file: string): Promise<Record<string, string>[]> {
  const rows: Record<string, string>[] = [];
  let headers: string[] = [];
  const rl = createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const cols = parseCsvLine(line);
    if (!headers.length) {
      headers = cols;
      continue;
    }
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = cols[i] ?? ""));
    rows.push(row);
  }
  return rows;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function sizeFor(unit: string): string {
  if (unit === "gram") return "กรัม";
  return "1 ชิ้น";
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const csvArg = process.argv.slice(2).find((a) => !a.startsWith("-"));
const bclCsv = path.resolve(csvArg ?? process.env.NLIGHT_BCL_CSV ?? path.join(repoRoot, "data/bcl-products.csv"));
if (!existsSync(bclCsv)) {
  console.error(`ไม่พบไฟล์ ${bclCsv}\nใช้: npm run products:import-bcl -- <bcl-products.csv>`);
  process.exit(1);
}
const bcl = await readCsv(bclCsv);
const d10 = bcl;

const stockBySku = new Map(bcl.map((r) => [r.sku, r]));

if (d10.length !== 101) {
  console.error(`Expected 101 BCL rows, got ${d10.length}`);
  process.exit(1);
}

const file = productsFile();
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
let ws = wb.getWorksheet(SHEET);
if (!ws) {
  console.error(`Missing sheet ${SHEET}`);
  process.exit(1);
}

// Ensure headers include new columns (append any missing).
const headerRow = ws.getRow(1);
const existingHeaders = new Map<string, number>();
headerRow.eachCell((cell, n) => existingHeaders.set(cell.text.trim(), n));
let nextCol = (ws.columnCount || 12) + 1;
for (const key of Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]) {
  const label = COLUMNS[key];
  if (!existingHeaders.has(label)) {
    headerRow.getCell(nextCol).value = label;
    existingHeaders.set(label, nextCol);
    nextCol++;
  }
}
headerRow.font = { bold: true };
headerRow.commit();

const col = (key: keyof typeof COLUMNS) => existingHeaders.get(COLUMNS[key])!;

// Remove prior BCL rows (re-import idempotent); keep SAMPLE and other owner rows.
const keep: ExcelJS.Row[] = [];
ws.eachRow((row, n) => {
  if (n === 1) return;
  const sku = String(row.getCell(col("sku")).text ?? "").trim();
  if (sku.startsWith("BCL-")) return;
  keep.push(row);
});

// Rebuild sheet body: header + kept rows + BCL.
const keptValues: unknown[][] = keep.map((row) => {
  const vals: unknown[] = [];
  for (let c = 1; c <= ws!.columnCount; c++) vals[c - 1] = row.getCell(c).value;
  return vals;
});

// Clear data rows
while (ws.rowCount > 1) ws.spliceRows(2, 1);

for (const vals of keptValues) {
  ws.addRow(vals);
}

for (const r of d10) {
  const st = stockBySku.get(r.sku);
  const sourceCat = r.category;
  const slug = mapBclCategory(sourceCat) ?? mapBclCategory(r.category);
  if (!slug) {
    console.error(`No category mapping for ${r.sku} (${sourceCat})`);
    process.exit(1);
  }
  const catName = categories.find((c) => c.slug === slug)!.name;
  const unit = st?.unit || "piece";
  const sim = String(st?.simulationOnly ?? "False").toLowerCase() === "true";
  const row = ws.addRow([]);
  row.getCell(col("sku")).value = r.sku;
  row.getCell(col("name")).value = r.name;
  row.getCell(col("category")).value = catName;
  row.getCell(col("size")).value = sizeFor(unit);
  row.getCell(col("description")).value = sim ? IN_STORE_ONLY : "";
  row.getCell(col("price")).value = Number(r.price);
  row.getCell(col("image")).value = "";
  row.getCell(col("public")).value = sim ? no : yes;
  row.getCell(col("cannabisFlower")).value = no;
  row.getCell(col("sample")).value = no;
  row.getCell(col("staffPick")).value = no;
  row.getCell(col("staffNote")).value = "";
  row.getCell(col("bv")).value = Number(r.bv);
  row.getCell(col("pv")).value = Number(r.pv);
  row.getCell(col("memberCap")).value = Number(r.member_cap_pct);
  row.getCell(col("boCap")).value = Number(r.bo_cap_pct);
  row.getCell(col("simulationOnly")).value = sim ? yes : no;
}

// Data validation for category / yes-no columns
const list = (values: string[]) => ({ type: "list" as const, allowBlank: true, formulae: [`"${values.join(",")}"`] });
for (let r = 2; r <= Math.max(ws.rowCount, 200); r++) {
  ws.getCell(r, col("category")).dataValidation = list(categories.map((c) => c.name));
  for (const k of ["public", "cannabisFlower", "sample", "staffPick", "simulationOnly"] as const) {
    ws.getCell(r, col(k)).dataValidation = list([yes, no]);
  }
  ws.getCell(r, col("price")).numFmt = "#,##0.00";
}

// Refresh help sheet mapping notes
// Rebuild the help sheet from scratch (spliceRows can leave the old rows in place and duplicate them).
const oldHelp = wb.getWorksheet("วิธีกรอก");
if (oldHelp) wb.removeWorksheet(oldHelp.id);
const help = wb.addWorksheet("วิธีกรอก");
help.getColumn(1).width = 28;
help.getColumn(2).width = 100;
const helpRows: [string, string][] = [
  ["คอลัมน์", "ความหมาย"],
  [COLUMNS.sku, "รหัสสินค้าไม่ซ้ำกัน เช่น บาร์โค้ดบนสินค้า"],
  [COLUMNS.name, "ชื่อสินค้าตามที่ลูกค้าเห็น"],
  [COLUMNS.category, `เลือกจากรายการ: ${categories.map((c) => c.name).join(" / ")}`],
  [COLUMNS.size, "ขนาดหรือจำนวน เช่น 100 มล., 15 กรัม, 6 ม้วน"],
  [COLUMNS.description, "คำอธิบายสั้น 1 บรรทัด ระบุข้อเท็จจริงที่ตรวจสอบได้ ไม่อ้างสรรพคุณรักษาโรค"],
  [COLUMNS.price, "ราคาขายเป็นบาท ตัวเลขเท่านั้น"],
  [COLUMNS.image, "ชื่อไฟล์รูปสินค้าจริงในโฟลเดอร์ apps/storefront/public/products ใส่ได้หลายรูป คั่นด้วยจุลภาค เช่น soap-1.jpg, soap-2.jpg"],
  [COLUMNS.public, "ใช่ = ร้านยืนยันแล้วว่าแสดงบนเว็บไซต์ได้ / ไม่ = ขายหน้าร้านเท่านั้น"],
  [COLUMNS.cannabisFlower, "ใช่ = เป็นช่อดอกกัญชา ระบบจะไม่แสดงบนเว็บไซต์ไม่ว่ากรณีใด"],
  [COLUMNS.simulationOnly, "ใช่ = สินค้าจำลอง (ดอก BCL-FLW) ขายที่ POS ได้ ไม่อยู่บนเว็บ ไม่นับเครดิตสมาชิก"],
  [COLUMNS.bv, "Business Volume ต่อหน่วย จาก D10 (ไม่ลดตามส่วนลด)"],
  [COLUMNS.pv, "Point Value ต่อหน่วย จาก D10"],
  [COLUMNS.memberCap, "เพดานส่วนลดสมาชิก (%) ขั้น 0/5/10"],
  [COLUMNS.boCap, "เพดานส่วนลด BO (%) ขั้น 0/5/10/15"],
  [COLUMNS.staffPick, "ใช่ = ทีมงานใช้หรือแนะนำจริง จะแสดงในหัวข้อ “ทีมงานแนะนำ” หน้าแรก"],
  [COLUMNS.staffNote, "เหตุผลสั้น ๆ จากประสบการณ์จริงของทีมงาน ไม่อ้างสรรพคุณรักษาโรค"],
  [COLUMNS.sample, "ใช่ = ข้อมูลตัวอย่าง แสดงเฉพาะตอนพัฒนา ไม่แสดงบนเว็บจริง ลบแถวตัวอย่างได้เมื่อใส่สินค้าจริง"],
  ["—", "—"],
  ["การจับคู่หมวด BCL", "F&B/Beverages/Snacks→อาหารและเครื่องดื่ม; Accessories/Rolling papers/Herbal Inhaler/CBD/Herbal Balm→อุปกรณ์; Broccolli Merch→ของที่ระลึก; Flowers/Flower Strain→ดอกไม้"],
  ["สต็อกเริ่มต้น", "ไม่เก็บใน Excel — ใช้ npm run db:seed-bcl-stock หรือรับเข้าที่ POS จาก data/bcl-products.csv (คอลัมน์ stockQty)"],
];
helpRows.forEach((r, i) => {
  help!.addRow(r);
  if (i === 0) help!.getRow(1).font = { bold: true };
});

await wb.xlsx.writeFile(file);
console.log(`Updated ${file}: kept non-BCL rows, wrote ${d10.length} BCL SKUs`);
