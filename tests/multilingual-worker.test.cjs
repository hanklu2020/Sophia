"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),zlib=require("node:zlib"),{webcrypto,createHash}=require("node:crypto");
const data=new Map(),requests=[];
const hash=s=>createHash("sha256").update(s).digest("hex");
const keyHash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(Math.imul(h,31)+s.charCodeAt(i))>>>0;return h%64;};
const root="https://test.invalid/Sophia/",remote="https://raw.githubusercontent.com/hanklu2020/Sophia/dictionary-data/language-assets/";
let network=true,corrupt=false;
async function dataset(rev){
 const shards=Array.from({length:64},()=>({}));
 // Synthetic data tests transaction semantics only, never shipped.
 shards[keyHash("hablar")].hablar=[{lemma:"hablar",pos:"verb",gloss:[rev],url:"https://en.wiktionary.org/wiki/hablar#Spanish"}];
 shards[keyHash("hablábamos")].hablábamos=[{lemma:"hablar"}];
 const blobs=shards.map(x=>zlib.gzipSync(JSON.stringify(x)));
 const files=blobs.map((b,i)=>({name:String(i).padStart(2,"0")+".json.gz",bytes:b.length,sha256:hash(b)}));
 return {m:{lang:"es",source:"English Wiktionary via Kaikki",license:"CC BY-SA 4.0",keys:30000,files},blobs};
}
let fixture;
const navigator={onLine:true};
function worker(){
 const self={location:{href:root+"multilingual-worker.js"},navigator,postMessage(){}};
 const context=vm.createContext({self,importScripts(){},URL,AbortController,Response,Blob,DecompressionStream,TextEncoder,Uint8Array,crypto:webcrypto,setTimeout,clearTimeout,
  sophiaOfflineAssets:{get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)},
  fetch:async u=>{
   requests.push(String(u));if(!network)throw Error("offline");
   if(!String(u).startsWith(remote+"es/"))return new Response("",{status:404});
   const f=String(u).split("/").pop();if(f==="manifest.json")return Response.json(fixture.m);
   const n=parseInt(f);return new Response(corrupt&&n===9?Buffer.from("bad"):fixture.blobs[n]);
  }});
 vm.runInContext(fs.readFileSync("multilingual-worker.js","utf8"),context);
 return context;
}
(async()=>{
 fixture=await dataset("to speak");let w=worker();
 const first=await w.install("es",true);assert.equal(first.keys,30000);
 assert.equal((await w.lookup("es","hablábamos")).entries[0].gloss[0],"to speak");
 const active=data.get("multilingual/v1/active/es").active.version;
 fixture=await dataset("speak");corrupt=true;
 // Corrupt the changed shard, rather than an unchanged one.
 const changed=fixture.m.files.findIndex((f,i)=>f.sha256!==first.files[i].sha256);
 const realFetch=w.fetch;w.fetch=async u=>String(u).endsWith(fixture.m.files[changed].name)?new Response("bad"):realFetch(u);
 const bad=await w.install("es",true);assert.equal(bad.deferred,true);assert.equal(data.get("multilingual/v1/active/es").active.version,active);
 corrupt=false;w.fetch=realFetch;const next=await w.install("es",true);
 assert.notEqual(next.version,active);assert.equal(data.get("multilingual/v1/active/es").previous.version,active);
 network=false;navigator.onLine=false;const count=requests.length;
 w=worker();const result=await w.lookup("es","hablábamos");
 assert.equal(result.entries[0].gloss[0],"speak");assert.equal(requests.length,count);
 await w.self.onmessage({data:{id:1,lang:"zh",action:"lookup",payload:"hello"}});
 assert.equal(requests.length,count);
 console.log("PASS transactional update, corrupted snapshot rejected, previous retained, simulated offline worker restart, no Chinese requests");
})().catch(e=>{console.error(e);process.exitCode=1});
