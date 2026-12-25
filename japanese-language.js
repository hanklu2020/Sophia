"use strict";
// Shared, lazy language service. No changes to the original book or user storage.
let japaneseWorker,japaneseSeq=0;
const japanesePending=new Map(),japaneseInFlight=new Map(),japaneseMemory=new Map();
let japaneseWarning=false;
function japaneseRequest(action,payload,progress){
    if(!japaneseWorker){
        japaneseWorker=new Worker("japanese-worker.js");
        japaneseWorker.onmessage=({data:m})=>{
            const job=japanesePending.get(m.id);if(!job)return;
            if(m.progress){job.progress?.(m.progress);return;}
            japanesePending.delete(m.id);clearTimeout(job.timer);
            if(m.error)job.reject(Error(m.error));else job.resolve(m.result);
        };
        japaneseWorker.onerror=()=>{
            for(const job of japanesePending.values()){clearTimeout(job.timer);job.reject(Error("日文解析引擎暫時無法使用。"));}
            japanesePending.clear();japaneseWorker.terminate();japaneseWorker=null;
        };
    }
    const id=++japaneseSeq;
    return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{japanesePending.delete(id);reject(Error("字典載入逾時，請重試。"));},180000);
        japanesePending.set(id,{resolve,reject,progress,timer});japaneseWorker.postMessage({id,action,payload});
    });
}
function japaneseAnalyze(text){
    if(japaneseMemory.has(text))return Promise.resolve(japaneseMemory.get(text));
    if(japaneseInFlight.has(text))return japaneseInFlight.get(text);
    const result=japaneseRequest("analyze",text).then(data=>{
        japaneseMemory.set(text,data);
        if(japaneseMemory.size>200)japaneseMemory.delete(japaneseMemory.keys().next().value);
        japaneseWarning=false;
        return data;
    }).finally(()=>japaneseInFlight.delete(text));
    japaneseInFlight.set(text,result);return result;
}
function japaneseRuby(text,source,generated){
    const original=cleanRuby(source,text);
    const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
    return cleanRuby([...original,...generated.filter(m=>!original.some(o=>overlaps(o,m)))],text);
}
function japaneseEligible(t){
    return /^(名詞|動詞|形容詞|副詞|連体詞|接続詞|感動詞)$/.test(t.pos)&&/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t.surface);
}
let japaneseObserver;
const japaneseCallbacks=new WeakMap();
function japaneseEnhance(parent,version,showRuby,markCore){
    if(version.language!=="ja"||!version.text||!markCore)return;
    const run=()=>{
        const cached=japaneseMemory.get(version.text);
        const apply=data=>{
            if(!parent.isConnected)return;
            // Never replace a selected word while a user is selecting text or using a sheet.
            if(document.getSelection()?.toString()&&parent.contains(document.getSelection().anchorNode))return;
            parent.replaceChildren();
            coreRenderSentence(parent,version,showRuby,markCore,data);
            coreApplyMarkPreference(parent);
        };
        if(cached){queueMicrotask(()=>apply(cached));return;}
        japaneseAnalyze(version.text).then(apply).catch(()=>{
            if(!parent.isConnected)return;
            if(!japaneseWarning){
                japaneseWarning=true;
                toast("日文解析尚未下載或暫時失敗；連線後重新開啟文章即可重試。");
            }
        });
    };
    if("IntersectionObserver"in window){
        japaneseObserver??=new IntersectionObserver(entries=>{
            for(const e of entries)if(e.isIntersecting){
                japaneseObserver.unobserve(e.target);
                japaneseCallbacks.get(e.target)?.();japaneseCallbacks.delete(e.target);
            }
        },{rootMargin:"650px"});
        japaneseCallbacks.set(parent,run);japaneseObserver.observe(parent);
    }else setTimeout(run,0);
}
const japanesePOS={名詞:"名詞",動詞:"動詞",形容詞:"形容詞",副詞:"副詞",連体詞:"連體詞",接続詞:"連接詞",感動詞:"感嘆詞"};
function japaneseOpenWord(token,source){
    coreRememberFocus(source);
    const {body,dialog,header}=coreSheet("日文詞典","card");
    coreExpandable(dialog,header);
    body.append(node("p","hint","一般詞彙 · 不計入核心 100 詞"),
        node("h2","japanese-headword",token.lemma),
        node("p","core-occurrence",token.surface+(token.reading?" · "+token.reading:"")),
        node("p","hint",japanesePOS[token.pos]||token.pos||""));
    const results=node("div","japanese-definitions");
    const status=node("p","hint","正在讀取本機字典…");
    body.append(status,results);
    const credit=()=>put(node("p","hint japanese-credit"),
        document.createTextNode("字典：EDRDG / Jim Breen · JMdict（CC BY-SA 4.0） "),
        Object.assign(node("a","","來源及授權"),{href:"https://www.edrdg.org/edrdg/licence.html",target:"_blank",rel:"noopener noreferrer"}));
    body.append(credit());
    async function load(){
        if(!body.isConnected)return;
        status.textContent="正在讀取詞義…";results.replaceChildren();
        try{
            // The first lookup requests storage persistence and downloads all shards once.
            navigator.storage?.persist?.().catch(()=>{});
            const entries=await japaneseRequest("lookup",token);
            if(!body.isConnected)return;
            status.textContent=entries.length?"英文釋義 · 請依語境選擇":"找不到可確認的詞義；讀音及原形仍可使用。";
            for(const entry of entries){
                const group=node("section","japanese-entry");
                group.append(node("strong","",entry.reads.join("・")));
                const list=node("ol");
                for(const sense of entry.senses){
                    list.append(node("li","",sense.gloss.join("; ")));
                }
                group.append(list);results.append(group);
            }
            const info=node("p","hint","正在準備完整離線字典…");
            results.append(info);
            japaneseRequest("install",null,p=>{if(info.isConnected)info.textContent="下載離線字典："+p.done+"/"+p.total;}).then(result=>{
                if(info.isConnected)info.textContent=result.deferred?"完整離線字典已儲存；稍後再檢查新版。":result.updated?"字典已安全更新並儲存在本機。":"完整字典已儲存在本機。";
            }).catch(()=>{if(info.isConnected){info.textContent="完整字典尚未下載。";info.append(button("重試","pill",load));}});
        }catch(error){
            if(!body.isConnected)return;
            status.textContent="暫時無法讀取字典。請首次連線下載後再離線使用。";
            results.append(button("重試","pill",load));
        }
    }
    load();
}

function japaneseDictionarySettings(){
    const body=sheet("日文字典（離線）");
    const status=node("p","hint","首次連線下載，之後可離線使用。");
    const prepare=button("下載／檢查更新","primary",async()=>{
        prepare.disabled=true;
        status.textContent="正在準備日文解析引擎…";
        try{
            navigator.storage?.persist?.().catch(()=>{});
            const r=await japaneseRequest("prepare",{force:true},p=>{
                if(status.isConnected)status.textContent="下載及校驗字典："+p.done+"/"+p.total;
            });
            if(status.isConnected)status.textContent="完整離線字典已儲存（"+r.keys.toLocaleString()+" 個查詢鍵）。"+(r.deferred?"目前無法檢查新版，已保留可用版本。":"");
        }catch(error){if(status.isConnected)status.textContent=error.message+" 請連線後重試。";}
        finally{prepare.disabled=false;}
    });
    body.append(status,prepare,node("p","hint","JMdict · EDRDG / Jim Breen · CC BY-SA 4.0；每月更新資料，更新失敗時保留可用版本。"));
}
