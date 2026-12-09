const fmt = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatBaht(satang: number) {
  return `${fmt.format(satang / 100)} บาท`;
}
