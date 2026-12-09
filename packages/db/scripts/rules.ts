// Membership rules are approved by the owner only. Until one exists, member credit is recorded
// as "awaiting rules" with no amount.
//   npm run rules -- list
//   npm run rules -- approve <ชื่อเวอร์ชัน> <อัตรา basis points> <มีผลตั้งแต่ YYYY-MM-DD> "<ผู้อนุมัติ>" ["หมายเหตุ"]
//   (basis points: 100 = 1% of the net line amount after discounts and returns)
import { db } from "../src/connection.ts";
import { approveRule, listRules } from "../src/credits.ts";

const [cmd, ...a] = process.argv.slice(2);
if (cmd === "approve") {
  const [label, rate, from, by, notes] = a;
  try {
    approveRule(db(), { label, rateBp: Number(rate), effectiveFrom: from, approvedBy: by ?? "", notes });
    console.log(`อนุมัติกติกา ${label} แล้ว`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
} else if (cmd === "list" || !cmd) {
  const rules = listRules(db());
  if (rules.length === 0) console.log("ยังไม่มีกติกาสมาชิกที่เจ้าของอนุมัติ: ระบบบันทึกยอดขายของสมาชิกไว้ แต่ยังไม่คำนวณเครดิต");
  for (const r of rules) console.log(`${r.version_label}\t${r.status}\t${r.rate_bp / 100}%\tมีผล ${r.effective_from}\tอนุมัติโดย ${r.approved_by}`);
} else {
  console.error("คำสั่ง: list | approve");
  process.exit(1);
}
