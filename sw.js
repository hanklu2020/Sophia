"use strict";
const CACHE="sophia-shell-0.4.2-preview";
const ROOT=new URL("./",self.location.href);
const paths=["index.html","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","mark.png","style.css","storage.js","speech.js","pwa.js","data.js","book.js","scenes.js","arrange.js","generate.js","import.js","complete.js","practice.js","scripture-catalog.js","reading-store.js","reading-stories.js","scripture-remote.js","scriptures.js","backup.js","core-lexicon.js","core-lexicon-ui.js","japanese-language.js","japanese-worker.js","app.js"];
const assets=new Set(paths.map(path=>new URL(path,ROOT).href));
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...assets]))));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
    const request=event.request;
    if(request.method!=="GET")return;
    const navigation=request.mode==="navigate"&&(request.url===ROOT.href||request.url===new URL("index.html",ROOT).href);
    if(request.url.startsWith(new URL("japanese-assets/",ROOT).href)){
        event.respondWith((async()=>{
            const cache=await caches.open("sophia-japanese-assets-v1");
            const cached=await cache.match(request);
            if(cached)return cached;
            const response=await fetch(request);
            if(response.ok)await cache.put(request,response.clone());
            return response;
        })());return;
    }
    if(!navigation&&!assets.has(request.url))return;
    event.respondWith(fetch(request).catch(async()=>{
        const cache=await caches.open(CACHE);
        return (await cache.match(navigation?new URL("index.html",ROOT).href:request.url))||Response.error();
    }));
});

