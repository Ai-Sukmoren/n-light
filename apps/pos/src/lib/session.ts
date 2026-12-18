import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, staffFromSession, type Role, type StaffUser } from "@nlight/db";

import { staffPinKey } from "./staffPin";

export const STAFF_COOKIE = "nlight_staff";

export async function currentStaff(): Promise<StaffUser | null> {
  return staffFromSession(db(), (await cookies()).get(STAFF_COOKIE)?.value, Boolean(staffPinKey()));
}

/** Every POS page and action calls this: no session → sign-in page; wrong role → refused. */
export async function requireStaff(role?: Role): Promise<StaffUser> {
  const user = await currentStaff();
  if (!user) redirect("/login");
  if (role === "manager" && user.role !== "manager") redirect("/?denied=1");
  return user;
}
