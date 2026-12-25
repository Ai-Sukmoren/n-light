import type { Metadata } from "next";
import Link from "next/link";
import { PRIVACY_EFFECTIVE_DATE_TH, PRIVACY_VERSION } from "@/lib/privacy";

export const metadata: Metadata = { title: "ประกาศความเป็นส่วนตัว" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-bold text-forest">{title}</h2>
      <div className="mt-3 space-y-3 text-ink/85">{children}</div>
    </section>
  );
}

/**
 * Public Privacy Notice for members (PDPA section 23 notice). Adapted from the local draft
 * v0.1-draft: data is stored in SQLite on the store's server. Contact details still in brackets
 * are placeholders until the owner confirms them.
 */
export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-8" data-testid="privacy-notice">
      <h1 className="font-display text-3xl font-bold text-forest">ประกาศความเป็นส่วนตัวสำหรับสมาชิก N-light</h1>
      <p className="mt-3 text-sm text-ink/70" data-testid="privacy-version">
        เวอร์ชัน <strong>{PRIVACY_VERSION}</strong> · มีผลตั้งแต่ {PRIVACY_EFFECTIVE_DATE_TH}
      </p>
      <p className="mt-4 text-ink/85">
        ประกาศนี้อธิบายว่าเราเก็บ ใช้ และเปิดเผยข้อมูลส่วนบุคคลของคุณอย่างไร ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        โดยเป็นประกาศตามมาตรา 23 ระบบจะบันทึกว่าคุณรับทราบประกาศเวอร์ชันใดและเมื่อใด
      </p>

      <Section title="1. ผู้ควบคุมข้อมูลส่วนบุคคล">
        <p>ผู้ควบคุมข้อมูล: N-light [ชื่อนิติบุคคลและที่อยู่ติดต่อ] ติดต่อเรื่องข้อมูลส่วนบุคคลได้ที่ร้าน หรือช่องทางติดต่อในหน้า <Link href="/contact" className="underline">ติดต่อเรา</Link></p>
      </Section>

      <Section title="2. ข้อมูลที่เราเก็บ">
        <p>เมื่อคุณสมัครหรือเปิดบัญชีสมาชิก เราเก็บข้อมูลเท่าที่จำเป็น เช่น ชื่อ วันเกิด (เพื่อตรวจว่าอายุ 20 ปีขึ้นไป) อีเมล เบอร์โทรศัพท์ และรหัสสมาชิก รวมถึงข้อมูลที่เกิดจากการใช้บริการ ได้แก่ ประวัติการซื้อ PV/BV บันทึกการเข้าสู่ระบบ และหลักฐานการรับทราบประกาศนี้พร้อมความยินยอมรับข่าวสาร (ถ้ามี)</p>
        <p className="rounded-lg bg-leaf-50 p-3 font-medium" data-testid="no-health-data">
          เราไม่เก็บข้อมูลสุขภาพหรือใบ ภ.ท.33 ของคุณ และไม่เก็บรูปถ่ายหรือรูปบัตรประชาชน
        </p>
      </Section>

      <Section title="3. วัตถุประสงค์และฐานทางกฎหมาย">
        <ul className="list-disc space-y-2 pl-6">
          <li>สร้างและดูแลบัญชีสมาชิก ให้สิทธิ์และราคาสมาชิก สะสม PV/BV — ฐานสัญญา ตามมาตรา 24(3)</li>
          <li>ตรวจอายุขั้นต่ำ 20 ปี — ฐานสัญญา ตามมาตรา 24(3)</li>
          <li>ยืนยันตัวตนและส่งข้อมูลจำเป็นเกี่ยวกับบัญชี — ฐานสัญญา ตามมาตรา 24(3)</li>
          <li>รักษาความปลอดภัยของระบบและป้องกันการทุจริต — ประโยชน์โดยชอบด้วยกฎหมาย ตามมาตรา 24(5)</li>
          <li>ปฏิบัติตามกฎหมายภาษีและบัญชี — หน้าที่ตามกฎหมาย ตามมาตรา 24(6)</li>
          <li>ส่งข่าวสารและโปรโมชัน — ความยินยอม ตามมาตรา 19 ซึ่งเป็นทางเลือกและแยกจากการรับทราบประกาศนี้</li>
        </ul>
      </Section>

      <Section title="4. ที่เก็บข้อมูล">
        <p data-testid="storage">ข้อมูลสมาชิกจัดเก็บในฐานข้อมูล SQLite บนเซิร์ฟเวอร์ร้าน ซึ่งอยู่ในความดูแลของร้าน เข้าถึงได้เฉพาะผู้มีหน้าที่ และมีการสำรองข้อมูลเป็นประจำ</p>
      </Section>

      <Section title="5. ผู้รับข้อมูล">
        <p>เราเปิดเผยข้อมูลเท่าที่จำเป็นแก่ผู้ให้บริการที่ประมวลผลข้อมูลตามคำสั่งของเรา และแก่หน่วยงานรัฐเมื่อกฎหมายกำหนด เราไม่ขายข้อมูลของคุณ</p>
      </Section>

      <Section title="6. ระยะเวลาเก็บ">
        <p>เราเก็บข้อมูลบัญชีตลอดเวลาที่คุณเป็นสมาชิก และเก็บประวัติการซื้อตามระยะเวลาที่กฎหมายภาษีและบัญชีกำหนด หลักฐานการรับทราบประกาศเก็บไว้เป็นหลักฐานโดยไม่เขียนทับฉบับก่อนหน้า</p>
      </Section>

      <Section title="7. สิทธิของคุณ">
        <p>คุณมีสิทธิตามกฎหมาย ได้แก่ ถอนความยินยอม (มาตรา 19) ขอเข้าถึงและขอสำเนา (มาตรา 30) ขอรับหรือโอนข้อมูล (มาตรา 31) คัดค้าน (มาตรา 32) ขอให้ลบ (มาตรา 33) ขอให้ระงับใช้ (มาตรา 34) และขอให้แก้ไข (มาตรา 36) และมีสิทธิร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล</p>
      </Section>

      <Section title="8. ความยินยอมรับข่าวสารการตลาด">
        <p>การรับข่าวสารและโปรโมชันเป็นทางเลือกแยกต่างหาก ช่องเลือกจะไม่ถูกติ๊กไว้ล่วงหน้าและไม่ผูกกับการสมัคร คุณเปิดบัญชีได้โดยไม่ต้องยินยอม และถอนความยินยอมได้ทุกเมื่อโดยไม่กระทบสิทธิสมาชิก</p>
      </Section>

      <Section title="9. การเปลี่ยนแปลงประกาศ">
        <p>เมื่อมีการเปลี่ยนแปลงสาระสำคัญ เราจะออกเวอร์ชันใหม่และแจ้งในหน้าสมาชิก การรับทราบฉบับใหม่จะถูกบันทึกแยกจากฉบับเดิม</p>
      </Section>

      <p className="mt-10 text-sm"><Link href="/member/points-terms" className="underline">เงื่อนไขสิทธิ์และแต้มสมาชิก</Link></p>
    </article>
  );
}
