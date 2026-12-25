"use strict";
const readingStories = [
    {id:"0052",title:"辛波薇亞",en:"Simbegwire",pages:16,level:5,author:"Rukia Nantale",artist:"Benjamin Mitchley",license:"3.0"},
    {id:"0201",title:"驢孩子",en:"Donkey Child",pages:20,level:3,author:"Lindiwe Matshikiza",artist:"Meghan Judge",license:"4.0"},
    {id:"0027",title:"決定",en:"Decision",pages:16,level:2,author:"Ursula Nafula",artist:"Vusi Malindi",license:"4.0"},
    {id:"0294",title:"奶奶的香蕉",en:"Grandma’s bananas",pages:10,level:4,author:"Ursula Nafula",artist:"Catherine Groenewald",license:"3.0"}
];
const storyPath=book=>"/readings/story/"+book.id;
const storyForPath=path=>readingStories.find(book=>storyPath(book)===path);
const storyLanguageSources={zho:["hongkong","zh"],eng:["hongkong","en"],jpn:["japan","ja"],kor:["korea","ko"],spa:["korea","es"]};
function storySource(book,lang) {
    const [site,code]=storyLanguageSources[lang]||storyLanguageSources.eng;
    return "https://global-asp.github.io/storybooks-"+site+"/stories/"+code+"/"+book.id+"/";
}
const storyKey=(book,lang)=>"stories/v1/"+book.id+"/"+lang;
const storyImageKey=(book,page)=>storyKey(book,"image/"+page);
function storyImageURL(book,page) {
    return "https://raw.githubusercontent.com/global-asp/gsn-imagebank/master/"+book.id+"/"+String(page+1).padStart(2,"0")+".jpg";
}
async function loadStoryText(book,lang) {
    const key=storyKey(book,lang);
    const local=await readingDB.get(key);
    if(local)return local;
    return readingOnce(key,async()=>{
        const saved=await readingDB.get(key);if(saved)return saved;
        const url=storySource(book,lang);
        const html=await readingFetch(url,2000000,"text");
        const body=/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(html);
        const doc=inertReadingHTML(body?body[1]:html);
        const blocks=[...doc.querySelectorAll('[class~="def"][class*="-txt"]')];
        if(blocks.length!==book.pages||blocks.some((b,i)=>b.parentElement.id!=="text"+String(i+2).padStart(2,"0")))throw new Error("故事頁碼或語言不符");
        const licenses=[...doc.querySelectorAll("a[href]")].map(a=>a.getAttribute("href"));
        if(!licenses.some(h=>h.startsWith("https://creativecommons.org/licenses/by/"+book.license+"/")))throw new Error("故事的開放授權未核對");
        // Capture the edition's full written/illustration/translator credits, not narration.
        const creditNodes=[...doc.querySelectorAll("h3")].filter(h=>h.querySelector('img[src$="/pencil.svg"],img[src$="/art.svg"],img[src$="/global.svg"],img[src$="/translate.svg"],img[src$="/translation.svg"]'));
        const credits=creditNodes.map(h=>h.textContent.trim()).filter(Boolean);
        const pages=blocks.map(b=>scriptureTextFromSource(b));
        const data={pages,credits,source:url,license:book.license};
        await readingDB.write([[key,data]]);
        return data;
    });
}
async function loadStoryImage(book,page) {
    const key=storyImageKey(book,page);
    const local=await readingDB.get(key);if(local)return local;
    return readingOnce(key,async()=>{
        const cached=await readingDB.get(key);if(cached)return cached;
        const file=await readingFetch(storyImageURL(book,page),3000000,"blob");
        if(!/^image\/jpeg(?:;|$)/i.test(file.type)||!file.size)throw new Error("插畫格式不符");
        await readingDB.write([[key,file]]);return file;
    });
}
function storyPicture(book,page,classes="reading-picture") {
    const img=node("img",classes); img.alt=book.title+" · "+(page?"第 "+page+" 頁":"封面");
    // Ensure each object URL is short-lived and no stale render takes ownership.
    loadStoryImage(book,page).then(blob=>{
        if(!img.isConnected)return;
        const src=URL.createObjectURL(blob);
        img.addEventListener("load",()=>URL.revokeObjectURL(src),{once:true});
        img.addEventListener("error",()=>URL.revokeObjectURL(src),{once:true});
        img.src=src;
    }).catch(()=>{img.alt+="（插畫尚未取得）";});
    return img;
}
let readingImportStatus="";
let readingImportBusy=false;
async function downloadReading(book=null) {
    if(readingImportBusy)return;
    readingImportBusy=true; const failures=[];
    try {
        const persistent=await readingDB.persist();
        for(const [lang,name] of scriptureLanguages) {
            readingImportStatus="正在匯入 "+name+"…";render();
            try {if(book)await loadStoryText(book,lang);else await importMormonEdition(lang);}
            catch(error){failures.push(name+"："+error.message);}
        }
        if(book)for(let page=0;page<=book.pages;page++){
            readingImportStatus="儲存插畫 "+page+"/"+book.pages+"…";render();
            try{await loadStoryImage(book,page);}catch{failures.push("插畫 "+page);}
        }
        readingImportStatus=failures.length?"未完成："+failures.join("、")+"。可再次匯入。":"已儲存五語"+(book?"及插畫":"")+"；"+(persistent?"已取得持久儲存權限":"系統可能清理本機資料");
    } finally {
        readingImportBusy=false;render();
        if(scriptureBrowsePath && (book?scriptureBrowsePath===storyPath(book):Object.hasOwn(mormonChapterIndex,scriptureBrowsePath))) {
            requestScripture(scriptureBrowsePath,chapter=>{scriptureActiveChapter=chapter;});
        }
    }
}
function readingDownloadControls(book) {
    const box=node("div","reading-download");
    const download=button(book?"匯入五語及插畫":"匯入五語全文","pill",()=>downloadReading(book));
    download.disabled=readingImportBusy;
    box.append(download);
    if(readingImportStatus)box.append(node("p","hint",readingImportStatus));
    const offline=node("p","hint","正在核對本機資料…");box.append(offline);
    Promise.all(scriptureLanguages.map(([lang])=>readingDB.get(book?storyKey(book,lang):mormonKey(lang,"meta")))).then(async available=>{
        const count=available.filter(Boolean).length;
        let images="";
        if(book){const stored=await Promise.all(Array.from({length:book.pages+1},(_,page)=>readingDB.get(storyImageKey(book,page))));images=" · 插畫 "+stored.filter(Boolean).length+"/"+(book.pages+1);}
        if(offline.isConnected){
            const editions=book?"":available.map((record,i)=>record?scriptureLanguages[i][1]+" "+record.edition:"").filter(Boolean).join(" · ");
            offline.textContent="本機已儲存 "+count+"/5 語"+images+(editions?"｜"+editions:"");
        }
    }).catch(()=>{if(offline.isConnected)offline.textContent="本機儲存暫時無法讀取";});
    if(!book){
        const select=node("select","scripture-jump");select.setAttribute("aria-label","EPUB 語言");
        for(const [lang,name] of scriptureLanguages){const option=node("option","",name);option.value=lang;select.append(option);}
        const input=node("input");input.type="file";input.accept=".epub,application/epub+zip";input.hidden=true;
        input.addEventListener("change",async()=>{
            if(!input.files[0]||readingImportBusy)return;
            readingImportBusy=true;readingImportStatus="正在驗證 EPUB…";render();
            try{await readingDB.persist();await importMormonEdition(select.value,input.files[0]);readingImportStatus="本機 EPUB 已匯入";}
            catch(error){readingImportStatus="匯入失敗："+error.message;}
            finally{readingImportBusy=false;render();}
        });
        const local=button("匯入 EPUB","pill",()=>input.click());local.disabled=readingImportBusy;
        box.append(put(node("div","cluster"),select,local,input),node("p","hint","官方版本：中／日／韓 2020，英 2024，西 2019（版權年份）；個人使用。其他版次須通過章節與節號核對。"));
    }
    return box;
}
function readingBookShelf() {
    const grid=node("div","reading-shelf");
    const mormon=put(node("div","reading-cover reading-mormon"),node("span","","摩爾門經"));
    const tile=book=>{
        const cover=book?put(node("div","reading-cover"),storyPicture(book,0,"reading-cover-art")):mormon;
        return put(button("","reading-tile",()=>{
            readingImportStatus="";
            if(book){openScriptureReader(storyPath(book));}
            else{scriptureCatalogPage="books";render();}
        },book?book.title:"摩爾門經"),cover,node("strong","",book?book.title:"摩爾門經"),
            node("span","reading-meta",book?"五語 · "+book.pages+" 頁":"15 卷 · 239 章"));
    };
    grid.append(tile(null),...readingStories.map(tile));return grid;
}
function storyCredits(book,chapter) {
    const details=put(node("details","scripture-sources"),node("summary","","來源與授權"),
        node("p","hint",book.en+" · "+book.author+"（作者） · "+book.artist+"（插畫）"));
    const license=node("a","","CC BY "+book.license);license.href="https://creativecommons.org/licenses/by/"+book.license+"/";license.target="_blank";license.rel="noopener noreferrer";
    details.append(license,node("p","hint","Global Storybooks／African Storybook；重新排版，原文未翻譯或改寫。"));
    for(const [lang,name] of scriptureLanguages){
        const row=chapter?.credits?.[lang], a=node("a","",name+" 原始版本");a.href=storySource(book,lang);a.target="_blank";a.rel="noopener noreferrer";
        const credit=node("span","hint",row?.join(" · ")||"");
        if(!row)readingDB.get(storyKey(book,lang)).then(saved=>{if(saved&&credit.isConnected)credit.textContent=saved.credits.join(" · ");}).catch(()=>{});
        details.append(put(node("div","scripture-source-row"),a,credit));
    }
    return details;
}
