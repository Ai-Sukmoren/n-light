# N-light — เว็บไซต์ร้าน ระบบขายหน้าร้าน (POS) และระบบสมาชิก

ร้าน N-light กรุงเทพฯ · เตรียมเปิดมกราคม 2570

| ส่วน | โฟลเดอร์ | ฟังที่เครื่อง | เปิดผ่าน Tailscale | ใครเข้าได้ |
|---|---|---|---|---|
| หน้าร้านออนไลน์ + หน้าสมาชิก | `apps/storefront` | `127.0.0.1:4310` | **Funnel** `https://plantstism.tail453247.ts.net/n-light` | ทุกคนบนอินเทอร์เน็ต |
| POS พนักงาน + จัดการสต็อก/สมาชิก/รายงาน | `apps/pos` | `127.0.0.1:4320` | **Funnel** `https://plantstism.tail453247.ts.net/n-light-staff` | ทุกคนเห็นหน้าเข้าสู่ระบบ ต้องมีบัญชีพนักงาน |
| รายการสินค้าและราคา (ใช้ร่วมกัน) | `data/products.xlsx` | – | – | เจ้าของร้านแก้ใน Excel |
| ฐานข้อมูลขาย สต็อก สมาชิก | `data/nlight.db` (SQLite) | – | – | ผ่านแอปเท่านั้น |

- ทั้งสองแอปฟังเฉพาะ `127.0.0.1` จึงเข้าจาก LAN ตรง ๆ ไม่ได้
- หน้าร้านใช้ฐานข้อมูลได้เฉพาะส่วนสมาชิก (`@nlight/db/public`): เข้าสู่ระบบสมาชิก ดูยอดของตัวเอง และชุดสินค้า ไม่มีโค้ดขาย สต็อก หรือรายงานอยู่ในแอปหน้าร้านเลย (`npm test` ตรวจข้อนี้ทุกครั้ง)
- หน้าร้านและ POS เป็นคนละแอป คนละพาธ หน้าร้านไม่มีเส้นทางไปยังฟังก์ชันของพนักงาน และคุกกี้พนักงานใช้ได้เฉพาะพาธ `/n-light-staff`

## 1. ติดตั้ง (Windows, Node.js 24 ขึ้นไป)

```powershell
cd C:\Users\User\Desktop\n-light
npm install
npm run db:migrate          # สร้าง/อัปเกรดฐานข้อมูล data\nlight.db
npm run products:check      # ตรวจไฟล์สินค้า
npm run build               # build ทั้งหน้าร้านและ POS
```

สร้างบัญชีพนักงาน (ระบบจะถามรหัสผ่าน อย่างน้อย 8 ตัวอักษร):

```powershell
npm run user:add -- pete "พีท" manager
npm run user:add -- ai "ไอ" manager
npm run user:add -- staff1 "พนักงาน 1" cashier
```

- `cashier` ขาย คืนสินค้า รับสินค้าเข้า และสมัครสมาชิก
- `manager` ทำได้ทุกอย่าง รวมถึงปรับยอดสต็อกจากการนับ ตั้งรหัสผ่านสมาชิก ระงับสมาชิก ดูสรุปยอด และดาวน์โหลด Excel
- ส่วนลดสมาชิกคำนวณที่เซิร์ฟเวอร์ต่อรายการตามระดับสมาชิกผู้ซื้อ (MEMBER 10% / BO 15% / ไม่ใช่สมาชิก 0%) และเพดานต่อ SKU — หน้าจอไม่ส่งยอดส่วนลด
- รันคำสั่งเดิมซ้ำกับชื่อผู้ใช้เดิมเพื่อเปลี่ยนรหัสผ่าน (จะออกจากระบบทุกเครื่อง)

## 2. รายการสินค้า (`data/products.xlsx`)

เปิดใน Excel ชีต "สินค้า" (ดูวิธีกรอกในชีต "วิธีกรอก") แล้วบันทึก เว็บและ POS อ่านไฟล์ใหม่ในการเปิดหน้าครั้งถัดไป ไม่ต้องรีสตาร์ต

- **รหัสสินค้า** ใช้ร่วมกันทั้งเว็บและ POS ใช้เป็นบาร์โค้ดได้ (สแกนในช่องค้นหาของ POS แล้วกด Enter)
- **ราคา (บาท)** คือราคาที่เว็บแสดงและราคาที่ POS คิดเงิน POS ไม่รับราคาจากหน้าจอ
- **แสดงบนเว็บ** = ใช่/ไม่ แยกกันทีละรายการ สินค้าที่ "ไม่" ยังขายที่ POS ได้ (แสดงว่า "ขายเฉพาะหน้าร้าน")
- **ช่อดอกกัญชา** = ใช่ → ไม่แสดงบนเว็บ ไม่อยู่ในคำแนะนำค้นหา ชุดสินค้าสมาชิก หรือ sitemap และ POS ไม่ขายจนกว่าเจ้าของจะยืนยันใบอนุญาตและกติกา
- **จำลองเท่านั้น** = ใช่ → ขายที่ POS ได้ ห้ามขึ้นเว็บ และ BV/PV/เครดิตของบรรทัดนั้นไม่นับเป็นเครดิตสมาชิก (เช่น BCL-FLW)
- **BV / PV / เพดานส่วนลด** = ค่าจาก D10 ต่อ SKU ส่วนลดไม่ลด BV/PV; points = จำนวน × BV
- **ข้อมูลตัวอย่าง** = ใช่ → แสดงเฉพาะตอนพัฒนา (`npm run dev:*`) ไม่แสดงใน production ลบหรือเปลี่ยนเป็นข้อมูลจริงก่อนเปิดร้าน
- นำเข้า BCL: `npm run products:import-bcl` แล้วรับสต็อกเริ่มต้นด้วย `npm run db:seed-bcl-stock` (ไม่ใส่สต็อกใน Excel)
- ต้นทุนสำหรับทดสอบกำไรขั้นต่ำ: วาง `data/costs.local.csv` (gitignored) — ไม่มีไฟล์นี้ระบบจะข้ามการตรวจกำไร
- **ไฟล์รูป**: วางรูปใน `apps/storefront/public/products/` แล้วใส่ชื่อไฟล์ คั่นหลายรูปด้วยจุลภาค (รูปแรกคือรูปปก)

ข้อมูลร้าน (ที่อยู่ เวลา โทร LINE พิกัดแผนที่ ชื่อนิติบุคคล เลขผู้เสียภาษี) อยู่ที่เดียวคือ `packages/catalog/src/store.ts` หน้าติดต่อ ส่วนท้ายเว็บ ใบเสร็จ และใบรับคืนสินค้าอ่านจากไฟล์นี้ ช่องที่เป็น `null` จะแสดงว่า "(รอข้อมูล)" ปุ่มแผนที่จะซ่อนจนกว่าจะใส่พิกัด และเลขผู้เสียภาษีจะพิมพ์เมื่อเป็นตัวเลข 13 หลักเท่านั้น (ห้ามเดาค่า) เมื่อแก้แล้วต้อง `npm run build` และรีสตาร์ต

## 3. รันระบบ

พัฒนา (โหลดใหม่อัตโนมัติ แสดงสินค้าตัวอย่าง):

```powershell
npm run dev:storefront      # http://127.0.0.1:4310/  (dev ไม่มี /n-light)
npm run dev:pos             # http://127.0.0.1:4320/
```

ใช้งานจริง (เปิดสองหน้าต่าง PowerShell หรือรันเป็นงานเบื้องหลัง):

```powershell
npm run start:storefront    # http://127.0.0.1:4310/n-light
npm run start:pos           # http://127.0.0.1:4320/
```

หลังแก้โค้ดหรือ `store.ts` ให้ `npm run build` แล้วรีสตาร์ตทั้งสอง

## 4. Tailscale (รันใน PowerShell ไม่ใช่ Git Bash — Git Bash แปลง `/n-light` เป็นพาธ Windows)

```powershell
# หน้าร้าน: สาธารณะผ่าน Funnel ที่ /n-light (พอร์ต 443 ใช้ร่วมกับโปรเจกต์อื่นอยู่)
tailscale funnel --bg --https=443 --set-path /n-light http://127.0.0.1:4310/n-light

# POS (ตามที่เจ้าของร้านเลือก): สาธารณะผ่าน Funnel ที่ /n-light-staff เพื่อให้พนักงานเข้าได้โดยไม่ต้องติดตั้ง Tailscale
# พาธนี้ต้องตรงกับ POS_BASE_PATH ใน apps/pos/.env.production
tailscale funnel --bg --https=443 --set-path /n-light-staff http://127.0.0.1:4320/n-light-staff

# ดูสถานะ
tailscale funnel status

# ปิด (ไม่กระทบโปรเจกต์อื่นบนพอร์ต 443)
tailscale funnel --https=443 --set-path /n-light off         # ปิดหน้าร้าน
tailscale funnel --https=443 --set-path /n-light-staff off   # ปิด POS
```

**ข้อควรรู้เรื่องความปลอดภัย**: หน้าเข้าสู่ระบบ POS เปิดให้ทุกคนบนอินเทอร์เน็ตเห็นได้ ทุกหน้าของ POS ต้องเข้าสู่ระบบด้วยบัญชีพนักงาน สิทธิ์ cashier/manager ตรวจที่เซิร์ฟเวอร์ทุกหน้า และบัญชีจะถูกพัก 15 นาทีหลังใส่รหัสผิด 5 ครั้ง ใช้รหัสผ่านที่ยาวและไม่ซ้ำกับที่อื่น

ถ้าต้องการกลับไปใช้แบบเฉพาะเครื่องที่ต่อ Tailscale (ปลอดภัยกว่า): พอร์ต 443 เป็น Funnel ทั้งพอร์ต จึงต้องย้าย POS ไปพอร์ตที่ไม่ใช่ Funnel

1. ปิด Funnel ของ `/n-light-staff` (คำสั่งด้านบน)
2. ตั้ง `POS_BASE_PATH=` (ว่าง) ใน `apps/pos/.env.production` แล้ว `npm run build` และรีสตาร์ต POS
3. `tailscale serve --bg --https=9443 http://127.0.0.1:4320` (พอร์ต 9443 เปิดเป็น Funnel ไม่ได้ จึงเข้าได้เฉพาะใน tailnet เสมอ)

## 5. ฐานข้อมูล: อัปเกรด สำรอง กู้คืน

```powershell
npm run db:migrate                           # ทำเฉพาะขั้นที่ยังไม่ทำ; ถ้ามีข้อมูลอยู่แล้วจะสำรองให้ก่อนอัตโนมัติ
npm run db:backup                            # → data\backups\nlight-<วันเวลา>-backup.db (ทำได้ขณะ POS เปิดอยู่)
npm run db:restore -- data\backups\<ไฟล์>.db  # หยุดทั้งสองแอปก่อน ไฟล์เดิมจะเก็บไว้เป็น *.before-restore-*.db
```

- แนะนำสำรองทุกวันหลังปิดร้าน และคัดลอกโฟลเดอร์ `data\backups` ไปเก็บนอกเครื่อง (ไดรฟ์ภายนอก/คลาวด์)
- สำรองอัตโนมัติทุกวัน 01:00 น. และเก็บย้อนหลัง 30 วัน: `npm run db:backup:daily` (วิธีตั้งเวลาและกู้คืนอยู่ใน [docs/sqlite-daily-backup.md](docs/sqlite-daily-backup.md))
- `data\products.xlsx` ก็ควรสำรองด้วย
- การย้อนกลับเวอร์ชันฐานข้อมูล: กู้คืนจากไฟล์ `pre-migrate` ที่ `db:migrate` สร้างไว้

## 6. ระบบสมาชิก

- สมัครที่ POS เมนู "สมาชิก" ได้หมายเลขสมาชิก `NL` + ปี ค.ศ. 2 หลัก + รหัสสาขา 3 หลัก (`001` หน้าร้าน, `000` ออนไลน์) + เลขลำดับ 6 หลัก เช่น `NL27001000001` (แสดงผล `NL27-001-000001`; รหัสเดิม `M0001`… ยังใช้ได้) ใส่รหัสผู้แนะนำ (sponsor) ได้ การสมัครหรือแนะนำ **ไม่สร้างเครดิต**
- ตอนขาย ใส่ "สมาชิกผู้ซื้อ" (ถ้าผู้ซื้อเป็นสมาชิก) และ "สมาชิกผู้ขายที่ได้รับเครดิต" แยกกัน; พนักงานที่ขายบันทึกจากบัญชีที่เข้าสู่ระบบ
- ทุกบรรทัดในใบเสร็จที่มีสมาชิกผู้ขายจะบันทึกยอดให้สมาชิก เมื่อคืนสินค้าจะบันทึกรายการปรับลดที่อ้างอิงบรรทัดใบเสร็จเดิม
- **ยังไม่มีกติกาที่เจ้าของอนุมัติ** ระบบจึงบันทึกยอดไว้แต่ไม่คำนวณเงิน (สถานะ "รอกติกา") เมื่อเจ้าของตัดสินใจแล้ว:

```powershell
npm run rules -- list
npm run rules -- approve "2570-v1" <basis points> 2027-01-01 "พีท" "หมายเหตุ"
# basis points: 100 = 1% ของยอดสุทธิของบรรทัด (หลังส่วนลด)
```

  กติกามีผลกับการขายตั้งแต่วันที่ระบุ (เวลากรุงเทพฯ) และรายการคืนใช้กติกาเวอร์ชันเดียวกับการขายเดิม โครงสร้างนี้รองรับอัตราเดียวต่อยอดขาย ถ้ากติกาจริงซับซ้อนกว่า (หลายระดับ เพดาน ราคาสมาชิก) ต้องพัฒนาเพิ่ม
- สมาชิกเข้า `…/n-light/member` ด้วยรหัสสมาชิกและรหัสผ่านที่ผู้จัดการตั้งให้ที่ POS เห็นเฉพาะยอดของตัวเอง ไม่เห็นข้อมูลผู้ซื้อ
- สมาชิกสร้าง "ชุดสินค้า" จากสินค้าที่แสดงบนเว็บ ดูตัวอย่าง แล้วเผยแพร่เป็นลิงก์ `…/n-light/c/<รหัส>` ลิงก์ระบุรหัสสมาชิกผู้แนะนำ เครดิตเกิดเฉพาะเมื่อขายที่ร้านและพนักงานใส่รหัสนั้น

## 7. ทดสอบ

```powershell
npm test     # ตรวจขอบเขตหน้าร้าน/ฐานข้อมูล + ทดสอบค้นหา + ทดสอบ POS (ขาย 2 คืน 1, กดซ้ำ, แย่งชิ้นสุดท้าย, ย้อนธุรกรรม, กติกา, สิทธิ์)
npm run build && npm run test:points   # เปิดหน้าร้านจริงบนฐานข้อมูลชั่วคราว: ผู้เยี่ยมชมทั่วไปต้องไม่เห็น PV/BV เลย (HTML และข้อมูลที่ส่งให้คอมโพเนนต์) สมาชิกที่เข้าสู่ระบบต้องเห็น
```

PV / BV ("คะแนนสะสมจากการซื้อ") แสดงใน POS (รายการสินค้าและตะกร้า) และในหน้าสมาชิกที่เข้าสู่ระบบเท่านั้น (`/member`, `/member/products`, หน้าแก้ไขชุดสินค้า) หน้าสาธารณะไม่ได้รับค่า BV/PV จากเซิร์ฟเวอร์เลย ค่าที่ใช้คือชุดเดียวกับที่บันทึกในใบเสร็จ ส่วนลดไม่ทำให้ลดลง และดอกไม้จำลองไม่แสดงบนเว็บ

ทดสอบด้วยมือหลังติดตั้งบนเครื่องจริง:

1. **โทรศัพท์ใช้เน็ตมือถือ ปิด Tailscale**: เปิด `https://plantstism.tail453247.ts.net/n-light` ต้องเห็นหน้าร้าน แล้วเปิด `https://plantstism.tail453247.ts.net/n-light-staff` ต้องเห็นเฉพาะหน้าเข้าสู่ระบบ และเปิดหน้าอื่นของ POS ไม่ได้จนกว่าจะเข้าสู่ระบบ
2. **พนักงาน**: เปิด `https://plantstism.tail453247.ts.net/n-light-staff` → เข้าสู่ระบบ → "สต็อก" รับสินค้าเข้า → "ขาย" สแกน/ค้นหา เพิ่มจำนวน ใส่รหัสสมาชิกผู้ขาย รับเงิน → "ยืนยันการขาย" → พิมพ์ใบเสร็จ → เมนู "คืนสินค้า" ใส่เลขใบเสร็จ คืน 1 ชิ้น → ผู้จัดการดู "สรุปยอด"

## 8. สิ่งที่ตรวจแล้ว / ต้องตรวจบนเครื่องจริง

ตรวจแล้วบนเครื่องนี้ (ธันวาคม 2569): build ทั้งสองแอป, `npm test`, ทดสอบเบราว์เซอร์ครบเส้นทางลูกค้าและ POS บนข้อมูลทดสอบ, POS ผ่าน Serve เข้าสู่ระบบและขายได้, การเข้าสู่ระบบสมาชิกและพนักงานผ่าน Funnel, และจากเส้นทางอินเทอร์เน็ตสาธารณะ: หน้า POS ทุกหน้าส่งไปหน้าเข้าสู่ระบบ และไฟล์ Excel ตอบ 403 เมื่อไม่ได้เข้าสู่ระบบ

ต้องตรวจโดยเจ้าของ: ข้อ 7.1 บนโทรศัพท์จริง, ACL ของ Tailscale, การเปิดแอปอัตโนมัติหลังรีสตาร์ตเครื่อง (ตอนนี้ต้องเปิดเองด้วย `npm run start:*` — แนะนำตั้ง Task Scheduler "At log on" ให้รันสองคำสั่งนี้), เครื่องพิมพ์ใบเสร็จ, การสำรองข้อมูลนอกเครื่อง

## 9. ภาพลักษณ์และภาพประกอบหน้าร้าน

- **สี**: เขียวป่า `#193D2D` · งาช้าง `#F7F4EC` · เซจ `#A8B5A2` · ชาร์โคล `#202420` · แชมเปญ `#C5AE80` (ตั้งไว้ใน `apps/storefront/src/app/globals.css`)
- **ตัวอักษร**: Noto Serif Thai (หัวข้อ), Noto Sans Thai (เนื้อหา), Cormorant Garamond ตัวเอียง (เฉพาะคำโปรย "A Brighter Everyday.") โหลดผ่าน `next/font` ไม่มีแพ็กเกจเพิ่ม
- **ภาพเรนเดอร์**: ภาพหน้าแรก ภาพหมวดสินค้า ภาพประติมากรรม และภาพจำลองร้าน สร้างด้วย Blender จากสคริปต์ `apps/storefront/art/render.py` ไม่มีโลโก้หรือฉลากของสินค้าจริง ภาพร้านมีป้ายบอกว่าเป็น "ภาพจำลองแนวคิด" สร้างใหม่ได้ด้วย
  ```
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P apps/storefront/art/render.py -- hero-wide apps/storefront/src/assets/hero-wide.jpg 320
  ```
  (ช็อตอื่น: `hero-tall` `cat-fnb` `cat-accessories` `cat-merch` `ritual` `store`) แล้ว `npm run build`
- **รูปสินค้า**: สินค้าที่ยังไม่มีรูปจะแสดงแผ่นตัวอักษร (ชื่อและขนาดจริงของสินค้า) แทนกล่องว่าง เมื่อใส่ชื่อไฟล์รูปในคอลัมน์รูปของ `products.xlsx` และวางไฟล์ใน `apps/storefront/public/products/` รูปจริงจะแทนที่ทันที **ควรใช้รูปถ่ายจากร้านหรือรูปที่ผู้ผลิตอนุญาตเท่านั้น**
- **3D**: ประติมากรรม N แบบเรียลไทม์ (three.js) โหลดเมื่อเลื่อนมาใกล้ และเฉพาะอุปกรณ์ที่รองรับ ผู้ที่ตั้งค่าลดการเคลื่อนไหว โหมดประหยัดข้อมูล หรือเครื่องหน่วยความจำต่ำ จะเห็นภาพนิ่งพร้อมปุ่ม "ดูแบบ 3D" และหยุดเรนเดอร์เมื่อเลื่อนพ้นจอ
- **การเคลื่อนไหว**: ใช้ CSS scroll-driven animation และ React `<ViewTransition>` ปิดทั้งหมดเมื่อผู้ใช้ตั้งค่าลดการเคลื่อนไหว


## Broccoli stock mirror (N-Light POS managers only)

Stock → **ดูสต็อก Broccoli** is a read-only view of shared physical inventory.
To enable it, set `NLIGHT_BROCCOLI_STOCK_DB` in the **POS server** environment
to the absolute path of the Broccoli SQLite database on the same computer.
Do not add the path, database or balances to Git, or expose the database via the storefront.
The setting is optional; no path guessing or stock fallback is used.
SQLite must have OS access to the database and its WAL sidecars. Do not copy a live
SQLite file without the WAL or put it on a network share; use the same-host file.
Keep the two POS databases separate.

The view reads committed balances at page load and on **อ่านยอดใหม่**. It
shows both when N-Light read the data and the timestamp of the most recent
recorded Broccoli movement; these are not an assertion that a physical count
recently happened. Broccoli SKU balance records are shown, including explicit zeros;
missing SKUs are not inferred as zero. Units come from matched N-Light catalog metadata;
unmatched metadata is marked unknown. Connection or schema failure hides quantities.
The mirror does not seed or alter N-Light balances, switch checkout to the source,
publish a product, or change prices; use Broccoli to transact against this shared inventory.


Verification: build the staff POS with a migrated temporary `NLIGHT_DB`,
then run `npm run test:stock-mirror` to check access and refresh against synthetic
data. This script does not use the configured production databases.
