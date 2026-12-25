"use strict";
const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),zlib=require("node:zlib"),crypto=require("node:crypto");
(async()=>{
 const dir=path.join(process.cwd(),"japanese-assets/jmdict");
 const original=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json")));
 const candidate=structuredClone(original);
 // Repack authentic existing data, producing a different version without invented definitions.
 const changed=candidate.files[1],bytes=zlib.gzipSync(zlib.gunzipSync(fs.readFileSync(path.join(dir,changed.name))),{level:1});
 changed.bytes=bytes.length;changed.sha256=crypto.createHash("sha256").update(bytes).digest("hex");
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),"sophia-update-"));
 const options={headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"],viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 const url=process.env.SOPHIA_URL||"http://127.0.0.1:8765/Sophia/";
 const remote="https://raw.githubusercontent.com/hanklu2020/Sophia/dictionary-data/japanese-assets/jmdict/";
 let context,mode="unavailable",requests=0;
 try{
  context=await chromium.launchPersistentContext(profile,options);
  await context.route(remote+"**",async route=>{
   requests++;const file=route.request().url().split("/").pop();
   const headers={"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"};
   if(mode==="unavailable")return route.fulfill({status:503,headers,body:"Unavailable"});
   if(file==="manifest.json")return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(candidate)});
   if(!candidate.files.some(f=>f.name===file))return route.fulfill({status:404,headers});
   if(mode==="broken"&&file===changed.name)return route.fulfill({status:200,headers,body:Buffer.from("damaged")});
   return route.fulfill({status:200,headers,contentType:"application/gzip",body:file===changed.name?bytes:fs.readFileSync(path.join(dir,file))});
  });
  let page=context.pages()[0];
  await page.goto(url);await page.waitForFunction(()=>typeof state!=="undefined"&&state);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const token={lemma:"特別",surface:"特別",reading:"とくべつ"};
  const old=await page.evaluate(()=>japaneseRequest("install",{force:true}));
  assert.ok(old.version);assert.ok(old.deferred);assert.ok(requests>0,"remote was checked");
  const before=await page.evaluate(async token=>{state.cards[0].favorite=true;await save();return {lookup:await japaneseRequest("lookup",token),backup:JSON.stringify(makeFullBackup(state))}},token);
  assert.ok(before.lookup.length);
  mode="broken";
  const broken=await page.evaluate(()=>japaneseRequest("install",{force:true}));
  assert.equal(broken.version,old.version);assert.ok(broken.deferred);assert.equal(broken.updated,false);
  assert.deepEqual(await page.evaluate(t=>japaneseRequest("lookup",t),token),before.lookup);
  console.log("PASS incomplete/corrupted update retains complete old dictionary");
  mode="valid";
  const next=await page.evaluate(()=>japaneseRequest("install",{force:true}));
  assert.equal(next.updated,true);assert.notEqual(next.version,old.version);
  assert.deepEqual(await page.evaluate(t=>japaneseRequest("lookup",t),token),before.lookup);
  const names=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("sophia-offline-assets",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return new Promise((resolve,reject)=>{const r=db.transaction("files","readonly").objectStore("files").getAllKeys();r.onsuccess=()=>{db.close();resolve(r.result);};r.onerror=()=>reject(r.error);});
  });
  assert.equal(names.filter(n=>n.startsWith("dict/v2/"+old.version+"/")).length,64);
  assert.equal(names.filter(n=>n.startsWith("dict/v2/"+next.version+"/")).length,64);
  assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before.backup);
  await context.close();context=undefined;
  context=await chromium.launchPersistentContext(profile,options);
  await context.setOffline(true);page=context.pages()[0];await page.goto(url);await page.waitForFunction(()=>typeof state!=="undefined"&&state);
  const offline=await page.evaluate(()=>japaneseRequest("install",null));
  assert.equal(offline.version,next.version);
  assert.deepEqual(await page.evaluate(t=>japaneseRequest("lookup",t),token),before.lookup);
  assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before.backup);
  console.log("PASS verified refresh, atomic activation, previous version preserved, offline restart and identical backup");
 }finally{if(context)await context.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
