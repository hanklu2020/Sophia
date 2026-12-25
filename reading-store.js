"use strict";
// Book data is deliberately separate from the user's existing learning/backup database.
const readingDB = (() => {
    let opening;
    function open() {
        if (!opening) opening = new Promise((resolve,reject) => {
            const req = indexedDB.open("sophia-readings",1);
            req.onupgradeneeded = () => req.result.createObjectStore("content");
            req.onsuccess = () => { const db=req.result; db.onversionchange=()=>{db.close(); opening=null;}; resolve(db); };
            req.onerror = () => {opening=null; reject(req.error);};
        });
        return opening;
    }
    async function get(key) {
        const db=await open();
        return new Promise((resolve,reject) => {
            const req=db.transaction("content").objectStore("content").get(key);
            req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
        });
    }
    async function write(entries) {
        const db=await open();
        return new Promise((resolve,reject) => {
            const tx=db.transaction("content","readwrite");
            tx.oncomplete=()=>resolve(); tx.onabort=()=>reject(tx.error || new Error("本機儲存失敗"));
            try { for (const [key,value] of entries) tx.objectStore("content").put(value,key); }
            catch(e) {tx.abort(); reject(e);}
        });
    }
    return {get,write,persist:async()=>{try{return await navigator.storage?.persist?.() || false;}catch{return false;}}};
})();
const mormonEditions = {
    eng:["2024","https://media.ldscdn.org/epub/scriptures/book-of-mormon/03990_2013-00-0000-book-of-mormon-34406-eng.epub"],
    zho:["2020","https://media.ldscdn.org/epub/lds-scriptures/book-of-mormon/06897_2018-00-0000-book-of-mormon-34406-zho.epub"],
    kor:["2020","https://media.ldscdn.org/epub/lds-scriptures/book-of-mormon/06897_2005-00-0000-book-of-mormon-34406-kor.epub"],
    jpn:["2020","https://media.ldscdn.org/epub/lds-scriptures/book-of-mormon/06897_2009-00-0000-book-of-mormon-34406-jpn.epub"],
    spa:["2019","https://media.ldscdn.org/epub/lds-scriptures/book-of-mormon/06897_2013-00-0000-book-of-mormon-34406-spa.epub"]
};
const mormonKey=(lang,path)=>"bofm/tree1/"+lang+"/"+path;
const readingDownloads=new Map();
function readingOnce(key, work) {
    if (!readingDownloads.has(key)) {
        const job=Promise.resolve().then(work).finally(()=>readingDownloads.delete(key));
        readingDownloads.set(key,job);
    }
    return readingDownloads.get(key);
}
async function readingFetch(url, limit, kind="bytes") {
    const signal=AbortSignal.timeout(180000);
    const response=await fetch(url,{signal,credentials:"omit",cache:"no-store"});
    if (!response.ok) throw new Error("來源暫時無法下載 ("+response.status+")");
    const declared=Number(response.headers.get("content-length"));
    if (declared>limit) throw new Error("檔案超出大小限制");
    const reader=response.body.getReader(), chunks=[]; let size=0;
    try {while (true) {const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new Error("檔案超出大小限制");chunks.push(value);}}
    finally {await reader.cancel().catch(()=>{});}
    const blob=new Blob(chunks,{type:response.headers.get("content-type")||""});
    return kind==="blob"?blob:kind==="text"?blob.text():blob.arrayBuffer();
}
// ZIP central directory reader: only reads validated, bounded text files; never extracts to the filesystem.
function epubArchive(buffer) {
    const v=new DataView(buffer), u16=i=>v.getUint16(i,true), u32=i=>v.getUint32(i,true);
    let end=buffer.byteLength-22;
    const minimum=Math.max(0,end-65535);
    while(end>=minimum && (u32(end)!==0x06054b50 || end+22+u16(end+20)!==buffer.byteLength))end--;
    if(end<minimum || u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))throw new Error("不支援的 EPUB 封裝");
    let pos=u32(end+16); const count=u16(end+10), total=u32(end+12), entries=new Map(), decoder=new TextDecoder();
    if(count>10000 || pos+total>end)throw new Error("無效的 EPUB 目錄");
    for(let i=0;i<count;i++) {
        if(pos+46>end||u32(pos)!==0x02014b50)throw new Error("EPUB 目錄損壞");
        const flags=u16(pos+8), method=u16(pos+10), packed=u32(pos+20), size=u32(pos+24), n=u16(pos+28), x=u16(pos+30), c=u16(pos+32), offset=u32(pos+42);
        if(pos+46+n+x+c>end)throw new Error("EPUB 目錄損壞");
        const name=decoder.decode(new Uint8Array(buffer,pos+46,n));
        entries.set(name,{flags,method,packed,size,offset});
        pos+=46+n+x+c;
    }
    return {names:[...entries.keys()], async text(name) {
        const e=entries.get(name);
        if(!e || e.flags&1 || e.size>2000000 || e.offset+30>buffer.byteLength || u32(e.offset)!==0x04034b50)throw new Error("無效的 EPUB 文字檔");
        const start=e.offset+30+u16(e.offset+26)+u16(e.offset+28);
        if(start+e.packed>buffer.byteLength)throw new Error("EPUB 檔案損壞");
        const raw=new Uint8Array(buffer,start,e.packed);
        if(e.method===0){if(raw.length!==e.size)throw new Error("EPUB 大小不符");return decoder.decode(raw);}
        if(e.method!==8)throw new Error("不支援的 EPUB 壓縮格式");
        const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        let length=0, parts=[];
        try {while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>e.size)throw new Error("EPUB 解壓縮大小不符");parts.push(value);}}
        finally {await reader.cancel().catch(()=>{});}
        if(length!==e.size)throw new Error("EPUB 大小不符");
        return new Blob(parts).text();
    }};
}
function inertReadingHTML(source) {
    const body=/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(source);
    const fragment=body?body[1]:source;
    const t=document.createElement("template");
    // XHTML self-closing non-void elements must remain empty in an HTML template.
    t.innerHTML=fragment.replace(/<(span|a|div|p|i|b|em|strong|ruby|rb|rt|sup)\b([^<>]*?)\s*\/>/gi,"<$1$2></$1>");
    return t.content;
}
async function parseMormonEPUB(buffer,lang) {
    const zip=epubArchive(buffer), result=new Map();
    const opf=zip.names.find(name=>name.endsWith(".opf"));
    if(!opf)throw new Error("EPUB 缺少書籍資訊");
    const metadata=await zip.text(opf);
    const code=/<(?:[\w-]+:)?language(?:\s[^>]*)?>\s*([\w-]+)\s*<\//i.exec(metadata)?.[1]?.toLowerCase();
    const codes={eng:["eng","en"],zho:["zho","zh","zh-hant","zh-tw"],jpn:["jpn","ja"],spa:["spa","es"],kor:["kor","ko"]};
    if(!codes[lang]?.includes(code))throw new Error("EPUB 語言與選擇不符");
    if(lang==="spa" && zip.names.some(n=>/^text\/part\d+\.html$/.test(n))) {
        let chapterIndex=-1, path=null, verses=[];
        const finish=()=>{if(path){if(verses.length!==mormonChapterIndex[path])throw new Error("西語章節節數不符："+path);result.set(path,verses);}};
        for(const name of zip.names.filter(n=>/^text\/part\d+\.html$/.test(n)).sort()) {
            const doc=inertReadingHTML(await zip.text(name));
            for(const p of doc.querySelectorAll("p")) {
                const heading=/^Capítulo\s+(\d+)$/i.exec(p.textContent.trim());
                if(heading){finish();path=mormonChapterPaths[++chapterIndex];verses=[];if(!path||Number(heading[1])!==Number(path.split("/").at(-1)))throw new Error("西語章節順序不符");continue;}
                if(!path||verses.length===mormonChapterIndex[path])continue;
                if(!p.textContent.trim())continue;
                const text=scriptureTextFromSource(p).text;
                const m=/^(\d+)\s+([\s\S]+)$/.exec(text);
                if(m){if(Number(m[1])!==verses.length+1)throw new Error("西語節號不符："+path);verses.push({text:m[2]});}
            }
        }
        finish();
    } else if(lang==="jpn" && zip.names.some(name=>/^OEBPS\/\d+_Chapter\d+[a-z]?\.xhtml$/.test(name))) {
        const books=Object.keys(mormonChapterVerseCounts);
        let path=null, verses=[];
        const finish=()=>{if(path){if(result.has(path)||verses.length!==mormonChapterIndex[path])throw new Error("日語章節節數不符："+path);result.set(path,verses);}};
        for(const name of zip.names.filter(name=>/^OEBPS\/\d+_Chapter\d+[a-z]?\.xhtml$/.test(name)).sort()) {
            const bookIndex=Number(/Chapter(\d+)/.exec(name)[1])-1;
            for(const el of inertReadingHTML(await zip.text(name)).querySelectorAll("h2,p")) {
                const heading=el.localName==="h2"&&/^sec(\d+)-(\d+)$/.exec(el.id);
                if(heading){finish();if(Number(heading[1])!==bookIndex+1)throw new Error("日語書卷順序不符");path=mormonChapterPath(books[bookIndex],Number(heading[2]));verses=[];continue;}
                if(el.localName!=="p"||!path||!el.matches(".noindent,.indent,.noindentt1")||!/^\s*\d+\s/.test(el.textContent))continue;
                const version=scriptureTextFromSource(el),m=/^(\d+)\s+/.exec(version.text);
                if(!m||Number(m[1])!==verses.length+1||verses.length>=mormonChapterIndex[path])throw new Error("日語節號不符："+path);
                const offset=m[0].length,text=version.text.slice(offset);
                const ruby=(version.ruby||[]).map(mark=>({...mark,start:mark.start-offset,end:mark.end-offset}));
                if(!text.trim()||cleanRuby(ruby,text).length!==ruby.length)throw new Error("日語正文或振假名不符");
                verses.push(ruby.length?{text,ruby}:{text});
            }
        }
        finish();
    } else {
        for(const path of mormonChapterPaths) {
            const name="OEBPS/"+path.split("/").slice(3).join("/")+".xhtml";
            const doc=inertReadingHTML(await zip.text(name));
            const rows=[...doc.querySelectorAll("p.verse[id]")];
            if(rows.length!==mormonChapterIndex[path]||rows.some((p,i)=>p.id!=="p"+(i+1)))throw new Error("章節節號不符："+path);
            result.set(path,rows.map(scriptureTextFromSource));
        }
    }
    if(result.size!==239||[...result.values()].reduce((n,a)=>n+a.length,0)!==6604)throw new Error("EPUB 正文不完整");
    return result;
}
async function importMormonEdition(lang, file=null) {
    if(!mormonEditions[lang])throw new Error("不支援的語言");
    if(file && readingDownloads.has("bofm:"+lang))await readingDownloads.get("bofm:"+lang).catch(()=>{});
    return readingOnce("bofm:"+lang,async()=>{
        const key=mormonKey(lang,"meta");
        if(!file && await readingDB.get(key))return;
        if(file && file.size>65000000)throw new Error("EPUB 過大");
        const buffer=file?await file.arrayBuffer():await readingFetch(mormonEditions[lang][1],65000000);
        const chapters=await parseMormonEPUB(buffer,lang);
        await readingDB.write([...Array.from(chapters,([path,verses])=>[mormonKey(lang,path),verses]),
            [key,{edition:file?"使用者匯入："+file.name:mormonEditions[lang][0],chapters:239,verses:6604}]]);
    });
}
async function localMormonChapter(path,lang) {
    let chapter=await readingDB.get(mormonKey(lang,path));
    if(!chapter){await importMormonEdition(lang);chapter=await readingDB.get(mormonKey(lang,path));}
    if(!chapter||chapter.length!==mormonChapterIndex[path])throw new Error("本機章節資料不完整");
    return chapter;
}
