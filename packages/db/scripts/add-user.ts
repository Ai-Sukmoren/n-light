// npm run user:add -- <username> "<ชื่อที่แสดง>" <cashier|manager>
// The password is asked for on the terminal (or read from the first line of piped input).
import { createInterface } from "node:readline/promises";
import { db } from "../src/connection.ts";
import { upsertStaffUser, type Role } from "../src/staff.ts";

const [username, displayName, role] = process.argv.slice(2);
if (!username || !displayName || (role !== "cashier" && role !== "manager")) {
  console.error('ใช้: npm run user:add -- <username> "<ชื่อที่แสดง>" <cashier|manager>');
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const password = (await rl.question("รหัสผ่าน (อย่างน้อย 8 ตัวอักษร): ")).trim();
rl.close();
try {
  upsertStaffUser(db(), { username, displayName, role: role as Role, password });
  console.log(`บันทึกผู้ใช้ ${username} (${role}) แล้ว`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
