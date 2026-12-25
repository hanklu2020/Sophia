"use strict";

const scriptureAPI = "https://www.churchofjesuschrist.org/study/api/v3/language-pages/type/content";
const scriptureOnlineIndex = {
    ...mormonChapterIndex,
    ...Object.fromEntries(readingStories.map(book=>[storyPath(book),book.pages])),
    "/general-conference/2023/04/47nelson": ["p24","p28"]
};

function scriptureTextFromSource(paragraph) {
    let text = "";
    const ruby = [];
    function read(node) {
        if (node.nodeType === 3) { text += node.data; return; }
        if (node.nodeType !== 1 || node.matches("rt,rp,sup,.verse-number,.marker,.superscript,.page-break,[role=doc-pagebreak]")) return;
        if (node.localName === "br") { text += "\n"; return; }
        const start = text.length;
        for (const child of node.childNodes) read(child);
        if (node.localName === "ruby") {
            const reading = Array.from(node.children).filter(child => child.localName === "rt").map(child => child.textContent).join("").trim();
            if (reading) ruby.push({start,end:text.length,reading});
        }
    }
    read(paragraph);
    const leading = text.length - text.trimStart().length;
    text = text.trim();
    if (!text) throw new Error("正文為空。");
    if (!ruby.length) return {text};
    const marks = ruby.map(({start,end,reading}) => ({start:start-leading,end:end-leading,reading}));
    const valid = cleanRuby(marks,text);
    if (valid.length !== ruby.length) throw new Error("振假名位置無法核對。");
    return {text,ruby:valid};
}

async function loadScriptureDocument(path, signal, languages=scriptureLanguages.map(([lang])=>lang), progress=()=>{}) {
    const story=storyForPath(path);
    if(story||Object.hasOwn(mormonChapterIndex,path)) {
        const chapter={path,units:Object.fromEntries(Array.from({length:scriptureOnlineIndex[path]},(_,i)=>["p"+(i+1),{}])),errors:{},credits:{}};
        // Large EPUBs run sequentially to avoid memory spikes on phones.
        for(const lang of languages){
            if(signal.aborted)break;
            try{
                const data=story?await loadStoryText(story,lang):await localMormonChapter(path,lang);
                const rows=story?data.pages:data;
                if(story)chapter.credits[lang]=data.credits;
                rows.forEach((row,i)=>chapter.units["p"+(i+1)][lang]=row);
            }catch(error){chapter.errors[lang]=error.message||"下載失敗";}
            if(!signal.aborted)progress(chapter);
        }
        return chapter;
    }
    const expected = scriptureOnlineIndex[path];
    if (!expected) throw new Error("此章尚未開放連線載入。");
    const spans = Array.isArray(expected) ? expected : Array.from({length:expected},(_,i) => "p" + (i+1));
    const units = Object.fromEntries(spans.map(span => [span,{}]));
    await Promise.all(scriptureLanguages.map(async ([lang]) => {
        // The file-origin HTTPS client also accepts the percent-encoded form of this path.
        const params = "&lang=" + lang;
        const options = {signal,cache:"no-store",credentials:"omit",redirect:"error"};
        const response = await fetch(scriptureAPI + "?uri=" + path + params,options).catch(error => {
            if (signal.aborted || !(error instanceof TypeError)) throw error;
            return fetch(scriptureAPI + "?uri=" + encodeURIComponent(path) + params,options);
        });
        if (!response.ok) throw new Error("官方來源暫時無法讀取。");
        const payload = await response.json();
        const body = payload?.content?.body;
        if (payload?.uri !== path || typeof body !== "string" || body.length > 2000000) {
            throw new Error("官方來源回傳的篇章不符。");
        }
        // Parse only into an inert template and render plain text plus verified ruby offsets.
        const markup = document.createElement("template");
        markup.innerHTML = body;
        const rows = markup.content.querySelectorAll(Array.isArray(expected) ? "p[id]" : "p.verse[id]");
        const found = new Set();
        for (const paragraph of rows) {
            const span = paragraph.id;
            if (!Object.hasOwn(units,span)) {
                if (!Array.isArray(expected)) throw new Error("官方來源回傳的節號不符。");
                continue;
            }
            if (found.has(span)) throw new Error("官方來源回傳了重複的節號。");
            found.add(span);
            units[span][lang] = scriptureTextFromSource(paragraph);
        }
        if (found.size !== spans.length) throw new Error("官方來源回傳的正文不完整。");
    }));
    return {path,units};
}
