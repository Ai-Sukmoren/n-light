"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createCollection, db, memberLogin, memberLogout, saveCollection } from "@nlight/db/public";
import { getPublicCatalog } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { cookiePath, MEMBER_COOKIE, requireMember } from "@/lib/member";

/** The typed member code is returned with the error, so the form keeps it after a failed attempt. */
export type MemberLoginState = { error: string; code: string } | null;

export async function memberLoginAction(_: MemberLoginState, form: FormData): Promise<MemberLoginState> {
  const code = String(form.get("code") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const rememberMe = form.get("remember") === "on";
  const M = (await getT()).t.member;
  if (!code || !password) return { error: M.errEmpty, code };
  const r = memberLogin(db(), code, password, { rememberMe });
  if (!r.ok) {
    return { code, error: r.reason === "locked" ? M.errLocked : M.errWrong };
  }
  const cookieOpts = r.rememberMe
    ? { httpOnly: true, secure: true, sameSite: "lax" as const, path: cookiePath, maxAge: r.ttlSeconds }
    : { httpOnly: true, secure: true, sameSite: "lax" as const, path: cookiePath };
  (await cookies()).set(MEMBER_COOKIE, r.token, cookieOpts);
  redirect("/member");
}

export async function memberLogoutAction() {
  const jar = await cookies();
  memberLogout(db(), jar.get(MEMBER_COOKIE)?.value);
  jar.delete({ name: MEMBER_COOKIE, path: cookiePath });
  redirect("/member/login");
}

export async function createCollectionAction(form: FormData) {
  const m = await requireMember();
  const id = createCollection(db(), m.id, String(form.get("title") ?? "") || (await getT()).t.member.defaultTitle);
  redirect(`/member/collections/${id}`);
}

export async function saveCollectionAction(_: string | null, form: FormData): Promise<string | null> {
  const m = await requireMember();
  const id = Number(form.get("id"));
  const status = form.get("status") === "published" ? "published" : "draft";
  // Only products currently on the public site may be shared (never in-store-only items or cannabis flowers).
  const allowed = new Set((await getPublicCatalog()).map((p) => p.sku));
  try {
    saveCollection(db(), m.id, id, {
      title: String(form.get("title") ?? ""),
      intro: String(form.get("intro") ?? ""),
      skus: form.getAll("sku").map(String),
      status,
    }, allowed);
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath(`/member/collections/${id}`);
  const M = (await getT()).t.member;
  return status === "published" ? M.savedPublished : M.savedDraft;
}
