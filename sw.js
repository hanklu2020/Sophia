"use strict";
importScripts("offline-assets.js");
const CACHE="sophia-shell-0.4.3";
const SHELL=CACHE+"/";
const ROOT=new URL("./",self.location.href);
const paths=["index.html","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","mark.png","style.css","storage.js","speech.js","pwa.js","data.js","book.js","scenes.js","arrange.js","generate.js","import.js","complete.js","practice.js","scripture-catalog.js","reading-store.js","reading-stories.js","scripture-remote.js","scriptures.js","backup.js","core-lexicon.js","core-lexicon-ui.js","offline-assets.js","japanese-language.js","japanese-worker.js","multilingual-language.js","multilingual-worker.js","app.js"];
const assets=new Set(paths.map(path=>new URL(path,ROOT).href));
self.addEventListener("install",event=>event.waitUntil((async()=>{
    // Commit complete shell to IndexedDB before activation. CacheStorage is only a compatibility fallback.
    for(let i=0;i<paths.length;i+=4)await Promise.all(paths.slice(i,i+4).map(async path=>{
        const url=new URL(path,ROOT),r=await fetch(url,{cache:"reload"});
        if(!r.ok)throw Error("Offline shell: "+path);
        await sophiaOfflineAssets.saveResponse(SHELL+url.href,r);
    }));
})()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
    const request=event.request;
    if(request.method!=="GET")return;
    const navigation=request.mode==="navigate"&&(request.url===ROOT.href||request.url===new URL("index.html",ROOT).href);
    if(request.url.startsWith(new URL("japanese-assets/kuromoji-0.1.2/",ROOT).href)||request.url.startsWith(new URL("language-assets/ko-engine-2.1.0/",ROOT).href)){
        event.respondWith((async()=>{
            const key="engine/"+request.url;
            const value=await sophiaOfflineAssets.get(key).catch(()=>null);
            if(value)return sophiaOfflineAssets.response(value);
            // Retain and reuse any legacy downloaded engine files, but don't rely on that cache for durability.
            const cached=await caches.match(request).catch(()=>null);
            const r=cached||await fetch(request);
            if(r.ok)await sophiaOfflineAssets.saveResponse(key,r.clone());
            return r;
        })());return;
    }
    if(!navigation&&!assets.has(request.url))return;
    event.respondWith((async()=>{
        const url=navigation?new URL("index.html",ROOT).href:request.url;
        const value=await sophiaOfflineAssets.get(SHELL+url).catch(()=>null);
        if(value)return sophiaOfflineAssets.response(value);
        const cached=await (await caches.open(CACHE)).match(url).catch(()=>null);
        if(cached)return cached;
        const r=await fetch(request);
        if(r.ok)await sophiaOfflineAssets.saveResponse(SHELL+url,r.clone());
        return r;
    })());
});

