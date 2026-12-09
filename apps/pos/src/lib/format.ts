export { formatBaht } from "@nlight/catalog/money";

/** "2570-01-15 14:05" style Thai date-time in Bangkok time, Buddhist year. */
export function thaiDateTime(iso: string) {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

export function thaiDate(ymd: string) {
  return new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "long" }).format(new Date(`${ymd}T12:00:00+07:00`));
}

