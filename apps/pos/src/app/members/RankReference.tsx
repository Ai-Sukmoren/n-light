import { memberRankReference } from "@nlight/comp";

const number = new Intl.NumberFormat("th-TH");
const pct = (n: number) => n === 0 ? "—" : n + "%";

export function RankReference() {
  return (
    <section aria-labelledby="rank-reference" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-forest/10">
      <header>
        <h2 id="rank-reference" className="text-lg font-bold text-forest">เกณฑ์ยศสมาชิก N-Light</h2>
        <p className="text-sm text-ink/70">อ้างอิงสเปกค่าตอบแทน v2.1.3 · cdc6123</p>
        <p className="mt-2 text-sm">ใช้ดูเกณฑ์เท่านั้น ยังไม่ได้กำหนดยศให้บัญชีลูกค้า หรือเปลี่ยนส่วนลดและการจ่ายคอมมิชชัน</p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <caption className="sr-only">เกณฑ์ยศและอัตรา Differential ตั้งแต่ Nigredo 0 ถึง Rubedo 3</caption>
          <thead><tr className="bg-forest/5">{["ยศ", "PPV", "GBV", "RR ขั้นต่ำ", "ARC ขั้นต่ำ", "ขาละไม่เกิน", "ขาที่ต้องผ่าน", "D%"].map(x => <th scope="col" className="p-2" key={x}>{x}</th>)}</tr></thead>
          <tbody>
            {memberRankReference.map(x => (
              <tr className="border-t border-forest/10" key={x.label}>
                <th scope="row" className="whitespace-nowrap p-2">{x.label}</th>
                <td className="p-2">{number.format(x.ppv)}</td><td className="p-2">{number.format(x.gbv)}</td>
                <td className="p-2">{pct(x.rr)}</td><td className="p-2">{x.arc}</td>
                <td className="p-2">{pct(x.legCap)}</td>
                <td className="p-2">{x.minimumLegRank ? x.qualifyingLegs + " ขา ≥ " + x.minimumLegRank : "—"}</td>
                <td className="p-2">{pct(x.differentialPct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink/70">PPV = PV ส่วนตัวต่อเดือน · GBV = BV ทั้งสาย · RR = สัดส่วน BV จากลูกค้า · ARC = จำนวนลูกค้า active · D% = อัตรา Differential ไม่ใช่ส่วนลดหน้าร้าน</p>
      <div className="rounded-xl bg-forest/5 p-3 text-sm">
        <h3 className="font-bold text-forest">Aurum · PPV ขั้นต่ำ 400</h3>
        <ul className="mt-2 space-y-2">
          <li><strong>Aurum I:</strong> Rubedo 3 อย่างน้อย 3 จาก 12 เดือน · ตำแหน่งเท่านั้น ไม่เพิ่ม D%</li>
          <li><strong>Aurum II:</strong> Rubedo 3 อย่างน้อย 6 จาก 12 เดือน ติดกันอย่างน้อย 3 เดือน และยังเป็น Rubedo 3 ในเดือนนี้ · น้ำหนัก Leadership 1.00</li>
          <li><strong>Aurum III:</strong> ทาง A ใช้ GBV หลังหักสาย Aurum II ขึ้นไป (เกณฑ์ 120,000 ยังไม่สรุป) หรือทาง B มีอย่างน้อย 2 ขาผ่านเกณฑ์ต่อเนื่องอย่างน้อย 6 เดือน · น้ำหนัก 1.25 หรือ 1.50 หากผ่านทั้งสองทาง</li>
        </ul>
      </div>
    </section>
  );
}
