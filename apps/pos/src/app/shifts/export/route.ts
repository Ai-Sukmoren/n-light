import { db, getShiftById, shiftHistory, shiftSummaryCsv, todayInBangkok } from "@nlight/db";
import { currentStaff } from "@/lib/session";

/**
 * CSV export of shift-close summaries for monthly accounting (Walter).
 * UTF-8 BOM encoded so Excel / Google Sheets displays Thai headers cleanly.
 */
export async function GET(req: Request) {
  const user = await currentStaff();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const conn = db();
  const idParam = new URL(req.url).searchParams.get("id");

  let shifts;
  let filename: string;
  if (idParam) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) return new Response("Bad shift id", { status: 400 });
    const shift = getShiftById(conn, id);
    if (!shift) return new Response("Not found", { status: 404 });
    if (user.role !== "manager" && shift.user_id !== user.id) return new Response("Forbidden", { status: 403 });
    shifts = [shift];
    filename = `nlight-shift-${shift.id}.csv`;
  } else {
    shifts = shiftHistory(conn, user.role === "manager" ? undefined : user.id);
    filename = `nlight-shifts-${todayInBangkok()}.csv`;
  }

  const csv = shiftSummaryCsv(conn, shifts);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
