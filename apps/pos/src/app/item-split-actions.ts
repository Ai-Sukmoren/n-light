"use server";

import { checkout, createItemSplit, db, ownSplitChild, openShiftFor, SaleError, SplitPlanError } from "@nlight/db";
import { requireStaff } from "@/lib/session";
import { priceLookup } from "@/lib/products";

export async function createItemSplitAction(id: string, lines: unknown, groups: unknown) {
  const user = await requireStaff();
  try {
    if (process.env.NLIGHT_REQUIRE_POS_SHIFT === "1" && !openShiftFor(db(),user.id)) return { ok:false as const, error:"กรุณาเปิดกะก่อนแยกบิล" };
    return { ok:true as const, id:createItemSplit(db(),{ staffId:user.id,id,lines,groups,priceOf:await priceLookup() }) };
  } catch (error) {
    return { ok:false as const,error:error instanceof SplitPlanError || error instanceof SaleError ? error.message : "สร้างแผนไม่ได้ ลองเปิดหน้าแยกบิลเพื่อตรวจสถานะก่อนลองใหม่" };
  }
}

export async function payItemSplitAction(input: {
  planId:string; ordinal:number; method:"cash"|"transfer"; cashSatang:number|null; confirmed:boolean;
}) {
  const user = await requireStaff();
  try {
    const child = ownSplitChild(db(),user.id,input.planId,input.ordinal);
    if (!child) return {ok:false as const,error:"ไม่พบบิลย่อยของบัญชีนี้"};
    if (child.receipt) return {ok:true as const,receipt:child.receipt};
    if (input.confirmed !== true || (input.method !== "cash" && input.method !== "transfer")) return {ok:false as const,error:"ตรวจและยืนยันว่าได้รับเงินสำหรับบิลนี้ก่อน"};
    if (input.method === "cash" && (!Number.isSafeInteger(input.cashSatang) || input.cashSatang! < child.total)) return {ok:false as const,error:"ยอดเงินสดที่รับต่ำกว่ายอดบิลย่อย"};
    const priceOf = await priceLookup();
    const r = checkout(db(),{
      idempotencyKey:child.key, itemSplitChild:{planId:input.planId}, cashier:{ id:user.id,role:user.role },
      lines:child.lines, priceOf:(sku)=>{const p=priceOf(sku);return p?.simulationOnly ? undefined : p;},
      expectedTotalSatang:child.total, requireOpenShift:process.env.NLIGHT_REQUIRE_POS_SHIFT === "1",
      payment:input.method === "cash" ? {method:"cash",cashReceivedSatang:input.cashSatang} : {method:"transfer"},
    });
    return {ok:true as const,receipt:r.receiptNo};
  } catch (error) {
    return {ok:false as const,error:error instanceof SaleError ? error.code === "price_changed"
      ? "ราคาเปลี่ยนไป ยังไม่ออกใบเสร็จ หยุดรับชำระเพิ่มและให้ผู้จัดการตรวจสอบ"
      : error.message : "ยังยืนยันผลไม่ได้ รีเฟรชสถานะก่อนรับเงินซ้ำ"};
  }
}
