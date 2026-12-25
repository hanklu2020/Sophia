"use strict";
// The only analyzer. All article text stays on this device.
const VERSION="kuromoji-0.1.2-r3", ROOT=new URL("japanese-assets/",self.location.href);
const ASSET_CACHE="sophia-japanese-assets-v1";
const dicFiles=["base","cc","check","tid","tid_map","tid_pos","unk","unk_char","unk_compat","unk_invoke","unk_map","unk_pos"].map(x=>"kuromoji-0.1.2/dict/"+x+".dat.gz");
const engineFiles=["kuromoji-0.1.2/kuromoji.js",...dicFiles];
const LOCAL_DICT=new URL("jmdict/",ROOT).href;
const UPDATE_DICT="https://raw.githubusercontent.com/hanklu2020/Sophia/dictionary-data/japanese-assets/jmdict/";
const POINTER="jmdict-active-v2", CHECK_INTERVAL=24*60*60*1000;
const DICT_PREFIX="sophia-jmdict-v2-";
let engine,manifest,installing,dbPromise;
let checkedAt=0;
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
async function sha256(buf){
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf)),b=>b.toString(16).padStart(2,"0")).join("");
}
async function validateManifest(m,base){
    if(!m||m.source!=="https://www.edrdg.org/pub/Nihongo/JMdict_e.gz"||m.license!=="CC BY-SA 4.0"||
       !/^[0-9a-f]{64}$/.test(m.sha256)||!Number.isSafeInteger(m.keys)||m.keys<100000||
       !Array.isArray(m.files)||m.files.length!==64||
       m.files.some((f,i)=>f.name!==String(i).padStart(2,"0")+".json.gz"||!/^[0-9a-f]{64}$/.test(f.sha256)||
           !Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>5_000_000))throw Error("字典版本或檔案清單無效。");
    const version=await sha256(new TextEncoder().encode(JSON.stringify(m.files.map(f=>[f.name,f.sha256,f.bytes]))));
    return {...m,base,version};
}
async function fetchManifest(base){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    let r;try{r=await fetch(new URL("manifest.json",base),{cache:"no-store",signal:controller.signal});}
    finally{clearTimeout(timer);}
    if(!r.ok)throw Error("尚未取得日文字典版本。");
    return validateManifest(await r.json(),base);
}
async function activePointer(){
    const p=await db("readonly",s=>s.get(POINTER)).catch(()=>null);
    if(!p?.active)return null;
    try{
        const m=await validateManifest(p.active,p.active.base===UPDATE_DICT?UPDATE_DICT:LOCAL_DICT);
        if(m.version!==p.active.version)return null;
        checkedAt=Math.max(checkedAt,p.checkedAt||0);
        return {...p,active:m};
    }catch{return null;}
}
async function dictionaryManifest(){
    if(!manifest)manifest=(async()=>{
        const p=await activePointer();
        if(p)return p.active;
        return fetchManifest(LOCAL_DICT);
    })().catch(e=>{manifest=null;throw e;});
    return manifest;
}
async function verifiedDictionaryFile(m,f,allowNetwork=true){
    const cache=await caches.open(DICT_PREFIX+m.version),url=new URL(f.name,m.base);
    // The cache key is independent of the download host, but the cache name is content-addressed.
    const key=new URL(f.name,LOCAL_DICT);
    for(let attempt=0;attempt<2;attempt++){
        const cached=await cache.match(key);
        if(cached){
            const buf=await cached.arrayBuffer();
            if(buf.byteLength===f.bytes&&await sha256(buf)===f.sha256)return buf;
            await cache.delete(key);
        }
        if(!allowNetwork)throw Error("本機字典檔案不完整。");
        const r=await fetch(url,{cache:"no-store"});
        if(!r.ok)throw Error("字典下載未完成。");
        const buf=await r.arrayBuffer();
        if(buf.byteLength===f.bytes&&await sha256(buf)===f.sha256){
            await cache.put(key,new Response(buf,{headers:{"Content-Type":"application/gzip"}}));
            return buf;
        }
    }
    throw Error("字典校驗失敗，保留上一個可用版本。");
}
async function cacheComplete(m,notify){
    for(let i=0;i<m.files.length;i+=4){
        await Promise.all(m.files.slice(i,i+4).map(f=>verifiedDictionaryFile(m,f)));
        notify?.(Math.min(i+4,m.files.length),m.files.length);
    }
}
async function commitDictionary(m,previous,when){
    // The only publish point: all files have passed size and SHA-256 checks first.
    await db("readwrite",s=>s.put({active:m,previous,checkedAt:when},POINTER));
    manifest=Promise.resolve(m);checkedAt=when;
    // Keep both current and last good version; no article or user database is touched.
    const keep=new Set([DICT_PREFIX+m.version,previous&&DICT_PREFIX+previous.version]);
    try{for(const name of await caches.keys())if(name.startsWith(DICT_PREFIX)&&!keep.has(name))await caches.delete(name);}catch{}
}
async function installDictionary(notify,force=false){
    if(installing)return installing;
    installing=(async()=>{
        let p=await activePointer(),m=await dictionaryManifest();
        if(!p){
            await cacheComplete(m,notify);
            await commitDictionary(m,null,0);
            p={active:m,previous:null,checkedAt:0};
        }else{
            // A pointer is committed only for complete files. Repair any later eviction before claiming offline readiness.
            const cache=await caches.open(DICT_PREFIX+p.active.version);
            const keys=await cache.keys();
            if(keys.length!==64)await cacheComplete(p.active,notify);
            m=p.active;
        }
        if(!force&&Date.now()-Math.max(checkedAt,p.checkedAt||0)<CHECK_INTERVAL)
            return {keys:m.keys,sha256:m.sha256,version:m.version,updated:false};
        try{
            const candidate=await fetchManifest(UPDATE_DICT);
            if(candidate.version!==m.version){
                await cacheComplete(candidate,notify);
                await commitDictionary(candidate,m,Date.now());
                return {keys:candidate.keys,sha256:candidate.sha256,version:candidate.version,updated:true};
            }
            await db("readwrite",s=>s.put({...p,active:m,checkedAt:Date.now()},POINTER));
            checkedAt=Date.now();
        }catch(error){
            // A failed or interrupted refresh never changes the active pointer.
            checkedAt=Date.now(); // throttle this session; next launch may retry.
            return {keys:m.keys,sha256:m.sha256,version:m.version,updated:false,deferred:true};
        }
        return {keys:m.keys,sha256:m.sha256,version:m.version,updated:false};
    })().finally(()=>{installing=null;});
    return installing;
}
async function readShard(key,m){
    const id=keyHash(key),cacheKey=m.version+":"+id;
    if(!shards.has(cacheKey)){
        const f=m.files[id],buf=await verifiedDictionaryFile(m,f);
        const stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
        const data=await new Response(stream).json();
        shards.set(cacheKey,data);
        if(shards.size>6)shards.delete(shards.keys().next().value);
    }
    return shards.get(cacheKey)[key]||[];
}
async function lookup(token){
    // Match written form and dictionary form. Readings of conjugated forms are not dictionary-form readings.
    const keys=[...new Set([token.lemma,token.surface])].filter(Boolean);
    const entries=new Map(),m=await dictionaryManifest();
    for(const key of keys){
        for(const [id,reads,senses,spellings] of await readShard(key,m)){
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
        else if(action==="install"||action==="prepare"){
            if(action==="prepare")await analyzer();
            result=await installDictionary((done,total)=>self.postMessage({id,progress:{done,total}}),payload?.force===true);
        }
        else throw Error("未知操作");
        self.postMessage({id,result});
    }catch(e){self.postMessage({id,error:e?.message||String(e)});}
};
