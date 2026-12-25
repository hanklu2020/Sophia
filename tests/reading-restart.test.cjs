"use strict";
// Full source import and offline process restart on an isolated browser profile.
// No imported books or user records are included in the repository or artifacts.
const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),"sophia-restart-"));
 const options={headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"],viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 const url=process.env.SOPHIA_URL||"http://127.0.0.1:8765/Sophia/";
 let context,errors=[];
 try {
  context=await chromium.launchPersistentContext(profile,options);
  const page=context.pages()[0];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>typeof state!=="undefined"&&state);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  for(const lang of ["eng","zho","jpn","kor","spa"]){
   const meta=await page.evaluate(async lang=>{await importMormonEdition(lang);const m=await readingDB.get(mormonKey(lang,"meta"));return [m.chapters,m.verses]},lang);
   assert.deepEqual(meta,[239,6604]);console.log("PASS persistent browser import",lang);
  }
  for(const id of ["0052","0201","0027","0294"]){
   const stats=await page.evaluate(async id=>{const b=readingStories.find(b=>b.id===id);for(const [lang] of scriptureLanguages)await loadStoryText(b,lang);for(let n=0;n<=b.pages;n++)await loadStoryImage(b,n);return [b.pages+1,await readingDB.get(storyImageKey(b,b.pages)).then(x=>x.size)]},id);
   assert.ok(stats[1]>0);console.log("PASS persistent browser story",id,stats[0],"images");
  }
  // Commit the synthetic preference and favorite before comparing stored backups.
  await page.evaluate(async()=>{state.homeView="scriptures";state.cards[0].favorite=true;await commitScriptureShelf({...getScriptureShelf(),visible:["eng","zho","jpn","kor","spa"]});});
  const before=await page.evaluate(()=>JSON.stringify(makeFullBackup(state)));
  await context.close();context=undefined;console.log("PASS complete browser process closed");
  context=await chromium.launchPersistentContext(profile,options);
  await context.setOffline(true);
  const again=context.pages()[0];again.on("pageerror",e=>errors.push(e.message));let external=0;again.on("request",r=>{if(r.url().startsWith("https:"))external++});
  await again.goto(url);await again.waitForFunction(()=>typeof state!=="undefined"&&state);
  assert.ok((await again.evaluate(()=>JSON.stringify(makeFullBackup(state))))===before,"persisted backup mismatch");
  const data=await again.evaluate(async()=>{let verse=0,story=0,images=0;for(const [lang] of scriptureLanguages){const meta=await readingDB.get(mormonKey(lang,"meta"));verse+=meta.verses;for(const b of readingStories){const t=await loadStoryText(b,lang);if(t.pages.length===b.pages)story++;}const chapter=await localMormonChapter("/scriptures/bofm/1-ne/1",lang);if(chapter.length!==20)throw Error("chapter loss");}for(const b of readingStories)for(let n=0;n<=b.pages;n++){const image=await loadStoryImage(b,n);if(image.size>0)images++;}return {verse,story,images}});
  assert.deepEqual(data,{verse:33020,story:20,images:66});
  await again.evaluate(()=>{state.homeView="scriptures";scriptureReading=true;render();});
  await again.getByRole("button",{name:"辛波薇亞",exact:true}).click();await again.waitForFunction(()=>!scriptureRequest&&scriptureActiveChapter?.units.p1.eng);await again.waitForFunction(()=>document.querySelector(".reading-picture")?.naturalWidth>0);
  assert.equal(await again.locator(".scripture-excerpt").count(),80);
  assert.equal(external,0);assert.deepEqual(errors,[]);
  console.log("PASS offline cold restart: 33,020 verse-language records, 20 story-language editions, 66 images, full user backup unchanged, zero external requests");
 }finally{if(context)await context.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1});
