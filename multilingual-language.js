"use strict";
// Only reading languages on this allowlist have a general dictionary.
const multilingualNames=Object.freeze({es:"西班牙語",ko:"韓文"});
function multilingualTokens(text,lang){
    if(!Object.hasOwn(multilingualNames,lang))return [];
    const pattern=lang==="es"?/[\p{Script=Latin}\p{M}]+(?:['’][\p{Script=Latin}\p{M}]+)*/gu:/[\p{Script=Hangul}]+/gu;
    return [...text.matchAll(pattern)].map(m=>({start:m.index,end:m.index+m[0].length,surface:m[0]}));
}
let multilingualWorker,multilingualSeq=0;
const multilingualJobs=new Map();
function multilingualRequest(lang,action,payload,progress){
    if(!Object.hasOwn(multilingualNames,lang))return Promise.reject(Error("此語言不提供一般字典。"));
    if(!multilingualWorker){
        multilingualWorker=new Worker("multilingual-worker.js");
        multilingualWorker.onmessage=({data:m})=>{
            const job=multilingualJobs.get(m.id);if(!job)return;
            if(m.progress){job.progress?.(m.progress);return;}
            multilingualJobs.delete(m.id);clearTimeout(job.timer);
            m.error?job.reject(Error(m.error)):job.resolve(m.result);
        };
        multilingualWorker.onerror=()=>{
            for(const job of multilingualJobs.values()){clearTimeout(job.timer);job.reject(Error("查詞引擎暫時無法使用。"));}
            multilingualJobs.clear();multilingualWorker.terminate();multilingualWorker=null;
        };
    }
    return new Promise((resolve,reject)=>{
        const id=++multilingualSeq;
        const timer=setTimeout(()=>{multilingualJobs.delete(id);reject(Error("字典下載逾時，請重試。"));},300000);
        multilingualJobs.set(id,{resolve,reject,progress,timer});
        multilingualWorker.postMessage({id,lang,action,payload});
    });
}
function multilingualOpenWord(lang,token,source){
    coreRememberFocus(source);
    const {body,dialog,header}=coreSheet(multilingualNames[lang]+"字典","card");
    coreExpandable(dialog,header);
    const status=node("p","hint","正在讀取本機字典…"), results=node("div","japanese-definitions");
    body.append(node("p","hint","一般詞彙 · 不計入核心 100 詞"),node("h2","japanese-headword",token.surface),status,results);
    async function load(){
        results.replaceChildren();
        navigator.storage?.persist?.().catch(()=>{});
        try{
            const data=await multilingualRequest(lang,"lookup",token.surface,p=>{if(body.isConnected)status.textContent="下載及校驗字典："+p.done+"/"+p.total;});
            if(!body.isConnected)return;
            status.textContent=data.entries.length?"英文／中文釋義 · 請依語境選擇":"找不到已確認詞義。";
            if(data.warning)results.append(node("p","hint",data.warning));
            for(const e of data.entries){
                const group=node("section","japanese-entry");
                group.append(node("strong","",e.lemma),node("p","hint",e.pos||""));
                const list=node("ol");for(const g of e.gloss)list.append(node("li","",g));
                group.append(list);results.append(group);
                const link=node("a","","原始詞條／授權");if(/^https:\/\/(en\.wiktionary\.org|krdict\.korean\.go\.kr)\//.test(e.url))link.href=e.url;link.target="_blank";link.rel="noopener noreferrer";group.append(link);
            }
            results.append(node("p","hint",data.source+" · "+data.license+" · 已儲存完整離線字典"));
        }catch(e){if(body.isConnected){status.textContent=e.message;results.append(button("重試","pill",load));}}
    }
    load();
}
function multilingualSettings(lang){
    const body=sheet(multilingualNames[lang]+"字典（離線）"),status=node("p","hint","首次連線下載，之後可離線使用。");
    const prepare=button("下載／檢查更新","primary",async()=>{
        prepare.disabled=true;navigator.storage?.persist?.().catch(()=>{});
        try{
            const r=await multilingualRequest(lang,"install",{force:true},p=>{if(body.isConnected)status.textContent="下載及校驗字典："+p.done+"/"+p.total;});
            status.textContent="完整字典已儲存（"+r.keys.toLocaleString()+" 個查詢鍵）。"+(r.deferred?" 無法檢查新版，保留可用版本。":"");
        }catch(e){status.textContent=e.message;}finally{prepare.disabled=false;}
    });
    body.append(status,prepare);
}
