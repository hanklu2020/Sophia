"use strict";
// Run in a complete checkout served locally. Requires actual official EPUB and
// open-license story fixtures outside the repository and a Chromium executable.
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 let network=0;
 await context.route("https://media.ldscdn.org/**",async route=>{
   network++;
   if(route.request().url().endsWith("-eng.epub"))
     await route.fulfill({path:process.env.SOPHIA_EPUB_FIXTURES+"/eng.epub",headers:{"access-control-allow-origin":"*","content-type":"application/epub+zip"}});
   else await route.abort();
 });
 await context.route("https://global-asp.github.io/**",async route=>{
   network++;const m=/\/stories\/(\w+)\/(\d{4})\/$/.exec(route.request().url());
   const lang=m&&{zh:"zho",en:"eng",ja:"jpn",ko:"kor",es:"spa"}[m[1]];
   if(!m||!lang)return route.abort();
   await route.fulfill({path:process.env.SOPHIA_STORY_FIXTURES+"/"+m[2]+"-"+lang+".html",headers:{"access-control-allow-origin":"*","content-type":"text/html"}});
 });
 await context.route("https://raw.githubusercontent.com/global-asp/gsn-imagebank/**",async route=>{
   network++;const m=/\/(\d{4})\/(\d{2})\.jpg$/.exec(route.request().url());
   const file=m&&process.env.SOPHIA_STORY_IMAGES+"/"+m[1]+"-"+m[2]+".jpg";
   if(!file||!fs.existsSync(file))return route.abort();
   await route.fulfill({path:file,headers:{"access-control-allow-origin":"*","content-type":"image/jpeg"}});
 });
 try{
   await page.goto(process.env.SOPHIA_URL||"http://127.0.0.1:8765/");
   await page.waitForFunction(()=>typeof state!=="undefined"&&state);
   await page.evaluate(()=>navigator.serviceWorker.ready);
   await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
   await page.evaluate(async()=>{await commitScriptureShelf({...getScriptureShelf(),visible:["eng","zho"]});state.homeView="scriptures";scriptureReading=true;render();});
   assert.deepEqual(await page.locator(".reading-tile strong").allTextContents(),["摩爾門經","辛波薇亞","驢孩子","決定","奶奶的香蕉"]);
   await page.getByRole("button",{name:"摩爾門經",exact:true}).click();
   await page.getByRole("button",{name:/尼腓一書/}).click();
   await page.getByRole("button",{name:/第 1 章/}).first().click();
   await page.waitForFunction(()=>!scriptureRequest && scriptureActiveChapter?.units.p1.eng);
   assert.ok(await page.locator(".scripture-excerpt").count()===20);
   assert.match(await page.locator(".scripture-network-status").innerText(),/繁體中文/);
   console.log("PASS English chapter remains readable when Chinese download fails");
   await page.evaluate(async()=>{await commitScriptureShelf({...getScriptureShelf(),visible:["eng"]});clearScriptureLoad();scriptureBrowsePath=null;scriptureCatalogPage=null;render();});
   await page.getByRole("button",{name:"辛波薇亞",exact:true}).click();
   await page.waitForFunction(()=>!scriptureRequest&&scriptureActiveChapter?.units.p1.eng);
   await page.getByRole("button",{name:"匯入五語及插畫",exact:true}).click();
   await page.waitForFunction(()=>!readingImportBusy&&!scriptureRequest,{},{timeout:120000});
   await page.waitForFunction(async()=>!!(await readingDB.get(storyImageKey(readingStories[0],1))));
   const stored=await page.evaluate(async()=>Promise.all(scriptureLanguages.map(([lang])=>readingDB.get(storyKey(readingStories[0],lang)))).then(x=>x.filter(Boolean).length));
   assert.equal(stored,5);
   await page.waitForFunction(()=>document.querySelector(".reading-picture")?.naturalWidth>0);
   await page.getByRole("button",{name:"插畫",exact:true}).click();
   assert.equal(await page.locator(".reading-picture").count(),0);
   await page.getByRole("button",{name:"插畫",exact:true}).click();
   await page.locator(".scripture-bookmark").first().click();
   await page.waitForFunction(()=>!scriptureCommitPending);
   await context.setOffline(true);
   await page.reload();
   await page.waitForFunction(()=>typeof state!=="undefined"&&state);
   assert.ok(await page.evaluate(()=>getScriptureShelf().entries.some(x=>x.path===storyPath(readingStories[0]))));
   await page.evaluate(()=>{state.homeView="scriptures";scriptureReading=true;render();});
   await page.getByRole("button",{name:"辛波薇亞",exact:true}).click();
   await page.waitForFunction(()=>!scriptureRequest&&scriptureActiveChapter?.units.p1.eng);
   await page.waitForFunction(()=>document.querySelector(".reading-picture")?.naturalWidth>0);
   assert.equal(await page.locator(".scripture-excerpt").count(),16);
   await page.evaluate(()=>openScriptureReader("/scriptures/bofm/1-ne/1"));
   await page.waitForFunction(()=>!scriptureRequest&&scriptureActiveChapter?.units.p1.eng);
   assert.equal(await page.locator(".scripture-excerpt").count(),20);
   assert.deepEqual(errors,[]);
   console.log("PASS five-language story import, image toggle, bookmark, offline reload and cached chapter; no page errors");
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
