"use strict";
importScripts("offline-assets.js");
const ROOT=new URL("language-assets/",self.location.href);
const CONFIG=Object.freeze({
    es:{source:"English Wiktionary via Kaikki",license:"CC BY-SA 4.0",minimum:30000},
    ko:{source:"National Institute of Korean Language / Korean Basic Dictionary",license:"CC BY-SA 2.0 KR",minimum:15000}
});
const remote="https://raw.githubusercontent.com/hanklu2020/Sophia/dictionary-data/language-assets/";
const installing=new Map(),checked=new Map(),memory=new Map();
const norm=(s,lang)=>s.normalize("NFC").toLocaleLowerCase(lang);
const keyHash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(Math.imul(h,31)+s.charCodeAt(i))>>>0;return h%64;};
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const ptr=lang=>"multilingual/v1/active/"+lang;
const fileKey=(lang,m,f)=>"multilingual/v1/"+lang+"/"+m.version+"/"+f.name;
async function request(url){
    const c=new AbortController(), timer=setTimeout(()=>c.abort(),30000);
    try{const r=await fetch(url,{cache:"no-store",signal:c.signal});if(!r.ok)throw Error("字典資料尚未發布或無法下載。");return r;}
    finally{clearTimeout(timer);}
}
async function validate(lang,m){
    const c=CONFIG[lang];
    if(!m||m.lang!==lang||m.source!==c.source||m.license!==c.license||
        !Number.isSafeInteger(m.keys)||m.keys<c.minimum||!Array.isArray(m.files)||m.files.length!==64||
        m.files.some((f,i)=>f.name!==String(i).padStart(2,"0")+".json.gz"||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>8000000))
        throw Error("字典來源或檔案清單無效。");
    const version=await sha(new TextEncoder().encode(JSON.stringify(m.files.map(f=>[f.name,f.sha256,f.bytes]))));
    return {...m,version};
}
async function file(lang,m,f,base){
    const k=fileKey(lang,m,f),old=await sophiaOfflineAssets.get(k);
    if(old?.body?.byteLength===f.bytes&&await sha(old.body)===f.sha256)return old.body;
    if(!base)throw Error("本機字典檔案不完整。");
    const b=await (await request(new URL(f.name,base))).arrayBuffer();
    if(b.byteLength!==f.bytes||await sha(b)!==f.sha256)throw Error("字典校驗失敗，保留上一版本。");
    await sophiaOfflineAssets.put(k,{body:b,type:"application/gzip"});return b;
}
async function complete(lang,m,base,notify){
    let done=0;
    for(let i=0;i<m.files.length;i+=3)await Promise.all(m.files.slice(i,i+3).map(async f=>{
        await file(lang,m,f,base);notify?.({done:++done,total:m.files.length});
    }));
}
async function install(lang,force,notify){
    if(installing.has(lang))return installing.get(lang);
    const p=(async()=>{
        let old=await sophiaOfflineAssets.get(ptr(lang));
        if(old?.active){try{const v=await validate(lang,old.active);if(v.version!==old.active.version)old=null;}catch{old=null;}}
        if(old&&!force&&(self.navigator?.onLine===false||Date.now()-Math.max(old.checkedAt||0,checked.get(lang)||0)<86400000))return {...old.active,deferred:false};
        const bases=[new URL(lang+"/",remote),new URL(lang+"/",ROOT)];
        let error;
        for(const base of bases){
            // Once installed, never downgrade to the bundled snapshot after a failed refresh.
            if(old&&base.href.startsWith(ROOT.href))break;
            try{
                const m=await validate(lang,await (await request(new URL("manifest.json",base))).json());
                await complete(lang,m,base,notify);
                await sophiaOfflineAssets.put(ptr(lang),{active:m,previous:old?.active.version===m.version?(old.previous||null):(old?.active||null),checkedAt:Date.now()});
                checked.set(lang,Date.now());return m;
            }catch(e){error=e;}
        }
        if(old){checked.set(lang,Date.now());return {...old.active,deferred:true};}
        throw error||Error("請連線下載字典。");
    })().finally(()=>installing.delete(lang));
    installing.set(lang,p);return p;
}
async function shard(lang,m,key){
    const f=m.files[keyHash(key)],id=fileKey(lang,m,f);
    if(memory.has(id))return memory.get(id);
    const buf=await file(lang,m,f,null);
    const data=JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
    memory.set(id,data);if(memory.size>12)memory.delete(memory.keys().next().value);
    return data;
}
let koreanEngine;
async function koEngine(){
    if(!koreanEngine)koreanEngine=(async()=>{
        // Only Korean engine assets, never the CJK bundle.
        const base=new URL("ko-engine-6.0.0/",ROOT);
        const meta=await (await fetch(new URL("engine.json",base))).json();
        if(!/^[a-zA-Z0-9_-]+\.js$/.test(meta.js)||!/^[a-zA-Z0-9_-]+\.wasm$/.test(meta.wasm))throw Error("韓文引擎清單異常。");
        const mod=await import(new URL(meta.js,base).href);
        const response=await fetch(new URL(meta.wasm,base));if(!response.ok)throw Error("韓文引擎未下載。");
        await mod.default(await response.arrayBuffer());
        const expected=["metadata.json","dict.trie","dict.valsidx","dict.vals","dict.wordsidx","dict.words","matrix.mtx","char_def.bin","unk.bin"];
        if(meta.version!=="6.0.0"||JSON.stringify(meta.files)!==JSON.stringify(expected))throw Error("韓文形態字典版本異常。");
        const bytes=await Promise.all(expected.map(async name=>{
            const r=await fetch(new URL(name,base));if(!r.ok)throw Error("韓文形態字典未下載。");
            return new Uint8Array(await r.arrayBuffer());
        }));
        const dict=mod.loadDictionaryFromBytes(...bytes);
        const b=new mod.TokenizerBuilder();b.setDictionaryInstance(dict);
        b.setMode(mod.Mode?.normal?mod.Mode.normal():"normal");
        const t=b.build();b.free?.();return t;
    })().catch(e=>{koreanEngine=null;throw e;});
    return koreanEngine;
}
async function koreanCandidates(surface){
    const out=new Set([surface]);let warning="";
    try{
        const t=await koEngine();
        const tokens=t.tokenize(surface),parts=[];
        for(const raw of tokens){
            const d=raw.details||[],pos=d[0]||"",word=raw.text||raw.surface||"";
            // ko-dic's inflection expression is preferred to the conjugated surface.
            const pieces=String(d[7]||"").split("+").map(p=>p.split("/")).filter(([w,p])=>w&&p);
            parts.push(...(pieces.length?pieces:[[word,pos]]));
        }
        const stem=w=>w.endsWith("다")?w:w+"다";
        // Candidate compounds span token boundaries, not just one token's expression.
        // Only registered bilingual dictionary headwords will be returned by lookup.
        for(let i=0;i<parts.length-1;i++){
            const [w,p]=parts[i], [v,q]=parts[i+1];
            if(/^NN/.test(p)&&/^XS[VA]$/.test(q))out.add(stem(w+v));
            if(i+2<parts.length&&/^(VV|VA|VX)$/.test(p)&&q==="EC"&&/^(아|어|여|게|지)$/.test(v)){
                const [h,hp]=parts[i+2];
                if(/^(VV|VA|VX)$/.test(hp))out.add(stem(w+v+h));
            }
        }
        for(const [w,p] of parts){
            if(!w||!p)continue;
            if(/^(VV|VA|VX|XSV|XSA)$/.test(p))out.add(stem(w));
            else if(/^(NNG|NNP|NNB|NP|NR|MAG|MAJ|MM|IC)$/.test(p))out.add(w);
        }
    }catch{warning="韓文形態引擎尚未可用；目前只查詢原文及字典已收錄的詞形。";}
    return {keys:[...out],warning};
}
async function lookup(lang,surface,notify){
    const saved=await sophiaOfflineAssets.get(ptr(lang));
    let m;
    if(saved?.active){
        try{m=await validate(lang,saved.active);if(m.version!==saved.active.version)m=null;}catch{}
    }
    if(!m)m=await install(lang,false,notify);
    else if(self.navigator?.onLine!==false)install(lang,false).catch(()=>{});
    const word=norm(surface,lang);
    const analyzed=lang==="ko"?await koreanCandidates(word):{keys:[word],warning:""};
    async function lemmaEntries(snapshot,key){
        const bucket=await shard(lang,snapshot,key);
        return (Object.hasOwn(bucket,key)?bucket[key]:[]).filter(x=>x.gloss);
    }
    async function collect(snapshot){
    const results=new Map();
    for(const key of analyzed.keys){
        const bucket=await shard(lang,snapshot,key);
        const records=Object.hasOwn(bucket,key)?bucket[key]:[];
        for(const e of records){
            const direct=e.gloss? [e] : (await lemmaEntries(snapshot,e.lemma));
            for(const d of direct)results.set(JSON.stringify(d),d);
        }
    }
    return [...results.values()].slice(0,30);
    }
    let entries;
    try{entries=await collect(m);}
    catch(error){
        // An incomplete/evicted active version must not destroy the previous usable snapshot.
        if(!saved?.previous)throw error;
        const previous=await validate(lang,saved.previous);
        if(previous.version!==saved.previous.version)throw error;
        entries=await collect(previous);
        m=previous;analyzed.warning=[analyzed.warning,"已使用上一個完整字典版本。"].filter(Boolean).join(" ");
    }
    return {entries,source:m.source,license:m.license,warning:analyzed.warning};
}
self.onmessage=async({data:{id,lang,action,payload}})=>{
    const notify=progress=>self.postMessage({id,progress});
    try{
        if(!Object.hasOwn(CONFIG,lang))throw Error("此語言不提供一般字典。");
        let result;
        if(action==="install"){
            result=await install(lang,!!payload?.force,notify);
            if(lang==="ko")await koEngine(); // settings completion requires the morphology engine
        }else if(action==="lookup"&&typeof payload==="string"&&payload.length<=200)result=await lookup(lang,payload,notify);
        else throw Error("無效查詢。");
        self.postMessage({id,result});
    }catch(e){self.postMessage({id,error:e.message||String(e)});}
};
