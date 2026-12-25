"use strict";
// True dictionary assets built from public source required. No synthetic glosses.
// Dedicated HTTP origin is closed between browser processes, so offline is real.
const {chromium,webkit}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http");
const browserType=process.env.SOPHIA_BROWSER==="webkit"?webkit:chromium;
const lang=process.env.SOPHIA_LANG;
assert.ok(["es","ko"].includes(lang));
const dir=path.resolve(".");
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",".png":"image/png",".wasm":"application/wasm",".gz":"application/gzip"};
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,"http://localhost").pathname.replace(/^\/Sophia\//,"");
 const loc=path.resolve(dir,name||"index.html");
 if(!loc.startsWith(dir+path.sep)||!fs.existsSync(loc)||!fs.statSync(loc).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader("Content-Type",mime[path.extname(loc)]||"application/octet-stream");res.setHeader("Cache-Control","no-store");
 fs.createReadStream(loc).pipe(res);
});
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),"sophia-multi-"));
 const options={headless:true,args:browserType===chromium?["--no-sandbox"]:[],viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 let context; const errors=[];
 try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/Sophia/";
  context=await browserType.launchPersistentContext(profile,options);
  const start=async()=>{const p=context.pages()[0];p.on("pageerror",e=>errors.push(e.message));await p.goto(url);await p.waitForFunction(()=>typeof state!=="undefined"&&state);return p;};
  let page=await start();
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const manifest=JSON.parse(fs.readFileSync("language-assets/"+lang+"/manifest.json"));
  const installed=await page.evaluate(l=>multilingualRequest(l,"install",{force:true}),lang);
  assert.equal(installed.keys,manifest.keys);assert.equal(installed.source,manifest.source);
  console.log("PASS",lang,"real dictionary installed",installed.keys,"lookup keys; expected",manifest.headwords,"headwords");
  const cases=lang==="es"?[["hablábamos","hablar"],["fui","ir"],["comieron","comer"],["montaña","montaña"]]:[["먹었어요","먹다"],["학교에서","학교"],["듣고","듣다"],["좋아합니다","좋아하다"]];
  for(const [surface,lemma] of cases){
   const result=await page.evaluate(([l,s])=>multilingualRequest(l,"lookup",s),[lang,surface]);
   assert.equal(result.warning,"",surface+" morphology warning");
   assert.ok(result.entries.some(e=>e.lemma===lemma&&e.gloss.length),surface+" -> "+lemma+" not found: "+JSON.stringify(result.entries.map(e=>e.lemma)));
   console.log("PASS",surface,lemma);
  }
  const before=await page.evaluate(async()=>{
    state.cards[0].favorite=true;await save();return JSON.stringify(makeFullBackup(state));
  });
  const sample=lang==="es"?"montaña":"학교";
  await page.evaluate(([l,s])=>{const p=node("p","sentence");coreRenderSentence(p,{text:s,language:l,ruby:[]},false,true);p.id="multi-fixture";app.append(p);},[lang,sample]);
  await page.getByRole("button",{name:"查詢詞彙："+sample,exact:true}).click();
  await page.waitForFunction(()=>document.querySelector(".japanese-entry")?.textContent.length);
  await page.getByRole("button",{name:"關閉",exact:true}).click();
  const excluded=await page.evaluate(async()=>{const out=[];for(const lang of ["en","zh"])try{await multilingualRequest(lang,"lookup","x");out.push(false);}catch{out.push(true);}return out;});
  assert.deepEqual(excluded,[true,true]);
  await context.close();context=undefined;
  await new Promise(resolve=>server.close(resolve));
  context=await browserType.launchPersistentContext(profile,options);
  await context.setOffline(true).catch(()=>{});
  // WebKit offline flag sometimes blocks navigation before SW; unavailable origin alone is sufficient.
  if(browserType===webkit)await context.setOffline(false).catch(()=>{});
  page=await start();
  const offline=await page.evaluate(([l,s])=>multilingualRequest(l,"lookup",s),[lang,cases[0][0]]);
  assert.equal(offline.warning,"");assert.ok(offline.entries.some(e=>e.lemma===cases[0][1]));
  assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before);
  assert.deepEqual(errors,[]);
  console.log("PASS real origin unavailable; browser-process cold restart, offline lookup and identical backup",lang,process.env.SOPHIA_BROWSER||"chromium");
 }finally{if(context)await context.close();if(server.listening)await new Promise(resolve=>server.close(resolve));fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
