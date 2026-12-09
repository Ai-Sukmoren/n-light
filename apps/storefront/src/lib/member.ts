import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, memberFromSession, type SessionMember } from "@nlight/db/public";

export const MEMBER_COOKIE = "nlight_member";
export const cookiePath = process.env.NEXT_PUBLIC_BASE_PATH || "/";

export async function currentMember(): Promise<SessionMember | null> {
  const token = (await cookies()).get(MEMBER_COOKIE)?.value;
  if (!token) return null;
  return memberFromSession(db(), token);
}

/** Every member page and action calls this. The member id always comes from the session, never the request. */
export async function requireMember(): Promise<SessionMember> {
  const m = await currentMember();
  if (!m) redirect("/member/login");
  return m;
}
