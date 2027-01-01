"use server";

import { revalidatePath } from "next/cache";
import { addCrmContactLog, CrmError, db } from "@nlight/db";
import type { FormState } from "@/components/FormStatus";
import { requireStaff } from "@/lib/session";
import { crmLang, crmText } from "./i18n";

/** Manager-only: append a contact log entry. The note text is never logged or echoed back. */
export async function addContactLogAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireStaff("manager");
  const lang = crmLang(form.get("lang"));
  const t = crmText(lang);
  const memberId = Number(form.get("memberId"));
  try {
    const r = addCrmContactLog(db(), user, {
      memberId,
      contactType: String(form.get("contactType") ?? ""),
      channel: String(form.get("channel") ?? ""),
      outcome: String(form.get("outcome") ?? ""),
      note: String(form.get("note") ?? ""),
    });
    revalidatePath("/customers");
    revalidatePath(`/customers/${memberId}`);
    return { ok: true, message: r.doNotContact ? t.savedDnc : t.saved };
  } catch (e) {
    // Only CrmError messages reach the screen; anything else gets a generic message.
    if (!(e instanceof CrmError)) {
      return { ok: false, message: lang === "en" ? "Could not save the contact." : "บันทึกการติดต่อไม่สำเร็จ" };
    }
    const code = e.code;
    if (lang === "en") {
      const en: Record<string, string> = {
        forbidden: "Managers only.",
        no_member: "Member not found.",
        bad_type: "Choose a contact type.",
        bad_channel: "Choose a channel.",
        bad_outcome: "Choose an outcome.",
        note_too_long: "The note is longer than 200 characters.",
        no_marketing_consent: t.promoBlocked,
        do_not_contact: t.dncBlocked,
      };
      return { ok: false, message: en[code] ?? "Could not save the contact." };
    }
    return { ok: false, message: e.message };
  }
}
