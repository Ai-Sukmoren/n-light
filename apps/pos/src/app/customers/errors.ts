import { CrmError } from "@nlight/db";

/**
 * Message shown to the manager when a CRM page cannot load. Only CrmError messages are shown
 * (translated for English); any other error gets a generic message so internal details never reach the UI.
 */
export function crmLoadErrorMessage(e: unknown, lang: "th" | "en"): string {
  if (e instanceof CrmError) {
    if (lang !== "en") return e.message;
    const en: Record<string, string> = {
      forbidden: "Managers only.",
      no_staff: "The signed-in staff account could not be identified, so customer data is not shown.",
      missing_cutoff:
        "NLIGHT_CRM_SINCE is not set, so customer history is disabled. Set it to the first day of real bills, e.g. 2027-03-01.",
      bad_cutoff: "NLIGHT_CRM_SINCE is not a valid date. Use 2027-03-01 or 2027-03-01T00:00:00+07:00.",
      audit_failed: "The access log could not be written, so customer data is not shown. Try again or contact the administrator.",
    };
    return en[e.code] ?? "Customer history could not be loaded.";
  }
  return lang === "en" ? "Customer history could not be loaded." : "โหลดหน้าประวัติลูกค้าไม่สำเร็จ กรุณาลองใหม่";
}
