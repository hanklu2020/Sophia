"use strict";
const {chromium,webkit}=require("playwright");
const webkitRun=process.env.SOPHIA_BROWSER==="webkit",browserType=webkitRun?webkit:chromium;
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),"sophia-ja-"));
 const options={headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:webkitRun?[]:["--no-sandbox"],viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 const url=process.env.SOPHIA_URL||"http://127.0.0.1:8765/Sophia/";
 let context;const errors=[];
 try{
  context=await browserType.launchPersistentContext(profile,options);
  let page=context.pages()[0];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>typeof state!=="undefined"&&state);await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const text="お父さんが遅く帰ってきました。特別な人に会いました。";
  const result=await page.evaluate(t=>japaneseAnalyze(t),text);
  console.log("real tokens",result.tokens.map(x=>x.surface+":"+x.reading).join(" "));
  assert.ok(result.ruby.some(r=>text.slice(r.start,r.end)==="帰"&&r.reading==="かえ"));
  assert.ok(result.ruby.some(r=>text.slice(r.start,r.end)==="特別"&&r.reading==="とくべつ"));
  const counter=await page.evaluate(()=>japaneseAnalyze("一人で二日間読んだ。"));
  assert.ok(counter.tokens.some(t=>t.surface==="一人"&&t.reading==="ひとり"));
  assert.ok(counter.tokens.some(t=>t.surface==="二日"&&t.reading==="ふつか"));
  const token=result.tokens.find(x=>x.surface==="特別");assert.ok(token);
  const entries=await page.evaluate(t=>japaneseRequest("lookup",t),token);
  assert.ok(entries.some(e=>e.senses.some(s=>s.gloss.join(" ").includes("special"))));
  const installed=await page.evaluate(()=>japaneseRequest("install",null));assert.ok(installed.keys>100000);console.log("PASS complete dictionary downloaded",installed.keys);
  await page.evaluate(async text=>{
    state.cards[0].favorite=true;await save();
    await commitScriptureShelf({...getScriptureShelf(),rubies:true,visible:["jpn"]});
    const v={id:"fixture",text,language:"ja",locale:"ja-JP",ruby:[{start:0,end:3,reading:"おとう",manual:true}]};
    const p=sentence(node("p","sentence"),v,true,true);p.id="test-ja";app.append(p);
    return JSON.stringify(makeFullBackup(state));
  },text);
  await page.waitForFunction(()=>document.querySelector("#test-ja .japanese-word-link"));
  assert.ok(await page.locator("#test-ja ruby rt").count()>0);
  assert.equal(await page.locator("#test-ja rt").first().textContent(),"おとう");
  const actual=await page.locator("#test-ja").evaluate(p=>{const q=p.cloneNode(true);q.querySelectorAll("rt").forEach(x=>x.remove());return q.textContent});
  assert.equal(actual,text);
  await page.getByRole("button",{name:"查詢詞彙：特別",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector(".japanese-entry")?.textContent.includes("special"));
  await page.getByRole("button",{name:"關閉",exact:true}).click();
  assert.ok(await page.locator("#test-ja .core-word-link").count()>0);
  await page.evaluate(async text=>{
    const current=getScriptureShelf();
    await commitScriptureShelf({...current,rubies:false,storyPictures:false});
    state.homeView="scriptures";scriptureReading=true;
    const path=storyPath(readingStories[0]);scriptureBrowsePath=path;
    scriptureActiveChapter={path,units:{p1:{jpn:{text,ruby:[]}}},errors:{}};
    render();
  },text);
  await page.waitForFunction(()=>document.querySelector(".scripture-excerpt"));
  assert.equal(await page.locator(".scripture-excerpt rt").count(),0);
  await page.getByRole("button",{name:"振假名",exact:true}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll(".scripture-excerpt rt")].some(rt=>rt.textContent==="とくべつ"));
  await page.getByRole("button",{name:"振假名",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.scripture-language-bar button[aria-pressed="false"]')&&document.querySelectorAll(".scripture-excerpt rt").length===0);
  assert.equal(await page.locator(".scripture-excerpt rt").count(),0);
  console.log("PASS real reader toolbar toggles generated ruby in both directions");
  const finalBackup=await page.evaluate(()=>JSON.stringify(makeFullBackup(state)));
  await context.close();context=undefined;
  if(webkitRun){
    // WebKit's automation offline flag can reject navigation before service worker interception.
    // Shut down the dedicated test origin instead: the HTTP transport must really be unreachable.
    const pid=Number(process.env.SOPHIA_TEST_HTTP_PID);
    assert.ok(Number.isSafeInteger(pid)&&pid>1,"WebKit test requires its dedicated HTTP process PID");
    process.kill(pid,"SIGTERM");
    for(let i=0;i<30;i++){
        try{await fetch(url,{signal:AbortSignal.timeout(250)});}
        catch{break;}
        await new Promise(r=>setTimeout(r,100));
        if(i===29)throw Error("Test HTTP origin did not shut down");
    }
    console.log("PASS WebKit cold restart with actual origin unavailable");
  }
  context=await browserType.launchPersistentContext(profile,options);
  if(!webkitRun)await context.setOffline(true);page=context.pages()[0];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>typeof state!=="undefined"&&state);
  assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),finalBackup);
  const again=await page.evaluate(async text=>{
   const a=await japaneseAnalyze(text);
   const b=await japaneseAnalyze("明日、学校で勉強します。");
   const e=await japaneseRequest("lookup",a.tokens.find(t=>t.surface==="特別"));
   return {a,b,e};
  },text);
  assert.deepEqual(again.a,result);assert.ok(again.b.ruby.length);assert.deepEqual(again.e,entries);
  assert.deepEqual(errors,[]);console.log("PASS offline cold restart, new text, lookup, source ruby, core markers, unchanged user backup");
 }finally{if(context)await context.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
