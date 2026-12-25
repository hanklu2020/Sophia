"use strict";
// Exercise the real browser WASM through the exact production candidate function.
const {chromium,webkit}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const dir=path.resolve("."),meta=JSON.parse(fs.readFileSync("language-assets/ko-engine-2.1.0/engine.json"));
const source=fs.readFileSync("multilingual-worker.js","utf8");
const start=source.indexOf("let koreanEngine;"),end=source.indexOf("async function lookup(",start);
assert.ok(start>=0&&end>start);
const server=http.createServer((req,res)=>{
 if(req.url==="/"){res.setHeader("Content-Type","text/html");res.end("<!doctype html><title>Real Korean engine</title>");return;}
 if(req.url==="/engine.js"){res.setHeader("Content-Type","text/javascript");res.end('const ROOT=new URL("/language-assets/",location.href);\n'+source.slice(start,end)+'\nexport {koEngine,koreanCandidates};');return;}
 const p=path.resolve(dir,"."+req.url);if(!p.startsWith(dir+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end();}
 res.setHeader("Content-Type",p.endsWith(".wasm")?"application/wasm":p.endsWith(".js")?"text/javascript":"application/json");fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 for(const type of [chromium,webkit]){
  const browser=await type.launch();
  try{
   const p=await browser.newPage();await p.goto("http://127.0.0.1:"+server.address().port);
   const results=await p.evaluate(async()=>{const m=await import("/engine.js"),t=await m.koEngine();return Promise.all(["먹었어요","학교에서","듣고","좋아합니다"].map(async s=>({surface:s,tokens:t.tokenize(s),...await m.koreanCandidates(s)})));});
   console.log(type.name(),JSON.stringify(results));
   for(const [i,lemma] of ["먹다","학교","듣다","좋아하다"].entries()){assert.equal(results[i].warning,"");assert.ok(results[i].keys.includes(lemma),results[i].surface+" missing "+lemma);}
   console.log("PASS",type.name(),"real Lindera",meta.version,"Korean morphology");
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
