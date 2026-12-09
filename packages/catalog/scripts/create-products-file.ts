// Creates data/products.xlsx with the right columns, drop-down lists and sample rows.
// Never overwrites an existing file, so the owner's data is safe.
import ExcelJS from "exceljs";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { COLUMNS, SHEET, productsFile } from "../src/catalog.ts";
import { categories } from "../src/categories.ts";

const file = productsFile();
if (existsSync(file)) {
  console.log(`มีไฟล์อยู่แล้ว ไม่เขียนทับ: ${file}`);
  process.exit(0);
}

const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet(SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
ws.columns = [
  { header: COLUMNS.sku, width: 14 },
  { header: COLUMNS.name, width: 34 },
  { header: COLUMNS.category, width: 20 },
  { header: COLUMNS.size, width: 18 },
  { header: COLUMNS.description, width: 40 },
  { header: COLUMNS.price, width: 12 },
  { header: COLUMNS.image, width: 20 },
  { header: COLUMNS.public, width: 12 },
  { header: COLUMNS.cannabisFlower, width: 12 },
  { header: COLUMNS.sample, width: 14 },
  { header: COLUMNS.staffPick, width: 14 },
  { header: COLUMNS.staffNote, width: 40 },
  { header: COLUMNS.bv, width: 8 },
  { header: COLUMNS.pv, width: 8 },
  { header: COLUMNS.memberCap, width: 16 },
  { header: COLUMNS.boCap, width: 14 },
  { header: COLUMNS.simulationOnly, width: 14 },
];
ws.getRow(1).font = { bold: true };
ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2ECDC" } };

const yes = "ใช่", no = "ไม่";
const samples = [
  ["SAMPLE-H001", "ชาตะไคร้ใบเตย", "ผลิตภัณฑ์สมุนไพร", "20 ซอง x 2 กรัม", "ชาสมุนไพรชนิดซอง ชงกับน้ำร้อน", 89],
  ["SAMPLE-H002", "ยาหม่องสมุนไพร", "ผลิตภัณฑ์สมุนไพร", "15 กรัม", "บรรจุตลับ พกพาสะดวก", 59],
  ["SAMPLE-H003", "น้ำมันนวดไพล", "ผลิตภัณฑ์สมุนไพร", "100 มล.", "น้ำมันสำหรับนวดตัว ขวดฝาปั๊ม", 159],
  ["SAMPLE-S001", "สบู่ขมิ้น", "ดูแลผิว", "100 กรัม", "สบู่ก้อนสำหรับผิวกาย", 65],
  ["SAMPLE-S002", "โลชั่นว่านหางจระเข้", "ดูแลผิว", "200 มล.", "โลชั่นบำรุงผิวกาย เนื้อบางเบา", 189],
  ["SAMPLE-E001", "น้ำยาล้างจานกลิ่นมะกรูด", "ของใช้ประจำวัน", "500 มล.", "ขวดปั๊ม ใช้ล้างจานและภาชนะ", 79],
  ["SAMPLE-E002", "ทิชชูม้วน", "ของใช้ประจำวัน", "6 ม้วน", "กระดาษชำระหนา 2 ชั้น", 95],
];
for (const s of samples) ws.addRow([...s, "", yes, no, yes, no, "", 0, 0, 0, 0, no]);
// A sample sold in-store only: shows how "แสดงบนเว็บ = ไม่" keeps an item off the website.
ws.addRow(["SAMPLE-X001", "สินค้าเฉพาะหน้าร้าน", "ผลิตภัณฑ์สมุนไพร", "1 ชิ้น", "ไม่แสดงบนเว็บไซต์", 100, "", no, no, yes, no, "", 0, 0, 0, 0, no]);

const list = (values: string[]) => ({ type: "list" as const, allowBlank: true, formulae: [`"${values.join(",")}"`] });
const colOf = (key: keyof typeof COLUMNS) => (Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).indexOf(key) + 1;
for (let r = 2; r <= 1000; r++) {
  ws.getCell(r, colOf("category")).dataValidation = list(categories.map((c) => c.name));
  for (const k of ["public", "cannabisFlower", "sample", "staffPick", "simulationOnly"] as const) {
    ws.getCell(r, colOf(k)).dataValidation = list([yes, no]);
  }
  ws.getCell(r, colOf("price")).numFmt = "#,##0.00";
}

const help = wb.addWorksheet("วิธีกรอก");
help.getColumn(1).width = 28;
help.getColumn(2).width = 90;
[
  ["คอลัมน์", "ความหมาย"],
  [COLUMNS.sku, "รหัสสินค้าไม่ซ้ำกัน เช่น บาร์โค้ดบนสินค้า"],
  [COLUMNS.name, "ชื่อสินค้าตามที่ลูกค้าเห็น"],
  [COLUMNS.category, `เลือกจากรายการ: ${categories.map((c) => c.name).join(" / ")}`],
  [COLUMNS.size, "ขนาดหรือจำนวน เช่น 100 มล., 15 กรัม, 6 ม้วน, กรัม"],
  [COLUMNS.description, "คำอธิบายสั้น 1 บรรทัด ระบุข้อเท็จจริงที่ตรวจสอบได้ ไม่อ้างสรรพคุณรักษาโรค"],
  [COLUMNS.price, "ราคาขายเป็นบาท ตัวเลขเท่านั้น"],
  [COLUMNS.image, "ชื่อไฟล์รูปสินค้าจริงที่วางไว้ในโฟลเดอร์ apps/storefront/public/products ใส่ได้หลายรูป คั่นด้วยจุลภาค เช่น soap-1.jpg, soap-2.jpg"],
  [COLUMNS.public, "ใช่ = ร้านยืนยันแล้วว่าแสดงบนเว็บไซต์ได้ / ไม่ = ขายหน้าร้านเท่านั้น"],
  [COLUMNS.cannabisFlower, "ใช่ = เป็นช่อดอกกัญชา ระบบจะไม่แสดงบนเว็บไซต์ไม่ว่ากรณีใด"],
  [COLUMNS.simulationOnly, "ใช่ = สินค้าจำลอง ขายที่ POS ได้ ไม่อยู่บนเว็บ ไม่นับเครดิตสมาชิก"],
  [COLUMNS.bv, "Business Volume ต่อหน่วย (ไม่ลดตามส่วนลด)"],
  [COLUMNS.pv, "Point Value ต่อหน่วย"],
  [COLUMNS.memberCap, "เพดานส่วนลดสมาชิก (%)"],
  [COLUMNS.boCap, "เพดานส่วนลด BO (%)"],
  [COLUMNS.staffPick, "ใช่ = ทีมงานใช้หรือแนะนำจริง จะแสดงในหัวข้อ “ทีมงานแนะนำ” หน้าแรก"],
  [COLUMNS.staffNote, "เหตุผลสั้น ๆ จากทีมงาน เช่น “พีทใช้ทุกวันหลังเลิกงาน” เขียนจากประสบการณ์จริง ไม่อ้างสรรพคุณรักษาโรค"],
  [COLUMNS.sample, "ใช่ = ข้อมูลตัวอย่าง แสดงเฉพาะตอนพัฒนา ไม่แสดงบนเว็บจริง ลบแถวตัวอย่างได้เมื่อใส่สินค้าจริง"],
].forEach((r, i) => {
  help.addRow(r);
  if (i === 0) help.getRow(1).font = { bold: true };
});

mkdirSync(path.dirname(file), { recursive: true });
await wb.xlsx.writeFile(file);
console.log(`สร้างไฟล์สินค้าแล้ว: ${file}`);
