"use strict";
// Real 0.4.2 -> 0.4.3 -> 0.4.2 on SAME origin. Wait for the installed SW,
// then close all old clients before opening the next shell. No storage clearing.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),os=require("node:os");
const baseline=path.resolve(process.env.SOPHIA_BASELINE||"/tmp/sophia-042"),candidate=process.cwd();
let root=baseline;
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",".png":"image/png",".wasm":"application/wasm"};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,"http://localhost").pathname;
 const loc=path.resolve(root,"."+ (pathname==="/"?"/index.html":pathname));
 if(!loc.startsWith(root+path.sep)||!fs.existsSync(loc)||!fs.statSync(loc).isFile()){res.writeHead(404);return res.end();}
 res.setHeader("Content-Type",mime[path.extname(loc)]||"application/octet-stream");
 res.setHeader("Cache-Control","no-store");fs.createReadStream(loc).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port+"/";
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),"sophia-upgrade-"));
 let ctx,page;
 const open=async version=>{
    const p=await ctx.newPage();await p.goto(url);
    await p.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
    await p.evaluate(()=>navigator.serviceWorker.ready);
    await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    assert.equal(await p.locator("meta[name=sophia-version]").getAttribute("content"),version);
    return p;
 };
 const switchVersion=async(newRoot,version)=>{
    root=newRoot;
    await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
    await page.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.waiting),null,{timeout:60000});
    await page.close(); // no old client may pin the previous shell
    // Wait for the old registration to finish activating, avoiding a navigation race.
    for(let i=0;i<12;i++){
       const p=await ctx.newPage();await p.goto(url);
       if(await p.locator("meta[name=sophia-version]").getAttribute("content")===version){
          await p.waitForFunction(()=>typeof state!=="undefined"&&state!=null);return p;
       }
       await p.close();await new Promise(r=>setTimeout(r,150));
    }
    throw Error("New shell never activated: "+version);
 };
 try{
    ctx=await chromium.launchPersistentContext(profile,{headless:true,args:["--no-sandbox"],viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    for(const p of ctx.pages())await p.close();
    page=await open("0.4.2");
    const before=await page.evaluate(async()=>{
      const card={id:"upgrade-fixture",context:"Synthetic existing sentence",favorite:true,versions:[makeVersion("en","I went to work."),makeVersion("ja","行きました。",{ruby:[{start:0,end:1,reading:"い"}]})]};
      state.cards.unshift(card);state.layout.unshift(card.id);state.homeView="library";state.active="en";language="en";state.notes=true;state.rubies=true;
      const path="/scriptures/bofm/1-ne/3",span="p7",id=scriptureKey({path,span,lang:"eng"});
      state.scriptureShelf={entries:[{id,path,origin:"eng",variants:{eng:{span,verified:true,snapshot:{text:"I will go and do.",ruby:[]}}}}],visible:["eng"]};
      await save();return JSON.stringify(makeFullBackup(state));
    });
    page=await switchVersion(candidate,"0.4.3");
    assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before);
    assert.equal(await page.evaluate(()=>state.cards.find(c=>c.id==="upgrade-fixture").favorite),true);
    await page.getByRole("button",{name:"核心詞彙 100",exact:true}).click();
    assert.equal(await page.locator(".core-overview .core-cell").count(),100);
    console.log("PASS actual 0.4.2 -> 0.4.3 same-origin shell activation, byte-identical backup, core 100");
    page=await switchVersion(baseline,"0.4.2");
    assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before);
    console.log("PASS actual rollback to 0.4.2, byte-identical backup");
 }finally{if(ctx)await ctx.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
