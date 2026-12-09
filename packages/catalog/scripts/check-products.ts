// Checks data/products.xlsx and lists what the public website will show.
import { readProducts, publicProducts, productsFile } from "../src/catalog.ts";
import { formatBaht } from "../src/money.ts";

const { products, errors } = await readProducts();
console.log(`ไฟล์: ${productsFile()}`);
console.log(`อ่านได้ ${products.length} รายการ`);
for (const e of errors) console.log(`  ✗ ${e}`);
const live = publicProducts(products, { includeSamples: false });
console.log(`\nแสดงบนเว็บไซต์จริง ${live.length} รายการ:`);
for (const p of live) console.log(`  ${p.sku}  ${p.name}  ${p.size}  ${formatBaht(p.priceSatang)}`);
const hiddenSamples = products.filter((p) => p.sample).length;
if (hiddenSamples) console.log(`\n(ข้อมูลตัวอย่าง ${hiddenSamples} รายการ แสดงเฉพาะโหมดพัฒนา)`);
process.exit(errors.length ? 1 : 0);
