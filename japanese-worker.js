"use strict";
// The only analyzer. All article text stays on this device.
const VERSION="kuromoji-0.1.2-r3", ROOT=new URL("japanese-assets/",self.location.href);
const ASSET_CACHE="sophia-japanese-assets-v1";
const dicFiles=["base","cc","check","tid","tid_map","tid_pos","unk","unk_char","unk_compat","unk_invoke","unk_map","unk_pos"].map(x=>"kuromoji-0.1.2/dict/"+x+".dat.gz");
const engineFiles=["kuromoji-0.1.2/kuromoji.js",...dicFiles];
let engine,manifest,installing,dbPromise;
const shards=new Map();
const hira=s=>String(s||"").replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const han=/[\p{Script=Han}々〆]/u;
function keyHash(s){let h=0;for(let i=0;i<s.length;i++)h=(Math.imul(h,31)+s.charCodeAt(i))>>>0;return h%64;}
async function asset(path){
    const url=new URL(path,ROOT),cache=await caches.open(ASSET_CACHE);
    let r=await cache.match(url);
    if(!r){r=await fetch(url,{cache:"no-cache"});if(!r.ok)throw Error("日文字典尚未下載："+path);await cache.put(url,r.clone());}
    return r;
}
async function analyzer(){
    if(!engine)engine=(async()=>{
        // Ensure every file survives a cold restart even if the first visit was not controlled by the SW.
        for(let i=0;i<engineFiles.length;i+=3)await Promise.all(engineFiles.slice(i,i+3).map(asset));
        if(!self.kuromoji)importScripts(new URL(engineFiles[0],ROOT).href);
        return new Promise((resolve,reject)=>kuromoji.builder({dicPath:new URL("kuromoji-0.1.2/dict/",ROOT).pathname}).build((e,t)=>e?reject(Error(String(e))):resolve(t)));
    })().catch(e=>{engine=null;throw e;});
    return engine;
}
function openDB(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
        const r=indexedDB.open("sophia-japanese-derived",1);
        r.onupgradeneeded=()=>r.result.createObjectStore("analysis");
        r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    }).catch(e=>{dbPromise=null;throw e;});
    return dbPromise;
}
async function db(mode,action){
    const d=await openDB();return new Promise((resolve,reject)=>{
        const tx=d.transaction("analysis",mode),r=action(tx.objectStore("analysis"));
        tx.oncomplete=()=>resolve(r.result);tx.onabort=tx.onerror=()=>reject(tx.error);
    });
}
function rubyFor(token){
    const {surface,reading,start}=token;
    if(!reading||!han.test(surface)||!/^([ぁ-ゖー]+)$/u.test(reading))return [];
    const parts=surface.match(/[\p{Script=Han}々〆]+|[^\p{Script=Han}々〆]+/gu)||[];
    const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    // Match kana already printed in the source; annotate only the kanji runs.
    const captures=new RegExp("^"+parts.map(p=>han.test(p)?"(.+?)":escape(hira(p))).join("")+"$","u").exec(reading);
    if(!captures)return [];
    let offset=start,i=1;const marks=[];
    for(const p of parts){if(han.test(p))marks.push({start:offset,end:offset+p.length,reading:captures[i++]});offset+=p.length;}
    return marks;
}
async function analyze(text){
    if(typeof text!=="string"||text.length>100000)throw Error("文章過長，請分段閱讀。");
    const key=VERSION+"\n"+text;
    const old=await db("readonly",s=>s.get(key)).catch(()=>null);
    if(old)return old;
    const t=await analyzer();let cursor=0;const tokens=[];
    for(const raw of t.tokenize(text)){
        const surface=raw.surface_form,start=text.indexOf(surface,cursor);
        if(start<0)continue;
        cursor=start+surface.length;
        tokens.push({start,end:cursor,surface,lemma:raw.basic_form&&raw.basic_form!=="*"?raw.basic_form:surface,
            reading:raw.word_type==="KNOWN"?hira(raw.reading):"",pos:raw.pos,detail:raw.pos_detail_1,known:raw.word_type==="KNOWN"});
    }
    // Ordinary irregular counters are a language rule, not per-book annotations.
    const irregular={"一人":"ひとり","二人":"ふたり","二日":"ふつか","三日":"みっか","四日":"よっか","五日":"いつか","六日":"むいか","七日":"なのか","八日":"ようか","九日":"ここのか","十日":"とおか"};
    const merged=[];
    for(let i=0;i<tokens.length;i++){
        const a=tokens[i],b=tokens[i+1],prev=tokens[i-1];
        const duration=b?.surface==="日間";
        const key=a.surface+(duration?"日":b?.surface||"");
        if(a.detail==="数"&&b?.detail==="接尾"&&a.end===b.start&&irregular[key]&&!(prev?.detail==="数"&&prev.end===a.start)){
            merged.push({...a,end:b.end-(duration?1:0),surface:key,lemma:key,reading:irregular[key],detail:"一般",known:true});
            if(duration)merged.push({...b,start:b.end-1,surface:"間",lemma:"間",reading:"かん"});
            i++;
        }else merged.push(a);
    }
    const data={tokens:merged,ruby:merged.flatMap(rubyFor)};
    await db("readwrite",s=>s.put(data,key)).catch(()=>{});
    return data;
}
async function dictionaryManifest(){
    if(!manifest)manifest=asset("jmdict/manifest.json").then(r=>r.json()).catch(e=>{manifest=null;throw e;});
    return manifest;
}
async function installDictionary(notify){
    if(!installing)installing=(async()=>{
        const m=await dictionaryManifest();
        for(let i=0;i<m.files.length;i+=4){
            await Promise.all(m.files.slice(i,i+4).map(verifiedDictionaryFile));
            notify?.(Math.min(i+4,m.files.length),m.files.length);
        }
        return {keys:m.keys,sha256:m.sha256};
    })().catch(e=>{installing=null;throw e;});
    return installing;
}
async function verifiedDictionaryFile(f){
    const path="jmdict/"+f.name;
    for(let attempt=0;attempt<2;attempt++){
        const r=await asset(path),buf=await r.arrayBuffer();
        const actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf)),b=>b.toString(16).padStart(2,"0")).join("");
        if(actual===f.sha256)return buf;
        await (await caches.open(ASSET_CACHE)).delete(new URL(path,ROOT));
    }
    throw Error("字典校驗失敗，請重新下載。");
}
async function readShard(key){
    const id=keyHash(key);
    if(!shards.has(id)){
        const m=await dictionaryManifest(),f=m.files[id];
        const buf=await verifiedDictionaryFile(f);
        const stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
        const data=await new Response(stream).json();
        shards.set(id,data);
        if(shards.size>6)shards.delete(shards.keys().next().value);
    }
    return shards.get(id)[key]||[];
}
async function lookup(token){
    // Match written form and dictionary form. Readings of conjugated forms are not dictionary-form readings.
    const keys=[...new Set([token.lemma,token.surface])].filter(Boolean);
    const entries=new Map();
    for(const key of keys){
        for(const [id,reads,senses,spellings] of await readShard(key)){
            if(entries.has(id))continue;
            const exact=token.lemma===token.surface&&token.reading;
            const matching=exact?senses.filter(s=>s[2].includes(token.reading)):senses;
            if(exact&&matching.length===0)continue;
            entries.set(id,{id,reads,spellings,senses:matching.map(([pos,gloss])=>({pos,gloss}))});
        }
    }
    return [...entries.values()];
}
self.onmessage=async ({data:{id,action,payload}})=>{
    try{
        let result;
        if(action==="analyze")result=await analyze(payload);
        else if(action==="lookup")result=await lookup(payload);
        else if(action==="install")result=await installDictionary((done,total)=>self.postMessage({id,progress:{done,total}}));
        else throw Error("未知操作");
        self.postMessage({id,result});
    }catch(e){self.postMessage({id,error:e?.message||String(e)});}
};
