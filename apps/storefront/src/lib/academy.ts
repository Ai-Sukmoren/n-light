import { compV216RankReference } from "./comp-display-v216";
import type { Lang } from "./i18n/shared";

/**
 * N-Light Academy copy (Thai and English). Teaching text only: nothing here reads or changes a member's
 * sales, credit, rank or payout. Numeric rank gates are never written here; they come from
 * memberRankReference in @nlight/comp so the Academy and the POS show the same table.
 * Displayed D% uses the Comp Plan v2.1.6 display rates (see comp-display-v216.ts).
 */

export type Lesson = { id: string; stage: string; title: string; summary: string; points: string[] };
export type Question = { id: string; prompt: string; choices: string[]; answer: number; explain: string };

export type RankCardCopy = {
  heading: string;
  intro: string;
  state: string;
  stateNote: string;
  pick: string;
  from: string;
  to: string;
  entry: string;
  gate: string;
  none: string;
  changed: string;
  gates: { ppv: string; gbv: string; rr: string; arc: string; legCap: string; legs: string; d: string };
  dNote: string;
  aurumTitle: string;
  aurumNote: string;
};

export type AcademyCopy = {
  title: string;
  eyebrow: string;
  intro: string;
  back: string;
  nav: { lessons: string; practice: string; ranks: string };
  lessonsTitle: string;
  lessons: Lesson[];
  practiceTitle: string;
  practiceIntro: string;
  practiceNote: string;
  questions: Question[];
  correct: string;
  incorrect: string;
  score: string;
  reset: string;
  rank: RankCardCopy;
  homeCard: { title: string; body: string; cta: string };
};

const th: AcademyCopy = {
  title: "N-Light Academy",
  eyebrow: "ห้องเรียนสมาชิก",
  intro: "บทเรียนสั้นสำหรับอ่านหน้าสมาชิกให้ถูก ฝึกตอบคำถาม และดูเกณฑ์ยศอ้างอิง เหมือนการกลั่นทีละขั้น จากความเข้าใจพื้นฐานไปสู่การทำงานจริง",
  back: "← กลับหน้าสมาชิก",
  nav: { lessons: "บทเรียน", practice: "แบบฝึก", ranks: "เกณฑ์ยศอ้างอิง" },
  lessonsTitle: "คลังความรู้",
  lessons: [
    {
      id: "read-statement",
      stage: "ขั้นที่ 1 · แยกธาตุ",
      title: "อ่านยอดขาย การคืนสินค้า และ PV / BV",
      summary: "ทุกบรรทัดในตารางรายการมาจากใบเสร็จจริงที่ร้านบันทึก",
      points: [
        "หนึ่งแถวคือหนึ่งบรรทัดในใบเสร็จ มีเลขใบเสร็จ สินค้า จำนวน ยอด และ PV / BV",
        "เมื่อมีการคืนสินค้า ระบบไม่ลบแถวเดิม แต่เพิ่มแถวติดลบที่อ้างอิงใบเสร็จเดิม ยอดสุทธิ PV และ BV จึงลดลงตามจริง",
        "PV ใช้วัดยอดส่วนตัวเทียบกับเกณฑ์ BV ใช้รวมยอดทั้งสายและใช้คำนวณ ทั้งสองค่ามาจากสินค้าแต่ละชิ้น ดูได้ที่หน้า “ราคาและ PV / BV”",
        "รอบธุรกิจเริ่มวันที่ 26 ถึงวันที่ 25 ตามเวลาไทย ประวัติในหน้าสมาชิกไม่ใช่รายงานปิดรอบ",
      ],
    },
    {
      id: "retail-vs-signup",
      stage: "ขั้นที่ 2 · ชำระล้าง",
      title: "ยอดขายปลีกที่ยืนยันแล้ว ต่างจากการสมัครสมาชิก",
      summary: "สิ่งที่นับคือสินค้าที่ลูกค้าซื้อจริง ไม่ใช่จำนวนคนที่สมัคร",
      points: [
        "การสมัครสมาชิกหรือการแนะนำผู้สมัครใหม่ ไม่สร้างเครดิต และไม่เพิ่ม PV / BV",
        "ยอดจะนับเมื่อมีการขายจริงที่หน้าร้าน และพนักงานบันทึกคุณเป็นสมาชิกผู้ขายในบรรทัดนั้น",
        "RR (สัดส่วนยอดจากลูกค้า) และ ARC (จำนวนลูกค้าที่ซื้อจริงในรอบ) มีไว้เพื่อให้ยศสะท้อนการขายให้ลูกค้าจริง ไม่ใช่การซื้อเองหรือการชวนสมัคร",
        "สินค้าที่ถูกคืนจะถูกหักออก ยอดที่ยั่งยืนจึงมาจากลูกค้าที่พอใจและใช้สินค้าจริง",
      ],
    },
    {
      id: "read-criteria",
      stage: "ขั้นที่ 3 · ส่องประกาย",
      title: "อ่านเกณฑ์ยศ และแยกเครดิตที่คำนวณออกจากเงินที่จ่ายจริง",
      summary: "เกณฑ์คือเงื่อนไขที่ต้องผ่านทุกข้อในรอบเดียวกัน และยศจะรู้ผลหลังปิดรอบเท่านั้น",
      points: [
        "แต่ละยศมีหลายเงื่อนไข เช่น PPV, GBV, RR, ARC และบางยศต้องมีขาที่ผ่านยศขั้นต่ำ ต้องผ่านครบทุกข้อ ไม่ใช่ข้อใดข้อหนึ่ง",
        "D% คืออัตราที่ใช้คำนวณเครดิต Differential ไม่ใช่ส่วนลดหน้าร้าน และไม่ใช่เงินที่รับประกันว่าจะได้",
        "เครดิตที่คำนวณเป็นยอดในบัญชี การโอนเงินจริงต้องดูจากสถานะการจ่ายที่ยืนยันแยกต่างหาก",
        "สถานะรอกติกาหมายถึงรายการนั้นถูกบันทึกไว้ แต่ยังไม่ได้คำนวณเป็นเงิน",
      ],
    },
  ],
  practiceTitle: "แบบฝึกหัด",
  practiceIntro: "เลือกคำตอบเพื่อดูคำอธิบายทันที",
  practiceNote: "แบบฝึกนี้ไม่บันทึกคะแนน และไม่มีผลกับเครดิต ยศ หรือการจ่ายเงินใด ๆ",
  questions: [
    {
      id: "q-return",
      prompt: "ลูกค้าคืนสินค้าหนึ่งชิ้นจากใบเสร็จที่คุณเป็นผู้ขาย ตารางรายการจะเปลี่ยนอย่างไร",
      choices: ["แถวเดิมหายไปจากตาราง", "มีแถวติดลบเพิ่มขึ้น อ้างอิงใบเสร็จเดิม", "ไม่มีอะไรเปลี่ยน เพราะขายไปแล้ว"],
      answer: 1,
      explain: "ระบบเก็บประวัติครบ จึงเพิ่มแถวคืนสินค้าที่ติดลบและอ้างอิงบรรทัดเดิม ยอดสุทธิ PV และ BV ลดลงตามจริง",
    },
    {
      id: "q-signup",
      prompt: "คุณแนะนำเพื่อน 3 คนให้สมัครสมาชิก แต่ยังไม่มีใครซื้อสินค้า เครดิตของคุณเพิ่มเท่าไร",
      choices: ["ไม่เพิ่ม เพราะการสมัครไม่สร้างเครดิต","เพิ่มตามจำนวนคนที่สมัคร","เพิ่มเมื่อครบ 3 คน"],
      answer: 0,
      explain: "การสมัครหรือการแนะนำไม่สร้างเครดิต ยอดเกิดจากการขายสินค้าจริงที่บันทึกในใบเสร็จเท่านั้น",
    },
    {
      id: "q-pv-bv",
      prompt: "ค่าใดใช้รวมยอดทั้งสายเพื่อเทียบกับเกณฑ์ GBV",
      choices: ["PV", "BV", "ราคาขายเป็นบาท"],
      answer: 1,
      explain: "GBV คือ BV รวมทั้งสาย ส่วน PPV ใช้ PV ส่วนตัว ทั้งสองค่ากำหนดไว้กับสินค้าแต่ละชิ้น",
    },
    {
      id: "q-all-gates",
      prompt: "สมาชิกมี GBV ถึงเกณฑ์ของยศเป้าหมาย แต่ RR ต่ำกว่าเกณฑ์ ผ่านยศนั้นหรือไม่",
      choices: ["ผ่าน เพราะ GBV สำคัญที่สุด","ผ่านครึ่งหนึ่ง","ยังไม่ผ่าน ต้องผ่านทุกเงื่อนไขในรอบเดียวกัน"],
      answer: 2,
      explain: "เกณฑ์ยศต้องผ่านครบทุกข้อในรอบเดียวกัน และผลจะรู้หลังปิดรอบเท่านั้น",
    },
    {
      id: "q-credit-payout",
      prompt: "หน้าสมาชิกแสดงเครดิตที่คำนวณแล้ว 500 บาท ข้อใดถูกต้อง",
      choices: ["เป็นยอดในบัญชีตามกติกา ยังต้องผ่านการปิดรอบและการตรวจก่อนจ่ายจริง","ร้านโอนเงิน 500 บาทให้แล้ว","ใช้เป็นส่วนลดหน้าร้านได้ทันที"],
      answer: 0,
      explain: "เครดิตที่คำนวณยังไม่ใช่เงินที่โอนแล้ว ให้ตรวจสถานะการจ่ายที่ยืนยันแยกต่างหาก",
    },
  ],
  correct: "ถูกต้อง",
  incorrect: "ยังไม่ถูก",
  score: "ตอบถูก",
  reset: "เริ่มใหม่",
  rank: {
    heading: "เกณฑ์ขั้นถัดไป",
    intro: "เลือกยศเป้าหมายเพื่อดูเงื่อนไขของยศนั้น เทียบกับยศก่อนหน้า",
    state: "เกณฑ์อ้างอิง / ไม่ใช่ผลยศของคุณ",
    stateNote: "ตัวเลขมาจากตารางอ้างอิงยศที่ร้านอนุมัติ ชุดเดียวกับที่ใช้ใน POS การ์ดนี้ไม่ได้คำนวณยศหรือยอดของคุณ และไม่ได้บอกว่าคุณอยู่ยศใด",
    pick: "ยศเป้าหมาย",
    from: "ยศก่อนหน้า",
    to: "ยศเป้าหมาย",
    entry: "ขั้นเริ่มต้น",
    gate: "เงื่อนไข",
    none: "—",
    changed: "เปลี่ยนจากยศก่อนหน้า",
    gates: {
      ppv: "PPV (PV ส่วนตัวต่อรอบ)",
      gbv: "GBV (BV ทั้งสาย)",
      rr: "RR ขั้นต่ำ (สัดส่วนยอดจากลูกค้า)",
      arc: "ARC ขั้นต่ำ (ลูกค้าที่ซื้อจริง)",
      legCap: "ขาเดียวนับได้ไม่เกิน (% ของเกณฑ์ GBV)",
      legs: "ขาที่ต้องผ่าน",
      d: "อัตรา Differential (D%)",
    },
    dNote: "D% เป็นอัตราสำหรับคำนวณเครดิต ไม่ใช่ส่วนลดหน้าร้าน และไม่ใช่เงินที่รับประกันว่าจะได้",
    aurumTitle: "Aurum (เหนือ Rubedo 3)",
    aurumNote: "เกณฑ์ Aurum ยังเป็นร่างชั่วคราวและอยู่ระหว่างสรุป จึงยังไม่แสดงเป็นเกณฑ์สุดท้ายที่นี่ สอบถามร้านเมื่อมีการประกาศ",
  },
  homeCard: {
    title: "N-Light Academy",
    body: "บทเรียนสั้น แบบฝึกพร้อมคำอธิบาย และเกณฑ์ยศอ้างอิง",
    cta: "เข้าห้องเรียน",
  },
};

const en: AcademyCopy = {
  title: "N-Light Academy",
  eyebrow: "Member learning",
  intro: "Short lessons for reading your member page correctly, practice questions, and the reference rank criteria. Like refining in stages: from the basics to real work.",
  back: "← Back to member page",
  nav: { lessons: "Lessons", practice: "Practice", ranks: "Rank criteria" },
  lessonsTitle: "Knowledge library",
  lessons: [
    {
      id: "read-statement",
      stage: "Stage 1 · Separate",
      title: "Reading sales, returns and PV / BV",
      summary: "Every row in your statement comes from a real receipt the store recorded.",
      points: [
        "One row is one receipt line: receipt number, product, quantity, amount and PV / BV.",
        "A return never deletes the original row. A negative row is added that points to the original receipt, so net sales, PV and BV go down by exactly that amount.",
        "PV measures your personal volume against a gate; BV adds up across the whole team and is used in calculations. Both are set per product — see “Prices and PV / BV”.",
        "Business cycles run from the 26th to the 25th, Bangkok time. The member statement is not a closed-period result.",
      ],
    },
    {
      id: "retail-vs-signup",
      stage: "Stage 2 · Purify",
      title: "Verified retail sales are not sign-ups",
      summary: "What counts is product a customer actually bought, not how many people joined.",
      points: [
        "Joining, or sponsoring someone who joins, creates no credit and adds no PV / BV.",
        "Volume counts when a real sale is made in store and staff record you as the seller member on that line.",
        "RR (share of volume from customers) and ARC (customers who actually bought in the cycle) keep ranks tied to real retail selling, not self-purchase or recruiting.",
        "Returned products are deducted, so lasting volume comes from customers who are happy and use the product.",
      ],
    },
    {
      id: "read-criteria",
      stage: "Stage 3 · Illuminate",
      title: "Reading rank criteria; calculated credit versus payout",
      summary: "Criteria are conditions that must all be met in the same cycle, and a rank is known only after the period closes.",
      points: [
        "Each rank has several conditions, such as PPV, GBV, RR, ARC and, for some ranks, legs at a minimum rank. All must be met, not just one.",
        "D% is the rate used to calculate Differential credit. It is not a store discount and not guaranteed money.",
        "“Calculated credit” is a ledger amount under the rules the store announced. “Payout” only happens after the period closes, the return window passes and the store checks it.",
        "Awaiting rules means the entry was recorded but no credit amount has been calculated for it.",
      ],
    },
  ],
  practiceTitle: "Practice",
  practiceIntro: "Pick an answer to see the explanation straight away.",
  practiceNote: "Practice shows feedback in this tab only. It is not saved and has no effect on credit, rank or payments.",
  questions: [
    {
      id: "q-return",
      prompt: "A customer returns one item from a receipt where you were the seller. What changes in your statement?",
      choices: ["The original row disappears", "A negative row is added, pointing to the original receipt", "Nothing — the sale already happened"],
      answer: 1,
      explain: "History is kept in full: a negative return row is added against the original line, and net sales, PV and BV go down accordingly.",
    },
    {
      id: "q-signup",
      prompt: "You refer three friends who join, but none has bought anything yet. How much does your credit go up?",
      choices: ["Not at all — joining creates no credit","By the number of people who joined","Once all three have joined"],
      answer: 0,
      explain: "Joining or sponsoring creates no credit. Volume comes only from real product sales recorded on a receipt.",
    },
    {
      id: "q-pv-bv",
      prompt: "Which value adds up across the whole team to compare against the GBV gate?",
      choices: ["PV", "BV", "Price in baht"],
      answer: 1,
      explain: "GBV is BV across the whole team; PPV uses your personal PV. Both are set for each product.",
    },
    {
      id: "q-all-gates",
      prompt: "A member reaches the GBV for a target rank, but RR is below the minimum. Do they reach that rank?",
      choices: ["Yes — GBV matters most","Halfway","Not yet — every condition must be met in the same cycle"],
      answer: 2,
      explain: "Every rank condition must be met in the same cycle, and the result is known only after the period closes.",
    },
    {
      id: "q-credit-payout",
      prompt: "Your member page shows ฿500 of calculated credit. Which is true?",
      choices: ["It is a ledger amount under the rules; it still needs the period close and checks before payout","The store has transferred ฿500","You can use it as a store discount now"],
      answer: 0,
      explain: "Calculated credit is not money transferred. Check the confirmed payout record separately.",
    },
  ],
  correct: "Correct",
  incorrect: "Not quite",
  score: "Correct answers",
  reset: "Start again",
  rank: {
    heading: "Next-step criteria",
    intro: "Choose a target rank to see its conditions next to the rank below it.",
    state: "Reference criteria / not your rank result",
    stateNote: "Figures come from the store's approved rank reference table, the same one the POS uses. This card does not calculate your rank or volume and does not say which rank you hold.",
    pick: "Target rank",
    from: "Rank below",
    to: "Target rank",
    entry: "Entry level",
    gate: "Condition",
    none: "—",
    changed: "changed from the rank below",
    gates: {
      ppv: "PPV (personal PV per cycle)",
      gbv: "GBV (team BV)",
      rr: "Minimum RR (share from customers)",
      arc: "Minimum ARC (customers who bought)",
      legCap: "One leg counts up to (% of the GBV gate)",
      legs: "Qualifying legs",
      d: "Differential rate (D%)",
    },
    dNote: "D% is a rate for calculating credit. It is not a store discount and not guaranteed money.",
    aurumTitle: "Aurum (above Rubedo 3)",
    aurumNote: "Aurum criteria are still a provisional draft under review, so they are not shown here as final. Ask the store once they are announced.",
  },
  homeCard: {
    title: "N-Light Academy",
    body: "Short lessons, practice with explanations, and reference rank criteria.",
    cta: "Open the Academy",
  },
};

export function academyCopy(lang: Lang): AcademyCopy {
  return lang === "en" ? en : th;
}

export type GateKey = keyof RankCardCopy["gates"];
export type RankView = { label: string; gates: Record<GateKey, string> };

/** Display rows for the rank card, straight from the approved reference table (no member data). */
export function rankViews(lang: Lang): RankView[] {
  const c = academyCopy(lang).rank;
  const n = new Intl.NumberFormat(lang === "th" ? "th-TH" : "en-US");
  const pct = (v: number) => (v === 0 ? c.none : `${v}%`);
  // Display rates follow Comp Plan v2.1.6 (5%-17%); gates come from the shared rank reference.
  return compV216RankReference().map((r) => ({
    label: r.label,
    gates: {
      ppv: n.format(r.ppv),
      gbv: n.format(r.gbv),
      rr: pct(r.rr),
      arc: n.format(r.arc),
      legCap: pct(r.legCap),
      legs: r.minimumLegRank
        ? lang === "th" ? `${r.qualifyingLegs} ขา ยศ ${r.minimumLegRank} ขึ้นไป` : `${r.qualifyingLegs} legs at ${r.minimumLegRank} or above`
        : c.none,
      d: `${r.differentialPct}%`,
    },
  }));
}
