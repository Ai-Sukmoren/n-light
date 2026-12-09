import type { Metadata } from "next";
import { ButtonLink } from "@/components/ButtonLink";
import { store } from "@/lib/store";

export const metadata: Metadata = { title: "เกี่ยวกับเรา" };

const team = [
  { name: "พีท", latin: "Pete" },
  { name: "ไอ", latin: "Ai" },
];

const now = [
  `ร้านหน้าร้าน 1 สาขาในกรุงเทพมหานคร เตรียมเปิดให้บริการ ${store.opening}`,
  "จำหน่ายผลิตภัณฑ์สุขภาพและของใช้ประจำวันตามที่กฎหมายอนุญาต เช่น ผลิตภัณฑ์สมุนไพร ดูแลผิว อาหารและเครื่องดื่ม และอุปกรณ์",
  "ทุกการซื้อบันทึกผ่านระบบขายหน้าร้าน พร้อมใบเสร็จระบุรายการและราคา",
  "สมาชิกดูรายการที่ร้านบันทึกไว้ในบัญชีของตัวเอง และจัดรายการสินค้าที่ใช้จริงเพื่อส่งให้คนรู้จักดูผ่านหน้าสมาชิกบนเว็บไซต์",
];

const goals = [
  "เปิดสาขาเพิ่มในอนาคต",
  "นำ AI มาช่วยงานหลังร้าน เช่น ดูแลสต็อกสินค้า และช่วยตอบคำถามลูกค้า",
  "เติบโตอย่างยั่งยืน ด้วยยอดขายสินค้าจริง",
  "เพิ่มสิทธิ์และบริการสำหรับสมาชิกที่ซื้อสินค้าที่ร้านเป็นประจำ",
  "ตั้งมูลนิธิเพื่อช่วยเหลือสังคมในระยะยาว",
];

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="text-2xl font-bold text-leaf-900">{title}</h2>
      <div className="mt-4 space-y-4 text-ink/85">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold text-leaf-900">เกี่ยวกับ N-light</h1>
      <p className="mt-4 text-lg text-ink/85">
        N-light เป็นร้านค้าในกรุงเทพฯ ที่ตั้งใจให้ลูกค้าเลือกซื้อของใช้และผลิตภัณฑ์ดูแลสุขภาพได้อย่างสบายใจ
        เห็นราคาชัดเจน และดูข้อมูลบนฉลากได้ก่อนตัดสินใจ
      </p>

      <Section title="ทีมงาน">
        <ul className="grid gap-4 sm:grid-cols-2">
          {team.map((m) => (
            <li key={m.latin} className="rounded-2xl border border-leaf-100 bg-white p-5">
              <p className="text-xl font-bold text-leaf-700">{m.name}</p>
              <p className="text-sm text-ink/60">{m.latin}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="membership" title="ระบบสมาชิกของเรา">
        <p>
          สมาชิก N-light เป็นโปรแกรมสะสมสิทธิ์สำหรับลูกค้าที่ซื้อสินค้าที่ร้านเป็นประจำ
          ร้านบันทึกรายการซื้อไว้ในบัญชีสมาชิก เพื่อให้สมาชิกใช้สิทธิ์ส่วนลดตามเงื่อนไขที่ร้านกำหนด
        </p>
        <ul className="list-disc space-y-2 pl-6">
          <li>สิทธิ์ของสมาชิกอิงจากการซื้อสินค้าจริงที่ร้านเท่านั้น</li>
          <li>ส่วนลดเป็นไปตามระดับสมาชิกและเงื่อนไขของสินค้าแต่ละรายการ สินค้าบางรายการอาจไม่มีส่วนลด</li>
          <li>การสมัครสมาชิก หรือการแนะนำให้ผู้อื่นสมัคร ไม่ทำให้ได้รับเงินหรือสิทธิ์ใด ๆ</li>
          <li>
            ทุกการซื้อที่หน้าร้านมีใบเสร็จระบุรายการและราคา หากคืนสินค้า รายการของสมาชิกจะปรับตามใบเสร็จเดิม
          </li>
          <li>สมาชิกเข้าดูรายการของตัวเองได้ในหน้าสมาชิก โดยไม่เห็นข้อมูลส่วนตัวของลูกค้าคนอื่น</li>
        </ul>
        <p className="rounded-xl bg-leaf-50 p-4 text-sm">
          รายละเอียดเงื่อนไขการเป็นสมาชิกและสิทธิ์ส่วนลดอยู่ระหว่างจัดทำ
          ร้านจะให้เอกสารเงื่อนไขฉบับเต็มก่อนสมัคร สอบถามได้ที่ร้าน
        </p>
      </Section>

      <Section title="สิ่งที่เราทำอยู่ตอนนี้">
        <ul className="list-disc space-y-2 pl-6">
          {now.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </Section>

      <Section title="เป้าหมายในอนาคต">
        <p className="text-sm text-ink/60">ข้อต่อไปนี้เป็นเป้าหมายที่ตั้งใจไว้ ยังไม่ได้ดำเนินการ</p>
        <ul className="list-disc space-y-2 pl-6">
          {goals.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </Section>

      <div className="mt-12 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/products">ดูสินค้า</ButtonLink>
        <ButtonLink href="/contact" variant="secondary">ติดต่อร้าน</ButtonLink>
      </div>
    </div>
  );
}
