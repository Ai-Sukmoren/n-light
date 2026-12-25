# สำรองฐานข้อมูล SQLite อัตโนมัติรายวัน (01:00 น. เก็บย้อนหลัง 30 วัน) และวิธีกู้คืน

ใช้กับ `data/nlight.db` (SQLite) ของเครื่อง POS ตามมติ 25 ธ.ค. 2026: สำรองทุกวันหลังปิดร้านเวลา 01:00 น. และเก็บย้อนหลัง 30 วัน

## 1. คำสั่งสำรองรายวัน

```powershell
npm run db:backup:daily                                   # → data\backups\nlight-<วันเวลา>-daily.db
npm run db:backup:daily -- --retention-days 30            # เปลี่ยนจำนวนวันเก็บ (หรือใช้ BACKUP_RETENTION_DAYS)
npm run db:backup:daily -- --dir D:\nlight-backups        # เปลี่ยนโฟลเดอร์ปลายทาง (หรือใช้ NLIGHT_BACKUP_DIR)
```

สิ่งที่คำสั่งทำ:

1. คัดลอกฐานข้อมูลด้วย `VACUUM INTO` จึงสำรองได้ขณะ POS และหน้าร้านเปิดอยู่ (ได้สำเนาที่สอดคล้องกันแม้มีข้อมูลใน WAL)
2. เขียนลงไฟล์ชั่วคราว `*.partial` ก่อน แล้วตรวจ `PRAGMA integrity_check` ถ้าได้ `ok` จึงเปลี่ยนชื่อเป็นไฟล์จริง ถ้าไม่ผ่านหรือเกิดข้อผิดพลาด จะลบไฟล์ที่ค้างอยู่ คืน exit code 1 และ **ไม่ลบไฟล์สำรองเก่า**
3. ลบไฟล์สำรองรายวันที่เก่ากว่าจำนวนวันที่กำหนด (ค่าเริ่มต้น 30 วัน) โดยลบเฉพาะไฟล์ที่ชื่อตรงรูปแบบ `nlight-YYYYMMDD-HHMMSS-daily.db` เท่านั้น ไฟล์สำรองแบบ manual (`-backup.db`), ไฟล์ก่อนอัปเกรด (`-pre-migrate.db`) และไฟล์อื่นในโฟลเดอร์จะไม่ถูกแตะ ชื่อไฟล์ใช้เวลาไทย (ICT)

ฐานข้อมูลต้นทาง: `NLIGHT_DB` หรือ `<repo>/data/nlight.db` (เหมือน `db:backup`)

## 2. ตั้งเวลาให้รันทุกวัน 01:00 น.

ทุกแบบต้องใช้ Node.js 24 ขึ้นไป และควรคัดลอกโฟลเดอร์สำรองไปเก็บนอกเครื่อง (ไดรฟ์ภายนอก/คลาวด์) ด้วย เพราะไฟล์สำรองในเครื่องเดียวกันจะหายไปพร้อมเครื่อง

### Windows Task Scheduler (เครื่อง POS ของร้าน)

เปิด PowerShell ในโฟลเดอร์ repo ด้วยผู้ใช้ Windows ที่รัน POS แล้วสั่ง:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\backup\install-windows-task.ps1
# ตัวเลือก: -RetentionDays 30  -BackupDir "D:\nlight-backups"  -At "01:00"
```

สคริปต์จะสร้างงานชื่อ `N-light SQLite Daily Backup` ให้รันทุกวัน 01:00 น. (เวลาของเครื่อง ตั้งโซนเวลาเครื่องเป็นกรุงเทพฯ) ถ้าเครื่องปิดอยู่ตอน 01:00 น. งานจะรันเมื่อเปิดเครื่องครั้งถัดไป (`StartWhenAvailable`) ผลลัพธ์บันทึกที่ `data\backups\daily-backup.log`

ทดสอบและตรวจสอบ:

```powershell
Start-ScheduledTask -TaskName "N-light SQLite Daily Backup"
Get-ScheduledTaskInfo -TaskName "N-light SQLite Daily Backup"   # LastTaskResult = 0 คือสำเร็จ
Get-Content data\backups\daily-backup.log -Tail 10
```

ลบงาน: `Unregister-ScheduledTask -TaskName "N-light SQLite Daily Backup" -Confirm:$false`

### Linux cron

ดูตัวอย่างใน `scripts/backup/linux-cron.example` แก้พาธ repo และพาธ node (`which node`) แล้วใส่ด้วย `crontab -e`

```cron
CRON_TZ=Asia/Bangkok
0 1 * * * cd /path/to/n-light && mkdir -p data/backups && BACKUP_RETENTION_DAYS=30 /usr/bin/node --disable-warning=ExperimentalWarning packages/db/scripts/daily-backup.ts >> data/backups/daily-backup.log 2>&1
```

### macOS launchd

ดูตัวอย่างใน `scripts/backup/com.nlight.sqlite-daily-backup.plist` แก้พาธ repo และพาธ node แล้ว:

```bash
mkdir -p data/backups
cp scripts/backup/com.nlight.sqlite-daily-backup.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.nlight.sqlite-daily-backup.plist
launchctl kickstart gui/$(id -u)/com.nlight.sqlite-daily-backup   # ทดสอบรันทันที
```

## 3. วิธีกู้คืน (Restore)

1. เลือกไฟล์สำรอง เช่น `data/backups/nlight-20261226-010000-daily.db` (ไฟล์ล่าสุดก่อนเกิดปัญหา)
2. หยุด POS และหน้าร้านก่อน
3. กู้คืน:

```powershell
npm run db:restore -- data\backups\nlight-20261226-010000-daily.db
```

   สคริปต์จะตรวจ `integrity_check` ของไฟล์สำรองก่อน ถ้าไม่ผ่านจะไม่กู้คืน ฐานข้อมูลเดิมจะถูกเก็บไว้เป็น `data\nlight.before-restore-<เวลา>.db`
4. ถ้ามีข้อความให้รัน `npm run db:migrate` ให้รันต่อ
5. เปิด POS และหน้าร้าน แล้วตรวจว่าเข้าสู่ระบบได้ ยอดขาย/สต็อก/กะล่าสุดถูกต้อง
6. ถ้าผลไม่ถูกต้อง หยุดแอป แล้วกู้คืนจากไฟล์ `*.before-restore-*.db` หรือไฟล์สำรองอื่น

## 4. ซ้อมกู้คืน (แนะนำเดือนละครั้ง)

ซ้อมกับสำเนา ไม่แตะฐานข้อมูลจริง:

```powershell
mkdir drill
npm run db:backup:daily -- --dir drill\backups
$env:NLIGHT_DB = "$PWD\drill\restored.db"
npm run db:restore -- drill\backups\<ไฟล์ที่เพิ่งสำรอง>.db
node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.env.NLIGHT_DB,{readOnly:true});console.log(d.prepare('PRAGMA integrity_check').get())"
Remove-Item Env:NLIGHT_DB
```

ต้องได้ `{ integrity_check: 'ok' }` บันทึกวันที่ซ้อมและผลไว้

ทดสอบอัตโนมัติของ backup → ตรวจ integrity → ลบไฟล์เก่า → restore อยู่ใน `packages/db/test/daily-backup.test.ts` และรันใน `npm test`
