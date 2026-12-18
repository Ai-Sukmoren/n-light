import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openDb, migrate, upsertStaffUser, receiveStock, stockLevels, getSale } from "@nlight/db";
import { readProducts, COLUMNS, SHEET, categories } from "@nlight/catalog";
import ExcelJS from "exceljs";

const root = resolve(import.meta.dirname, "..");
const out = join(root, "fixtures-local"); mkdirSync(out, { recursive: true });
const fixture = mkdtempSync(join(tmpdir(),"nlight-receipt-fixture-"));
const dbFile = join(fixture,"only-synthetic.sqlite");
const xlsx = join(fixture,"only-synthetic-products.xlsx");
process.env.NLIGHT_DB = dbFile;
process.env.NLIGHT_PRODUCTS_XLSX = xlsx;
const port = Number(process.env.NLIGHT_QA_PORT || 49582), base = "/n-light-qa";
const origin = "http://127.0.0.1:" + port;
assert.equal(await fetch(origin,{ signal:AbortSignal.timeout(300) }).then(()=>false,()=>true),true,"fixture port already occupied");
const manifest = JSON.parse(readFileSync(join(root,"apps/pos/.next/routes-manifest.json"),"utf8"));
assert.equal(manifest.basePath,base,"Build with POS_BASE_PATH=/n-light-qa first");
const workbook=new ExcelJS.Workbook();
const sheet=workbook.addWorksheet(SHEET);
sheet.addRow(Object.values(COLUMNS));
sheet.addRow(Object.keys(COLUMNS).map(k=>({
  sku:"QA-SOAP-001", name:"QA Soap", category:categories[0].slug, size:"1 unit", price:149,
  public:"yes", sample:"no", cannabisFlower:"no", simulationOnly:"no", bv:0, pv:0
})[k]??""));
sheet.addRow(Object.keys(COLUMNS).map(k=>({
  sku:"QA-COMB-002", name:"QA Comb", category:categories[4].slug, size:"1 unit", price:20,
  public:"yes", sample:"no", cannabisFlower:"no", simulationOnly:"no", bv:0, pv:0
})[k]??""));
await workbook.xlsx.writeFile(xlsx);
const { products } = await readProducts();

const sku = products.find(x=>x.sku==="QA-SOAP-001"&&x.public&&!x.simulationOnly&&x.priceSatang>0);
assert.ok(sku,"a non-simulation catalog fixture is required");
const seeded = openDb(dbFile);
migrate(seeded);
const cashier = "qa-cashier-only", pass = "fixture-only-" + crypto.randomUUID();
upsertStaffUser(seeded,{username:cashier,displayName:"QA Cashier",role:"cashier",password:pass});
const uid=(seeded.prepare("select id from users where username=?").get(cashier) as {id:number}).id;
receiveStock(seeded,sku.sku,3,uid,"Isolated one-receipt fixture");
if(process.env.NLIGHT_QA_ITEM_SPLIT==="1") receiveStock(seeded,"QA-COMB-002",3,uid,"Isolated item split fixture");
seeded.close();
const app=spawn(process.execPath,[join(root,"node_modules","next","dist","bin","next"),"start","-H","127.0.0.1","-p",String(port)],{cwd:join(root,"apps","pos"),env:{...process.env,POS_BASE_PATH:base,NLIGHT_DB:dbFile,NLIGHT_PRODUCTS_XLSX:xlsx,NODE_ENV:"production"},windowsHide:true,stdio:"inherit"});
let browser;
try{
 for(let i=0;i<70;i++){try{if((await fetch(origin+base+"/login")).ok)break;}catch{} if(i===69)throw Error("Fixture server unavailable");await new Promise(r=>setTimeout(r,150));}
 const links=join(process.env.LOCALAPPDATA!,"ms-playwright",".links");
 const pw = process.env.PLAYWRIGHT_DIR || readdirSync(links).map(n=>readFileSync(join(links,n),"utf8").trim()).find(n=>n.endsWith("playwright-core"));
 assert.ok(pw,"Playwright is required for this smoke test");
 const { chromium }=await import(pathToFileURL(join(pw,"index.mjs")).href);
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 let page=await ctx.newPage();page.setDefaultTimeout(8500);
 if(process.env.NLIGHT_QA_DEBUG){page.on("response",r=>{if(r.request().method()==="POST")console.log("POST",r.status(),new URL(r.url()).pathname)});page.on("pageerror",e=>console.log("PAGE",e.message));}
 await page.goto(origin+base+"/");await page.waitForURL("**/login");
 assert.equal(await page.getByTestId("open-customer-display").count(),0);
 const un=page.locator('input[name=username]'),pwd=page.locator('input[name=password]');
 const submit=page.locator('form').filter({has:pwd}).locator("button");
 const isLoginResponse=(r:any)=>r.request().method()==="POST"&&new URL(r.url()).pathname===base+"/login";
 await un.fill(cashier);await pwd.fill("wrong-fixture-password");
 await Promise.all([page.waitForResponse(isLoginResponse),submit.click()]);
 await page.locator("form [role=alert]").waitFor();
 await page.waitForFunction(()=>{const f=document.querySelector("form [name=password]") as HTMLInputElement|null;return f?.value===""&&!f.form?.querySelector("button")?.disabled;});
 assert.equal((await ctx.cookies()).some(x=>x.name==="nlight_staff"),false);
 await un.fill(cashier);await pwd.fill(pass);
 assert.ok((await pwd.inputValue())===pass,"entered synthetic password");
 await Promise.all([page.waitForResponse(isLoginResponse),submit.click()]);
 const search=page.getByTestId("pos-search");try{await search.waitFor();}catch(e){console.log("QA diagnostics",{url:page.url(),alerts:await page.getByRole("alert").allTextContents(),cookies:(await ctx.cookies()).map(({name,secure,path})=>({name,secure,path})),assetScripts:await page.locator("script[src]").count()});throw e;}
 const cookie=(await ctx.cookies()).find(x=>x.name==="nlight_staff");
 assert.ok(cookie?.httpOnly && cookie.secure && cookie.path===base);
 console.log("PASS QA cashier: anonymous denied, wrong password denied, correct login via real form");
 if(process.env.NLIGHT_QA_ITEM_SPLIT==="1"){
   if(process.env.NLIGHT_REQUIRE_POS_SHIFT==="1"){
     await page.goto(origin+base+"/shifts");
     await page.getByLabel("เงินทอนตั้งต้น (บาท)").fill("100");
     await page.getByRole("button",{name:"เปิดกะ",exact:true}).click();
     await page.getByText(/เปิดกะอยู่/).waitFor();
     await page.goto(origin+base);
   }
   await search.fill(sku.sku);
   await page.getByRole("button").filter({hasText:sku.sku}).click();
   await search.fill("QA-COMB-002");
   await page.getByRole("button").filter({hasText:"QA-COMB-002"}).click();
   await page.getByTestId("split-items-open").click();
   await page.getByTestId("split-items-create").click();
   await page.getByTestId("split-child-1").waitFor();
   assert.equal(await page.getByTestId("split-child-2").count(),1);
   const check = openDb(dbFile);
   assert.equal((check.prepare("SELECT COUNT(*) AS n FROM sales").get() as {n:number}).n,0);
   assert.equal(stockLevels(check).get(sku.sku),3);
   check.close();
   const first = page.getByTestId("split-child-pay-1");
   await first.locator('input[inputmode="decimal"]').fill("200");
   assert.equal(await first.locator("button").isDisabled(),true);
   await first.getByRole("checkbox").check();
   await first.locator("button").click();
   await page.getByTestId("split-child-1").getByRole("link").waitFor();
   await page.reload();
   const second=page.getByTestId("split-child-pay-2");
   await second.locator("select").selectOption("transfer");
   await second.getByRole("checkbox").check();
   await second.locator("button").click();
   await page.getByTestId("split-child-2").getByRole("link").waitFor();
   const paid = openDb(dbFile);
   assert.deepEqual((paid.prepare("SELECT total_satang,payment_method FROM sales ORDER BY id").all() as {total_satang:number;payment_method:string}[]).map(r=>[r.total_satang,r.payment_method]),[[14900,"cash"],[2000,"transfer"]]);
   assert.deepEqual([stockLevels(paid).get(sku.sku),stockLevels(paid).get("QA-COMB-002")],[2,2]);
   paid.close();
   console.log("PASS durable item split: no charges before explicit tender, reload retains plan, distinct receipts and exact stock");
 } else {
 assert.equal(await page.locator("nav a[aria-current=page]").count(),1);
 const categoriesUi=page.getByRole("group",{name:"หมวดสินค้า"});
 const comb=page.getByRole("button").filter({hasText:"QA-COMB-002"});
 await categoriesUi.getByRole("button",{name:categories[4].name}).click();
 assert.equal(await comb.isDisabled(),true);
 await page.getByRole("checkbox",{name:"มีสต็อก"}).check();
 assert.match(await page.getByTestId("catalog-count").innerText(),/ไม่พบสินค้า/);
 await page.getByRole("checkbox",{name:"มีสต็อก"}).uncheck();
 await categoriesUi.getByRole("button",{name:"ทั้งหมด"}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
 for (const viewport of [{width:360,height:640},{width:1280,height:900}]) {
   await page.setViewportSize(viewport);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth), true, "till has no horizontal page overflow");
   const narrow = viewport.width < 740;
   assert.equal(await page.getByTestId("cart-jump").isVisible(),narrow);
   const catalog = await page.locator(".nl-products").boundingBox();
   const ticket = await page.locator("#pos-cart").boundingBox();
   assert.ok(catalog && ticket);
   assert.equal(ticket.x >= catalog.x + catalog.width, !narrow, "catalog and cart follow viewport layout");
   if (!narrow) await page.screenshot({path:join(out,"n-light-register-desktop-qa.png"),fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:join(out,"n-light-register-qa.png"),fullPage:true});
 assert.ok((await page.getByTestId("cart-jump").boundingBox())!.height >= 44);
 await page.getByTestId("cart-jump").tap();
 assert.equal(new URL(page.url()).hash,"#pos-cart");
 const shiftTest=process.env.NLIGHT_QA_SHIFT==="1";
 const splitTest=process.env.NLIGHT_QA_SPLIT==="1";
 const denom=process.env.NLIGHT_QA_DENOM==="1";
 const float=denom?10025:10010;
 if(shiftTest){
   await page.goto(origin+base+"/shifts");
   await page.getByLabel("เงินทอนตั้งต้น (บาท)").fill((float/100).toFixed(2));
   await page.getByRole("button",{name:"เปิดกะ",exact:true}).click();
   await page.getByText(/เปิดกะอยู่/).waitFor();
   assert.equal(await page.getByRole("heading",{name:"กะล่าสุดทั้งหมด"}).count(),0);
   await page.goto(origin+base);
 }
 const openDisplay=page.getByTestId("open-customer-display");
 let [display]=await Promise.all([page.waitForEvent("popup"),openDisplay.click()]);
 let customerScreen=display.getByTestId("customer-display");
 await customerScreen.waitFor();
 assert.equal(display.url(),"about:blank");
 assert.match(await customerScreen.innerText(),/กำลังรอรายการ/);
 await search.fill(sku.sku);

 await page.getByRole("button").filter({hasText:sku.sku}).click();
 await customerScreen.getByText(sku.name,{exact:false}).waitFor();
 assert.match(await customerScreen.innerText(),/ยอดเบื้องต้น/);
 assert.equal(await display.locator("form, input, a").count(),0);
 const cashierOnlyCode="QA-PRIVATE-CODE";
 await page.getByTestId("seller-code").fill(cashierOnlyCode);
 const displayMarkup=await display.locator("html").innerHTML();
 for (const value of [cashierOnlyCode,cashier,"QA Cashier",sku.sku]) assert.ok(!displayMarkup.includes(value));
 await page.getByTestId("seller-code").fill("");
 if (process.env.NLIGHT_QA_PARK === "1") {
   const first = page;
   await first.getByTestId("cash").fill("999");
   await first.getByTestId("seller-code").fill("QA-CODE-DO-NOT-STORE");
   await first.getByTestId("park-bill").click();
   await first.getByTestId("resume-bill").waitFor();
   assert.equal(await first.getByTestId("cart").count(),0);
   const candidate = openDb(dbFile);
   assert.deepEqual(JSON.parse((candidate.prepare("SELECT basket FROM parked_carts").get() as {basket:string}).basket),[{sku:sku.sku,qty:1}]);
   assert.equal(stockLevels(candidate).get(sku.sku),3);
   candidate.close();
   const second = await ctx.newPage(); second.setDefaultTimeout(8500);
   await second.goto(origin+base+"/");
   await second.getByTestId("list-parked").click();
   await second.getByTestId("resume-bill").click();
   await second.getByTestId("cart").waitFor();
   assert.equal(await second.getByTestId("cash").inputValue(),"");
   assert.equal(await second.getByTestId("seller-code").inputValue(),"");
   await first.getByTestId("list-parked").click();
   await first.getByText("ไม่มีบิลพักที่เปิดได้",{exact:true}).waitFor();
   await display.close();
   page = second;
   [display]=await Promise.all([page.waitForEvent("popup"),page.getByTestId("open-customer-display").click()]);
   customerScreen=display.getByTestId("customer-display");
   await customerScreen.getByText(sku.name,{exact:false}).waitFor();
 }
 const wrap=process.env.NLIGHT_QA_RECOVERY==="1";
 if(wrap){
   await page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith("nlight-pos:cart-v1:")&&JSON.parse(sessionStorage.getItem(k)||"{}").lines?.length===1));
   await Promise.all([display.waitForEvent("close"),page.reload()]);
   await page.getByTestId("cart-recovery").waitFor();
   assert.equal(await page.getByTestId("cash").inputValue(),"");
 }
 const pay=page.getByTestId("checkout");await pay.click();
 if (!wrap) await customerScreen.getByText("ยอดชำระ",{exact:true}).waitFor();
 const total=page.getByTestId("total");
 const cashSale=sku.priceSatang-(splitTest?10000:0);
 if(splitTest){
   await page.getByText("สด + โอน",{exact:true}).click();
   await page.getByLabel("ยอดโอน (บาท)").fill("100");
   await page.getByLabel("รับเงินสด (บาท)").fill(((cashSale+2000)/100).toFixed(2));
   assert.equal(await pay.isEnabled(),false);
   await page.getByLabel("ตรวจสอบว่าได้รับยอดโอนนี้แล้ว").check();
 }else await page.getByTestId("cash").fill(((cashSale+2000)/100).toFixed(2));
 if(wrap){
   await page.route(origin+base,async route=>{
     if(route.request().method()!=="POST"){await route.continue();return;}
     const response=await route.fetch();assert.equal(response.status(),200);
     await route.abort("failed");
   });
 }
 const closeOnCheckout=wrap ? null : display.waitForEvent("close");
 await pay.click();
 if(closeOnCheckout) await closeOnCheckout;
 if(wrap){
   await page.getByTestId("recover-receipt").waitFor();
   assert.equal(await page.getByTestId("park-bill").isDisabled(),true);
   await page.unroute(origin+base);
   await page.reload();
   await page.getByTestId("recover-receipt").click();
 }
 await page.getByTestId("receipt").waitFor();
 if(wrap)assert.equal(new URL(page.url()).searchParams.get("dup"),"1");
 const no=(await page.getByTestId("receipt-no").innerText()).trim();assert.ok(no);
 const box=page.getByTestId("receipt");assert.ok((await box.innerText()).includes(sku.sku));
 const db=openDb(dbFile);const sale=getSale(db,no);
 assert.ok(sale);assert.equal(sale.lines.length,1);assert.equal(sale.lines[0].sku,sku.sku);
 assert.equal(sale.total_satang,sku.priceSatang);assert.equal(sale.change_satang,2000);
 if(splitTest){assert.equal(sale.payment_method,"split");assert.ok((await box.innerText()).includes("100"));}
 assert.equal(stockLevels(db).get(sku.sku),2);assert.equal((db.prepare("select count(*) as count from sales").get() as {count:number}).count,1);db.close();
 await box.screenshot({path:join(out,"n-light-qa-receipt.png")});
 if(shiftTest){
   await page.goto(origin+base+"/shifts");
   if(denom&&splitTest){
     await page.getByRole("button",{name:"นับแยกธนบัตรและเหรียญ"}).click();
     for(const [label,count] of [["ธนบัตร 100 บาท",1],["ธนบัตร 20 บาท",2],["เหรียญ 5 บาท",1],["เหรียญ 2 บาท",2],["เหรียญ 25 สตางค์",1]] as const)
       await page.getByLabel(label,{exact:true}).fill(String(count));
   }else await page.getByLabel("เงินสดที่นับได้จริง (บาท)").fill(((float+cashSale)/100).toFixed(2));
   await page.getByRole("button",{name:"ยืนยันปิดกะ",exact:true}).click();
   await page.getByText(/ยอดตรง/).waitFor();
   const q=openDb(dbFile);
   const one=q.prepare("SELECT s.pos_shift_id,s.total_satang,p.expected_at_close_satang,p.counted_satang FROM sales s JOIN pos_shifts p ON p.id=s.pos_shift_id").get() as any;
   assert.equal(one.total_satang,sku.priceSatang);
   assert.equal(one.expected_at_close_satang,float+cashSale);
   assert.equal(one.counted_satang,one.expected_at_close_satang);
   q.close();
   console.log("PASS cross-module: sale attributed to shift, opening float + net sale, reconciled cash");
 }
 await page.locator('nav a').filter({hasText:/^ขาย$/}).click();
 await page.getByTestId("pos-search").fill(sku.sku);
 await page.getByRole("button").filter({hasText:sku.sku}).click();
 const [offlineDisplay]=await Promise.all([page.waitForEvent("popup"),page.getByTestId("open-customer-display").click()]);
 await offlineDisplay.getByTestId("customer-display").waitFor();
 await Promise.all([offlineDisplay.waitForEvent("close"),page.evaluate(() => window.dispatchEvent(new Event("offline")))]);
 const [logoutDisplay]=await Promise.all([page.waitForEvent("popup"),page.getByTestId("open-customer-display").click()]);
 await logoutDisplay.getByTestId("customer-display").getByText(sku.name,{exact:false}).waitFor();
 await Promise.all([logoutDisplay.waitForEvent("close"),page.waitForURL("**/login"),page.locator("header form button").click()]);
 assert.equal(await page.getByTestId("open-customer-display").count(),0);
 const result={customerDisplay:"PASS",status:"PASS",recovery:wrap,verifiedShift:shiftTest,verifiedSplit:splitTest,testOnly:true,receipt:no,totalSatang:sale.total_satang,changeSatang:sale.change_satang,stockBefore:3,stockAfter:2,saleCount:1};
 writeFileSync(join(out,"n-light-qa-receipt.json"),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));
 }
} finally {
 await browser?.close();
 if(app.exitCode===null&&app.signalCode===null){const closed=new Promise(r=>app.once("exit",r));app.kill();await Promise.race([closed,new Promise(r=>setTimeout(r,3000))]);}
}
