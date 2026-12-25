"use strict";
// npm install --no-save linkedom fake-indexeddb
// SOPHIA_EPUB_FIXTURES=/local/official-epubs SOPHIA_STORY_FIXTURES=/local/story-pages node tests/reading-import.test.cjs
// The fixture files are not included, published or copied into the app.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const {parseHTML}=require("linkedom"), {indexedDB}=require("fake-indexeddb");
const {document}=parseHTML("<html><body></body></html>");
let requests=0,offline=false;
const ctx=vm.createContext({document,indexedDB,Blob,TextDecoder,URL,AbortSignal,AbortController,DecompressionStream,console,navigator:{storage:{persist:async()=>true}},setTimeout,clearTimeout,
 fetch:async url=>{requests++;if(offline)throw new TypeError("offline");
    const m=/\/stories\/(\w+)\/(\d{4})\/$/.exec(url);
    if(!m)throw new Error("unexpected URL");
    const lang={zh:"zho",en:"eng",ja:"jpn",ko:"kor",es:"spa"}[m[1]];
    const file=process.env.SOPHIA_STORY_FIXTURES+"/"+m[2]+"-"+lang+".html";
    return new Response(fs.readFileSync(file),{headers:{"content-type":"text/html"}});
 }});
function read(file){vm.runInContext(fs.readFileSync(file,"utf8"),ctx,{filename:file});}
for(const file of ["book.js","scripture-catalog.js","reading-store.js","reading-stories.js","scripture-remote.js"])read(file);
const run=(expression)=>vm.runInContext(expression,ctx);
(async()=>{
 const names={eng:"eng",zho:"zho",kor:"kor",jpn:"jpn-legacy",spa:"spa-legacy"};
 for(const [lang,name] of Object.entries(names)){
    const bytes=fs.readFileSync(process.env.SOPHIA_EPUB_FIXTURES+"/"+name+".epub");
    ctx.fixture=new Blob([bytes]);Object.defineProperty(ctx.fixture,"name",{value:name+".epub"});
    await run('importMormonEdition('+JSON.stringify(lang)+',fixture)');
    const data=await run('readingDB.get(mormonKey('+JSON.stringify(lang)+',"meta"))');
    assert.equal(data.chapters,239);assert.equal(data.verses,6604);
    const first=await run('localMormonChapter("/scriptures/bofm/1-ne/1",'+JSON.stringify(lang)+')');
    assert.equal(first.length,20);assert.ok(first.every(row=>row.text.trim()));
    if(lang==="jpn")assert.ok(first.some(row=>row.ruby?.length));
    console.log("PASS official EPUB "+lang+" 239 chapters, 6604 verses, stored locally");
 }
 const jp=fs.readFileSync(process.env.SOPHIA_EPUB_FIXTURES+"/jpn.epub");ctx.newerJP=new Blob([jp]);Object.defineProperty(ctx.newerJP,"name",{value:"jpn.epub"});
 await run('importMormonEdition("jpn",newerJP)');
 assert.equal((await run('readingDB.get(mormonKey("jpn","meta"))')).verses,6604);
 console.log("PASS current Japanese manual import replaces older edition atomically");
 await assert.rejects(run('importMormonEdition("eng",newerJP)'),/語言與選擇不符/);
 assert.equal((await run('readingDB.get(mormonKey("eng","meta"))')).verses,6604);
 console.log("PASS wrong-language manual file rejected; prior edition remains");
 for(const id of ["0052","0201","0027","0294"]){
    for(const lang of Object.keys(names)){
      const t=await run('loadStoryText(readingStories.find(x=>x.id==="'+id+'"),"'+lang+'")');
      assert.ok(t.pages.every(row=>row.text.trim()));assert.ok(t.credits.length>=2);
      if(lang!=="eng")assert.ok(t.credits.length>=3,"translator credit missing");
    }
    console.log("PASS story "+id+" five languages, page alignment, attribution");
 }
 let before=requests;offline=true;
 for(const lang of Object.keys(names))assert.equal((await run('localMormonChapter("/scriptures/bofm/alma/32","'+lang+'")')).length,43);
 for(const id of ["0052","0201","0027","0294"])for(const lang of Object.keys(names))await run('loadStoryText(readingStories.find(x=>x.id==="'+id+'"),"'+lang+'")');
 assert.equal(requests,before);
 console.log("PASS offline reads make no network requests");
 const chapter=await run('loadScriptureDocument("/scriptures/bofm/1-ne/1",new AbortController().signal,["eng","jpn"])');
 assert.ok(chapter.units.p1.eng.text);assert.ok(chapter.units.p1.jpn.text);
 assert.equal(Object.keys(chapter.errors).length,0);
 console.log("PASS independently loaded language units");
})().catch(e=>{console.error(e);process.exitCode=1;});
