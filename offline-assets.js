"use strict";
// A dedicated derived-file store shared by the Service Worker and Japanese worker.
// Never opens or modifies the user's learning, reading, or backup databases.
const sophiaOfflineAssets=(()=>{
    let opening;
    function open(){
        if(!opening)opening=new Promise((resolve,reject)=>{
            const r=indexedDB.open("sophia-offline-assets",1);
            r.onupgradeneeded=()=>r.result.createObjectStore("files");
            r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
            r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("離線儲存暫時忙碌。"));
        }).catch(e=>{opening=null;throw e;});
        return opening;
    }
    async function tx(mode,fn){
        const d=await open();
        return new Promise((resolve,reject)=>{
            const t=d.transaction("files",mode),r=fn(t.objectStore("files"));
            t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||Error("離線儲存失敗。"));
        });
    }
    return {
        get:key=>tx("readonly",s=>s.get(key)),
        put:(key,value)=>tx("readwrite",s=>s.put(value,key)),
        remove:key=>tx("readwrite",s=>s.delete(key)),
        keys:prefix=>tx("readonly",s=>s.getAllKeys(IDBKeyRange.bound(prefix,prefix+"\uffff"))),
        async saveResponse(key,response){
            const value={body:await response.arrayBuffer(),type:response.headers.get("content-type")||"application/octet-stream"};
            await this.put(key,value);return value;
        },
        response:value=>value?new Response(value.body,{headers:{"Content-Type":value.type}}):null
    };
})();
