// Standalone production smoke: read-only, isolated synthetic browser profiles.
'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const url='https://hanklu2020.github.io/Sophia/';
(async()=>{
 for(const browserType of [chromium,webkit]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sophia-prod-')); const options={headless:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  let ctx;
  try{
   ctx=await browserType.launchPersistentContext(dir,options);let page=ctx.pages()[0];
   await page.goto(url);await page.waitForFunction(()=>typeof state!=='undefined'&&state);
   await page.evaluate(()=>navigator.serviceWorker.ready);
   await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
   assert.match(await page.evaluate(async()=>await (await fetch('./sw.js',{cache:'no-store'})).text()),/sophia-shell-0\.4\.3/);
   for(const [lang,word,lemma,keys] of [['es','hablábamos','hablar',1275000],['ko','좋아합니다','좋아하다',87518]]){
    const result=await page.evaluate(l=>multilingualRequest(l,'install',{force:true}),lang);
    assert.equal(result.keys,keys);
    const lookup=await page.evaluate(([l,w])=>multilingualRequest(l,'lookup',w),[lang,word]);
    assert.equal(lookup.warning,'');assert.ok(lookup.entries.some(e=>e.lemma===lemma&&e.gloss?.length));
    console.log('PASS live',browserType.name(),lang,word,lemma);
   }
   const before=await page.evaluate(async()=>{state.cards[0].favorite=true;await save();return JSON.stringify(makeFullBackup(state));});
   await ctx.close();ctx=null;
   ctx=await browserType.launchPersistentContext(dir,options);
   await ctx.setOffline(true).catch(()=>{});
   page=ctx.pages()[0];
   // Chromium can navigate with offline service workers; WebKit offline navigation can fail
   // before reaching the SW, so do not claim a live WebKit offline restart from this smoke.
   if(browserType===chromium){
    await page.goto(url);await page.waitForFunction(()=>typeof state!=='undefined'&&state);
    assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),before);
    for(const [lang,word,lemma] of [['es','hablábamos','hablar'],['ko','좋아합니다','좋아하다']]){
     const result=await page.evaluate(([l,w])=>multilingualRequest(l,'lookup',w),[lang,word]);
     assert.equal(result.warning,'');assert.ok(result.entries.some(e=>e.lemma===lemma));
    }
    console.log('PASS live Chromium offline cold restart and identical test backup');
   }
  }finally{if(ctx)await ctx.close();fs.rmSync(dir,{recursive:true,force:true});}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
