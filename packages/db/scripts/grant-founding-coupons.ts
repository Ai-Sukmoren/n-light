// npm run coupons:grant-founding -w @nlight/db -- <member code> [<member code> ...]
// Gives each listed member their 4 Founding Annual Pass Wave 1 coupons (฿250 each). Safe to run again.
import { db } from "../src/connection.ts";
import { grantFoundingWave1Coupons } from "../src/coupons.ts";

const codes = process.argv.slice(2).filter((c) => c.trim());
if (codes.length === 0) {
  console.error("ใช้: npm run coupons:grant-founding -w @nlight/db -- <รหัสสมาชิก> [...]");
  process.exit(1);
}
let failed = false;
for (const code of codes) {
  try {
    const r = grantFoundingWave1Coupons(db(), code);
    const available = r.coupons.filter((c) => c.status === "AVAILABLE").length;
    console.log(`${code}: ออกคูปองใหม่ ${r.granted} ใบ · คงเหลือใช้ได้ ${available} ใบ`);
  } catch (e) {
    failed = true;
    console.error(`${code}: ${(e as Error).message}`);
  }
}
process.exit(failed ? 1 : 0);
