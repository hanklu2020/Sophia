"use strict";
// Exercise the actual old release on the same origin, then switch its served assets.
const {chromium}=require("playwright"), assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const baseline=process.env.SOPHIA_BASELINE;
if(!baseline)throw Error("SOPHIA_BASELINE must point at the unpacked old release source");
let root=path.resolve(baseline);
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",".png":"image/png"};
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  const loc=path.resolve(root,"."+ (pathname==="/"?"/index.html":pathname));
  if(!loc.startsWith(root+path.sep)||!fs.existsSync(loc)||!fs.statSync(loc).isFile()){res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type",mime[path.extname(loc)]||"application/octet-stream");
  res.setHeader("Cache-Control","no-store");fs.createReadStream(loc).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/";
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    let page=await ctx.newPage();
    await page.goto(url);
    await page.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
    assert.equal(await page.locator("meta[name=sophia-version]").getAttribute("content"),process.env.SOPHIA_BASELINE_VERSION||"0.3.3");
    const before=await page.evaluate(async()=>{
      const card={id:"upgrade-fixture",context:"Synthetic existing sentence",favorite:true,versions:[makeVersion("en","I went to work."),makeVersion("ja","行きました。",{ruby:[{start:0,end:1,reading:"い"}]})]};
      state.cards.unshift(card);state.layout.unshift(card.id);
      state.homeView="library";state.active="en";language="en";
      state.notes=true;state.rubies=true;
      const path="/scriptures/bofm/1-ne/3",span="p7",id=scriptureKey({path,span,lang:"eng"});
      state.scriptureShelf={entries:[{id,path,origin:"eng",variants:{eng:{span,verified:true,snapshot:{text:"I will go and do.",ruby:[]}}}}],visible:["eng"]};
      await save();return JSON.stringify(makeFullBackup(state));
    });
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.close();
    root=process.cwd();
    page=await ctx.newPage();
    await page.goto(url);
    await page.waitForFunction(()=>typeof core100!=="undefined"&&typeof state!=="undefined"&&state!=null);
    assert.equal(await page.locator("meta[name=sophia-version]").getAttribute("content"),process.env.SOPHIA_TARGET_VERSION||"0.4.2");
    assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before);
    assert.equal(await page.evaluate(()=>state.cards.find(c=>c.id==="upgrade-fixture").favorite),true);
    await page.getByRole("button",{name:"核心詞彙 100",exact:true}).click();
    assert.equal(await page.locator(".core-overview .core-cell").count(),100);
    await page.getByRole("button",{name:"閱讀詞彙標記：開啟",exact:true}).click();
    await page.evaluate(()=>saveQueue);
    const after=await page.evaluate(()=>{let b=makeFullBackup(state);delete b.book.coreWordMarks;return JSON.stringify(b);});
    assert.equal(after,before);
    console.log("PASS actual previous-release -> current upgrade on same origin; full backup, favorite, Japanese ruby, scripture and preferences preserved");
    if(process.env.SOPHIA_ROLLBACK==="1"){
      const savedAfter=await page.evaluate(()=>JSON.stringify(makeFullBackup(state)));
      // Wait for the new service worker to become active before exercising a real rollback.
      await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
      await page.close();
      page=await ctx.newPage();await page.goto(url);
      await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
      assert.equal(await page.locator("meta[name=sophia-version]").getAttribute("content"),"0.4.2");
      root=path.resolve(baseline);
      await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
      await page.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
      await page.close();
      page=await ctx.newPage();await page.goto(url);
      await page.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
      assert.equal(await page.locator("meta[name=sophia-version]").getAttribute("content"),process.env.SOPHIA_BASELINE_VERSION);
      assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),savedAfter);
      console.log("PASS rollback to actual 0.4.1 app shell on the same origin, full user data unchanged");
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
