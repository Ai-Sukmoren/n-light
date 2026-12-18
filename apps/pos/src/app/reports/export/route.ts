import ExcelJS from "exceljs";
import { bangkokDay, db, todayInBangkok } from "@nlight/db";
import { currentStaff } from "@/lib/session";

/** Excel export of one day's sale lines and returns, for the owner's bookkeeping. Managers only. */
export async function GET(req: Request) {
  const user = await currentStaff();
  if (!user || user.role !== "manager") return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams.get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : todayInBangkok();
  const { from, to } = bangkokDay(date);
  const conn = db();

  const wb = new ExcelJS.Workbook();
  const sales = wb.addWorksheet("ขาย");
  sales.columns = [
    { header: "เลขที่ใบเสร็จ", key: "receipt", width: 14 }, { header: "เวลา", key: "time", width: 20 },
    { header: "รหัสสินค้า", key: "sku", width: 14 }, { header: "ชื่อสินค้า", key: "name", width: 28 },
    { header: "จำนวน", key: "qty", width: 8 }, { header: "ราคาต่อหน่วย", key: "unit", width: 12 },
    { header: "ส่วนลด", key: "disc", width: 10 }, { header: "รวม", key: "total", width: 12 },
    { header: "ชำระโดย", key: "pay", width: 10 }, { header: "พนักงาน", key: "cashier", width: 14 },
    { header: "สมาชิกผู้แนะนำ", key: "seller", width: 14 },
  ];
  for (const r of conn.prepare(
    `SELECT s.receipt_no, s.created_at, l.sku, l.name, l.qty, l.unit_price_satang, l.discount_satang, l.line_total_satang,
            CASE WHEN s.split_transfer_satang IS NOT NULL THEN 'split' ELSE s.payment_method END AS payment_method, u.display_name AS cashier, m.member_code AS seller
     FROM sale_lines l JOIN sales s ON s.id = l.sale_id JOIN users u ON u.id = s.cashier_user_id
     LEFT JOIN members m ON m.id = s.selling_member_id WHERE s.created_at >= ? AND s.created_at < ? ORDER BY s.id, l.line_no`,
  ).all(from, to) as Record<string, string | number | null>[]) {
    sales.addRow({
      receipt: r.receipt_no, time: new Date(String(r.created_at)).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }),
      sku: r.sku, name: r.name, qty: Number(r.qty) / 100, unit: Number(r.unit_price_satang) / 100, disc: Number(r.discount_satang) / 100,
      total: Number(r.line_total_satang) / 100, pay: r.payment_method === "card" ? "บัตรเครดิต" : r.payment_method === "split" ? "เงินสด + โอน" : r.payment_method === "cash" ? "เงินสด" : "โอน", cashier: r.cashier, seller: r.seller ?? "",
    });
  }
  const rets = wb.addWorksheet("คืนสินค้า");
  rets.columns = [
    { header: "เลขที่คืน", key: "no", width: 12 }, { header: "อ้างอิงใบเสร็จ", key: "receipt", width: 14 },
    { header: "เวลา", key: "time", width: 20 }, { header: "รหัสสินค้า", key: "sku", width: 14 },
    { header: "จำนวน", key: "qty", width: 8 }, { header: "คืนเงิน", key: "refund", width: 12 },
    { header: "เข้าสต็อก", key: "restock", width: 10 }, { header: "ผู้รับคืน", key: "by", width: 14 }, { header: "เหตุผล", key: "reason", width: 24 },
  ];
  for (const r of conn.prepare(
    `SELECT r.return_no, s.receipt_no, r.created_at, l.sku, rl.qty, rl.refund_satang, rl.restock, u.display_name AS by_name, r.reason
     FROM return_lines rl JOIN returns r ON r.id = rl.return_id JOIN sale_lines l ON l.id = rl.sale_line_id
     JOIN sales s ON s.id = r.sale_id JOIN users u ON u.id = r.handled_by_user_id
     WHERE r.created_at >= ? AND r.created_at < ? ORDER BY r.id`,
  ).all(from, to) as Record<string, string | number>[]) {
    rets.addRow({
      no: r.return_no, receipt: r.receipt_no, time: new Date(String(r.created_at)).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }),
      sku: r.sku, qty: Number(r.qty) / 100, refund: Number(r.refund_satang) / 100, restock: r.restock ? "ใช่" : "ไม่", by: r.by_name, reason: r.reason,
    });
  }
  for (const ws of [sales, rets]) ws.getRow(1).font = { bold: true };

  const body = Buffer.from(await wb.xlsx.writeBuffer());
  return new Response(body, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="nlight-sales-${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
