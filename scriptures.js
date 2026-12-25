"use strict";

const scriptureLanguages = [
    ["zho", "繁體中文", "zh-TW", "zh"], ["eng", "英文", "en", "en"], ["jpn", "日文", "ja", "ja"],
    ["spa", "西班牙文", "es", "es"], ["kor", "韓文", "ko", "ko"]
];
const scriptureCollections = {
    ot: "舊約", nt: "新約", bofm: "摩爾門經", "dc-testament": "教義和聖約", pgp: "無價珍珠"
};
const mormonBooks = {
    "1-ne": "尼腓一書", "2-ne": "尼腓二書", jacob: "雅各書", enos: "以挪士書",
    jarom: "雅龍書", omni: "奧姆乃書", "w-of-m": "摩爾門語", mosiah: "摩賽亞書",
    alma: "阿爾瑪書", hel: "希拉曼書", "3-ne": "尼腓三書", "4-ne": "尼腓四書",
    morm: "摩爾門書", ether: "以帖書", moro: "摩羅乃書"
};
const scriptureExamples = [
    {path: "/scriptures/bofm/1-ne/3", span: "p7", title: "尼腓一書 3:7", context: "摩爾門經"},
    {path: "/general-conference/2023/04/47nelson", span: "p28", title: "我們需要使人和睦的人",
        context: "羅素·納爾遜 · 2023 年 4 月總會大會"}
];
let scriptureReading = true;
let scriptureOpenId = null;
let scriptureBrowsePath = null;
let scriptureCatalogPage = null;
let scriptureReaderBookmark = null;
let scriptureActiveChapter = null;
let scriptureRequest = null;
let scriptureLoadError = "";
let scriptureLanguagesOpen = false;
let scriptureCommitPending = false;

function isScriptureLanguage(code) {
    return scriptureLanguages.some(([language]) => language === code);
}

function orderedScriptureLanguages() {
    const order = [...state.order,...baseOrder];
    return [...scriptureLanguages].sort((a,b) => order.indexOf(a[3]) - order.indexOf(b[3]));
}

function officialStudyURL(path, lang, span) {
    const story=storyForPath(path);
    if(story)return storySource(story,lang)+(span?"#text"+String(Number(span.split(/[-,]/)[0].slice(1))+1).padStart(2,"0"):"");
    const url = new URL("https://www.churchofjesuschrist.org/study" + path);
    url.searchParams.set("lang", lang);
    if (span) {
        url.searchParams.set("id", span);
        url.hash = span.split(/[,-]/, 1)[0];
    }
    return url.href;
}

function scriptureKind(path) {
    if (typeof path !== "string") return null;
    if(storyForPath(path))return "verse";
    if (/^\/scriptures\/(ot|nt|bofm|dc-testament|pgp)\/[a-z0-9][a-z0-9-]{0,60}\/[1-9]\d{0,3}$/.test(path)) return "verse";
    if (/^\/general-conference\/\d{4}\/(04|10)\/[a-z0-9][a-z0-9-]{0,100}$/.test(path)) return "talk";
    return null;
}

function passageSpan(value) {
    // Normalize discrete paragraph identifiers and consecutive ranges for exact de-duplication.
    if (typeof value !== "string" || value.length > 500) return null;
    const ranges = [];
    for (const part of value.split(",")) {
        const match = /^p([1-9]\d{0,3})(?:-p([1-9]\d{0,3}))?$/.exec(part.trim());
        if (!match) return null;
        const start = Number(match[1]), end = match[2] ? Number(match[2]) : start;
        if (end < start) return null;
        ranges.push([start, end]);
    }
    const united = [];
    for (const [start, end] of ranges.sort((a,b) => a[0] - b[0])) {
        const last = united.at(-1);
        if (last && start <= last[1] + 1) last[1] = Math.max(end, last[1]);
        else united.push([start,end]);
    }
    return united.map(([start,end]) => start === end ? "p" + start : "p" + start + "-p" + end).join(",");
}

function parseOfficialPassage(input) {
    const link = input.trim().match(/(?:https:\/\/|gospellibrary:\/\/)[^\s<>"，。；、）]+/i)?.[0];
    if (!link) throw new Error("請貼上 Gospel Library 的官方分享連結。");
    let url;
    try { url = new URL(link); }
    catch { throw new Error("這個網址格式有誤，請重新複製官方分享連結。"); }
    const official = url.protocol === "https:" && ["www.churchofjesuschrist.org","churchofjesuschrist.org"].includes(url.hostname)
        && url.pathname.startsWith("/study/");
    const appLink = url.protocol === "gospellibrary:" && url.hostname === "content";
    if ((!official && !appLink) || url.port || url.username || url.password) {
        throw new Error("請貼上 Gospel Library 的官方分享連結。");
    }
    let path = (official ? url.pathname.slice(6) : url.pathname).toLowerCase().replace(/\/$/, "");
    const oldVerse = /^(\/scriptures\/[^/]+\/[^/]+\/\d+)\.(\d+)(?:-(\d+))?$/.exec(path);
    if (oldVerse) path = oldVerse[1];
    if (!scriptureKind(path)||storyForPath(path)) throw new Error("請貼上經典章節或總會大會演講的連結。");
    const fragment = url.hash.slice(1);
    const raw = url.searchParams.get("id") ?? (oldVerse ? "p" + oldVerse[2] + (oldVerse[3] ? "-p" + oldVerse[3] : "") :
        /^p[1-9]\d{0,3}$/.test(fragment) ? fragment : "");
    const span = passageSpan(raw);
    if (!span) throw new Error("這個連結還沒有可辨識的經節或段落。請在官方原文選取後，再分享一次。");
    const lang = (url.searchParams.get("lang") || "").toLowerCase();
    if (lang && !isScriptureLanguage(lang)) throw new Error("這個版本的收藏支援繁體中文、英文、日文、西班牙文與韓文。");
    return {path, span, lang};
}

function scriptureTitle(path, span = "") {
    const story=storyForPath(path);
    if(story)return {title:story.title+(span?" · 第 "+span.replace(/p/g,"")+" 頁":""),context:"Global Storybooks"};
    const example = scriptureExamples.find(item => item.path === path && item.span === span);
    if (example) return example;
    const knownTalk = scriptureExamples.find(item => item.path === path && scriptureKind(path) === "talk");
    if (knownTalk) return {...knownTalk, context:knownTalk.context + " · 段落 " + span};
    const parts = path.split("/");
    if (scriptureKind(path) === "verse") {
        const [, , collection, book, chapter] = parts;
        const name = collection === "bofm" ? mormonBooks[book] || book : collection === "dc-testament" ? "教義和聖約" : book;
        return {title: span ? name + " " + chapter + ":" + span.replace(/p/g,"") : name + " " + chapter,
            context: scriptureCollections[collection]};
    }
    if (scriptureKind(path) === "talk") {
        const [, , year, month, talk] = parts;
        const context = year + " 年 " + Number(month) + " 月總會大會";
        return {title: context + " · " + talk, context: span ? "段落 " + span : ""};
    }
    return {title: path === "/general-conference" ? "總會大會" : scriptureCollections[parts[2]] || "經典", context: ""};
}

function scripturePathAllowed(path) {
    return Boolean(scriptureKind(path)) || ["/general-conference", "/scriptures",
        ...Object.keys(scriptureCollections).map(code => "/scriptures/" + code)].includes(path);
}

function getScriptureShelf() {
    return state.scriptureShelf ?? {entries: [], visible: ["zho", "jpn"]};
}

function scriptureOnlineVersion(chapter, span, lang) {
    const units = chapter?.units;
    if (!units || !span) return null;
    if (units[span]) return units[span][lang];
    const parts = [];
    for (const part of span.split(",")) {
        const [first,last = first] = part.split("-").map(anchor => Number(anchor.slice(1)));
        for (let index = first; index <= last; index++) {
            const version = units["p" + index]?.[lang];
            if (!version) return null;
            parts.push(version);
        }
    }
    const combined = {text:"",ruby:[]};
    for (const version of parts) {
        const offset = combined.text.length + (combined.text ? 1 : 0);
        combined.text += (combined.text ? "\n" : "") + version.text;
        for (const {start,end,reading} of version.ruby ?? []) {
            combined.ruby.push({start:offset+start,end:offset+end,reading});
        }
    }
    return parts.length ? combined : null;
}

function activeScripture(path,span,lang) {
    return scriptureActiveChapter?.path === path ? scriptureOnlineVersion(scriptureActiveChapter,span,lang) : null;
}

function scriptureCorrectionKey({path,span,lang}) {
    return [path,span,lang].join("|");
}

function scripturePassageVersion(location, saved, shelf) {
    const personal = shelf.corrections?.[scriptureCorrectionKey(location)] ?? saved?.excerpt;
    return personal ? {text:personal} : activeScripture(location.path,location.span,location.lang) ?? saved?.snapshot;
}

function scriptureKey(ref) {
    const shared = scriptureKind(ref.path) === "verse" ||
        scriptureExamples.some(item => item.path === ref.path && item.span === ref.span);
    return [ref.path, shared ? "" : ref.lang, ref.span].join("|");
}

function validateScriptureShelf(shelf) {
    if (shelf == null) return true;
    if (!isRecord(shelf) || !Array.isArray(shelf.entries) || !Array.isArray(shelf.visible) ||
        !shelf.visible.every(isScriptureLanguage) || new Set(shelf.visible).size !== shelf.visible.length) return false;
    if (shelf.storyPictures != null && typeof shelf.storyPictures !== "boolean") return false;
    if (shelf.rubies != null && typeof shelf.rubies !== "boolean") return false;
    if (shelf.corrections != null) {
        if (!isRecord(shelf.corrections)) return false;
        for (const [key,text] of Object.entries(shelf.corrections)) {
            const [path,span,lang,...rest] = key.split("|");
            if (rest.length || !scriptureKind(path) || !span || passageSpan(span) !== span ||
                !isScriptureLanguage(lang) || typeof text !== "string" || !text.trim()) return false;
        }
    }
    const ids = new Set();
    for (const item of shelf.entries) {
        if (!isRecord(item) || !scriptureKind(item.path) || !isScriptureLanguage(item.origin) ||
            !isRecord(item.variants) || !item.variants[item.origin] || typeof item.id !== "string" ||
            ids.has(item.id) || Object.keys(item.variants).length > scriptureLanguages.length) return false;
        const originSpan = item.variants[item.origin]?.span;
        if (item.id !== scriptureKey({path:item.path, lang:item.origin, span:originSpan})) return false;
        for (const [lang, variant] of Object.entries(item.variants)) {
            if (!isScriptureLanguage(lang) || !isRecord(variant) ||
                !variant.span || passageSpan(variant.span) !== variant.span || typeof variant.verified !== "boolean" ||
                (scriptureKind(item.path) === "verse" && variant.span !== originSpan) ||
                (variant.excerpt != null && typeof variant.excerpt !== "string")) return false;
            const snapshot = variant.snapshot;
            if (snapshot != null && (!isRecord(snapshot) || !hasText(snapshot.text) ||
                (snapshot.ruby != null && (!Array.isArray(snapshot.ruby) ||
                    cleanRuby(snapshot.ruby,snapshot.text).length !== snapshot.ruby.length)))) return false;
        }
        ids.add(item.id);
    }
    const recent = shelf.recent;
    return recent == null || (isRecord(recent) && scripturePathAllowed(recent.path) &&
        isScriptureLanguage(recent.lang) && (recent.span == null ||
        (Boolean(scriptureKind(recent.path)) && Boolean(recent.span) && passageSpan(recent.span) === recent.span)));
}

function targetScriptureId(shelf, ref) {
    const known = Object.hasOwn(scriptureOnlineIndex,ref.path);
    return shelf.entries.find(item => item.path === ref.path && (item.variants[ref.lang]?.span === ref.span ||
        (known && !item.variants[ref.lang] && item.variants[item.origin].span === ref.span)))?.id
        ?? scriptureKey(ref);
}

function mergeScripturePassage(shelf, ref) {
    const id = targetScriptureId(shelf, ref);
    const existing = shelf.entries.find(item => item.id === id);
    const previous = existing?.variants[ref.lang];
    if (previous?.excerpt && previous.span !== ref.span) {
        throw new Error("這個語言已有正文。請先清空該語正文，再調整段落連結。");
    }
    const item = {id, path:ref.path, origin:existing?.origin ?? ref.lang, variants:{...existing?.variants}};
    const aligned = Boolean(activeScripture(ref.path,ref.span,ref.lang)) ||
        scriptureExamples.some(row => row.path === ref.path && row.span === ref.span);
    if (aligned) {
        for (const [lang] of scriptureLanguages) item.variants[lang] ??= {span:ref.span, verified:true};
    }
    item.variants[ref.lang] = {...previous, span:ref.span,
        verified: aligned || (previous?.span === ref.span && previous.verified === true)};
    const saved = attachScriptureSnapshots(item,scriptureActiveChapter);
    const entries = existing ? shelf.entries.map(card => card.id === id ? saved : card) : [saved, ...shelf.entries];
    return {...shelf, entries, recent:{path:ref.path, span:ref.span, lang:ref.lang}};
}

function attachScriptureSnapshots(item,chapter) {
    if (chapter?.path !== item.path) return item;
    const variants = {...item.variants};
    for (const [lang] of scriptureLanguages) {
        const {span} = scriptureSource(item,lang);
        const snapshot = scriptureOnlineVersion(chapter,span,lang);
        if (snapshot && !variants[lang]?.snapshot) variants[lang] = {...variants[lang],span,verified:true,snapshot};
    }
    return {...item,variants};
}

async function commitScriptureShelf(next) {
    if (scriptureCommitPending) throw new Error("正在儲存，請稍候。");
    scriptureCommitPending = true;
    const wasInert = app.inert;
    const dialog = overlay.querySelector(".sheet");
    app.inert = true;
    if (dialog) dialog.dataset.committing = "true";
    try {
        await commitPhraseBook({...state, scriptureShelf:next});
    } finally {
        if (dialog) delete dialog.dataset.committing;
        app.inert = wasInert;
        scriptureCommitPending = false;
    }
}

async function saveScriptureLink(ref) {
    const shelf = getScriptureShelf();
    const previousId = scriptureOpenId;
    const previousReading = scriptureReading;
    const next = mergeScripturePassage(shelf, ref);
    await commitScriptureShelf(next);
    clearScriptureLoad();
    scriptureOpenId = targetScriptureId(next, ref);
    const savedId = scriptureOpenId;
    scriptureBrowsePath = null;
    scriptureCatalogPage = null;
    scriptureReaderBookmark = null;
    scriptureReading = false;
    scriptureLanguagesOpen = false;
    closeSheet();
    render();
    hydrateScriptureBookmark(scriptureOpenId);
    toast("已收藏", async () => {
        clearScriptureLoad();
        const current = getScriptureShelf();
        const previous = shelf.entries.find(entry => entry.id === savedId);
        const entries = current.entries.flatMap(entry => entry.id === savedId ? previous ? [previous] : [] : [entry]);
        try {
            await commitScriptureShelf({...current,entries,recent:shelf.recent});
            scriptureOpenId = previousId;
            scriptureReading = previousReading;
            render();
        } catch (error) { toast(error.message); }
    });
}

function scripturePasteDialog(initial = "") {
    const body = sheet("貼上官方連結");
    const [field,inputBox] = input("textarea", "Gospel Library 分享連結", initial, "貼上選取經節或段落後取得的分享連結");
    const status = node("p", "hint");
    const form = node("form", "scripture-form");
    const chooseLanguage = node("select");
    chooseLanguage.setAttribute("aria-label","連結語言");
    for (const [code,name] of orderedScriptureLanguages()) {
        const option = node("option", "", name);
        option.value = code;
        chooseLanguage.append(option);
    }
    chooseLanguage.value = "zho";
    const languageField = put(node("label","field"), node("span","","原文語言"), chooseLanguage);
    languageField.hidden = true;
    if (initial) {
        try {
            if (!parseOfficialPassage(initial).lang) {
                languageField.hidden = false;
                status.textContent = "這個連結沒有指定語言，請先選擇原文語言。";
            }
        } catch { /* The link can be corrected in the form. */ }
    }
    const action = node("button","primary","收藏");
    action.type = "submit";
    form.addEventListener("submit",async event => {
        event.preventDefault();
        action.disabled = true;
        try {
            const ref = parseOfficialPassage(inputBox.value);
            if (!ref.lang && languageField.hidden) {
                languageField.hidden = false;
                status.textContent = "這個連結沒有指定語言，請先選擇原文語言。";
                return;
            }
            ref.lang ||= chooseLanguage.value;
            await saveScriptureLink(ref);
        } catch (error) { status.textContent = error.message; }
        finally { action.disabled = false; }
    });
    body.append(put(form, field, languageField, status, action));
    inputBox.focus();
}

async function pasteOfficialScripture() {
    let copied = "";
    try { copied = await navigator.clipboard?.readText() ?? ""; }
    catch { scripturePasteDialog(); return; }
    if (!copied) { scripturePasteDialog(); return; }
    try {
        const ref = parseOfficialPassage(copied);
        if (!ref.lang) {
            scripturePasteDialog(copied);
            return;
        }
        await saveScriptureLink(ref);
    } catch (error) {
        // Keep the attempted link visible so a corrected share URL can be pasted over it.
        scripturePasteDialog(copied);
        const hint = overlay.querySelector(".scripture-form .hint");
        if (hint) hint.textContent = error.message;
    }
}

function scriptureSource(item, lang) {
    const primary = item.variants[item.origin].span;
    const index = scriptureOnlineIndex[item.path];
    const span = item.variants[lang]?.span ?? (scriptureKind(item.path) === "verse" ||
        Array.isArray(index) && index.includes(primary) ? primary : undefined);
    return {path:item.path, lang, ...(span ? {span} : {})};
}

function scriptureEditorSource(location, name) {
    const url = officialStudyURL(location.path, location.lang, location.span);
    const fallback = node("div","scripture-editor-link");
    fallback.hidden = true;
    const [field,value] = input("input",name + "官方連結",url);
    value.readOnly = true;
    const copy = button("拷貝連結","text-button",async () => {
        try { await navigator.clipboard.writeText(url); toast("已拷貝官方連結"); }
        catch { value.focus(); value.select(); }
    });
    fallback.append(field,copy);
    const open = button(location.span ? "官方來源" : "官方篇章","text-button",async () => {
        if (navigator.share) {
            try { await navigator.share({url}); return; }
            catch (error) { if (error.name === "AbortError") return; }
        }
        fallback.hidden = !fallback.hidden;
    },name + "官方來源");
    return {open,fallback};
}

async function saveScriptureText(item, fields) {
    const shelf = getScriptureShelf();
    const current = shelf.entries.find(card => card.id === item.id);
    if (!current) throw new Error("這筆收藏已變更，請重新打開。");
    const variants = {...current.variants};
    const visible = new Set(shelf.visible);
    const corrections = {...shelf.corrections};
    let changed = false;
    for (const {lang,name,editor,link} of fields) {
        const excerpt = editor.value.trim();
        const anchor = link?.value.trim();
        const previous = item.variants[lang];
        const correction = scriptureCorrectionKey(scriptureSource(item,lang));
        if (excerpt === (corrections[correction] ?? previous?.excerpt ?? "").trim() && !anchor) continue;
        let variant = current.variants[lang];
        if (variant?.span !== previous?.span || variant?.excerpt !== previous?.excerpt) {
            throw new Error("這筆收藏已變更，請重新打開。");
        }
        if (!variant && anchor) {
            const ref = parseOfficialPassage(anchor);
            if (ref.path !== item.path || (ref.lang && ref.lang !== lang)) {
                throw new Error("請貼上同一篇演講的" + name + "段落連結。");
            }
            variant = {span:ref.span, verified:true};
        }
        if (!variant && scriptureKind(item.path) === "verse") {
            variant = {span:current.variants[current.origin].span, verified:false};
        }
        if (!variant) throw new Error("請先補上" + name + "的官方段落連結。");
        const updated = {...variant};
        if (excerpt) {
            updated.excerpt = excerpt;
            if (!previous?.excerpt) visible.add(lang);
        } else delete updated.excerpt;
        delete corrections[correction];
        variants[lang] = updated;
        changed = true;
    }
    if (changed) {
        const updated = {...current,variants};
        const next = {...shelf,visible:[...visible],entries:shelf.entries.map(card => card.id === item.id ? updated : card)};
        if (Object.keys(corrections).length) next.corrections = corrections;
        else delete next.corrections;
        await commitScriptureShelf(next);
    }
}

function editScriptureText(item, title) {
    const body = sheet(title);
    body.closest(".sheet").classList.add("scripture-editor-sheet");
    const list = put(node("div","scripture-editor-list"),
        node("p","hint","從官方來源複製所需文字，貼到對應語言。"));
    const extras = put(node("details","scripture-editor-extras"),node("summary","","其他語言"));
    const visible = getScriptureShelf().visible;
    const fields = [];
    for (const [lang,name,locale] of orderedScriptureLanguages()) {
        const variant = item.variants[lang];
        const location = scriptureSource(item,lang);
        const {open,fallback} = scriptureEditorSource(location,name);
        const text = getScriptureShelf().corrections?.[scriptureCorrectionKey(location)] ?? variant?.excerpt ?? "";
        const [,editor] = input("textarea",name + "正文",text,"貼上正文");
        editor.lang = locale;
        editor.rows = 2;
        const section = put(node("section","scripture-editor-field"),
            put(node("div","scripture-editor-heading"), node("h3","",name),open),fallback,editor);
        let link;
        if (!location.span) {
            let field;
            [field,link] = input("input",name + "段落連結","","核對上下文後貼上官方段落連結");
            link.inputMode = "url";
            section.append(field);
        }
        fields.push({lang,name,editor,link});
        (visible.includes(lang) || !visible.length ? list : extras).append(section);
    }
    if (extras.childElementCount > 1) list.append(extras);
    const status = node("p","hint");
    status.setAttribute("role","status");
    const confirm = button("儲存","primary",async () => {
        if (confirm.disabled) return;
        confirm.disabled = true;
        try {
            await saveScriptureText(item,fields);
            closeSheet();
            render();
            toast("正文已儲存");
        } catch (error) { status.textContent = error.message; }
        finally { confirm.disabled = false; }
    });
    body.append(list,put(node("div","scripture-editor-footer"),status,confirm));
}

function shareScriptureLink(location, headingText = "官方原文") {
    const url = officialStudyURL(location.path, location.lang, location.span);
    const body = sheet(headingText);
    const [field, text] = input("textarea", "官方連結", url);
    text.readOnly = true;
    text.rows = 2;
    const status = node("p","hint","分享或複製連結，再用 Gospel Library 或 Safari 開啟。");
    const copy = button("複製連結","pill",async () => {
        try {
            await navigator.clipboard.writeText(url);
            status.textContent = "連結已複製，可貼到 Safari 開啟。";
        } catch {
            text.focus();
            text.select();
            status.textContent = "請長按已選取的連結，使用 iPhone 的「拷貝」。";
        }
    });
    const share = navigator.share && button("分享官方連結","primary",async () => {
        try { await navigator.share({url}); }
        catch (error) { if (error.name !== "AbortError") status.textContent = "可先複製連結，再到 Safari 開啟。"; }
    });
    body.append(field, status, put(node("div","form-actions"), copy, share));
    if (!scriptureCommitPending) {
        const shelf = getScriptureShelf();
        commitScriptureShelf({...shelf, recent:location}).then(render).catch(error => toast(error.message));
    }
}

function scriptureRow(title, subtitle, action) {
    const item = button("", "scene-row scripture-row", action);
    item.append(put(node("span","scene-info"),node("strong","",title),subtitle && node("span","scene-objective",subtitle)),
        node("span","scene-arrow","›"));
    return item;
}

async function removeScriptureBookmark(id) {
    try {
        if (scriptureOpenId === id) clearScriptureLoad();
        const shelf = getScriptureShelf();
        const index = shelf.entries.findIndex(entry => entry.id === id);
        if (index < 0) return;
        const item = shelf.entries[index];
        const next = {...shelf,entries:shelf.entries.filter(entry => entry.id !== id)};
        // Older app versions stored personal text only on the bookmark.
        for (const [lang,variant] of Object.entries(item.variants)) {
            if (variant.snapshot || !variant.excerpt?.trim()) continue;
            next.corrections = {...next.corrections};
            const key = scriptureCorrectionKey({path:item.path,span:variant.span,lang});
            next.corrections[key] ??= variant.excerpt;
        }
        await commitScriptureShelf(next);
        if (scriptureOpenId === id) scriptureOpenId = null;
        scriptureLanguagesOpen = false;
        render();
        toast("已移除收藏",async () => {
            const current = getScriptureShelf();
            if (current.entries.some(entry => entry.id === id)) return;
            const entries = [...current.entries];
            entries.splice(index,0,item);
            try { await commitScriptureShelf({...current,entries}); render(); }
            catch (error) { toast(error.message); }
        });
    } catch (error) { toast(error.message); }
}

async function toggleScriptureBookmark(ref) {
    const shelf = getScriptureShelf();
    const id = targetScriptureId(shelf,ref);
    if (shelf.entries.some(entry => entry.id === id)) return removeScriptureBookmark(id);
    try {
        await commitScriptureShelf(mergeScripturePassage(shelf,ref));
        render();
        toast("已收藏");
    } catch (error) { toast(error.message); }
}

function editScriptureCorrection(item, location, name) {
    const variant = item.variants[location.lang];
    const original = variant.snapshot;
    const key = scriptureCorrectionKey(location);
    const active = scripturePassageVersion(location,variant,getScriptureShelf());
    const body = sheet("修正" + name + "正文");
    const [field,editor] = input("textarea",name + "正文",active.text);
    editor.rows = 5;
    const status = node("p","hint");
    status.setAttribute("role","status");
    const update = async text => {
        if (save.disabled) return;
        save.disabled = true;
        try {
            const shelf = getScriptureShelf();
            const current = shelf.entries.find(entry => entry.id === item.id);
            if (!current) throw new Error("這筆收藏已變更，請重新打開。");
            if (!text) throw new Error("請輸入修正後的正文，或還原官方正文。");
            const corrections = {...shelf.corrections};
            delete corrections[key];
            const version = {...current.variants[location.lang]};
            if (text === original.text) delete version.excerpt;
            else version.excerpt = text;
            const updated = {...current,variants:{...current.variants,[location.lang]:version}};
            const next = {...shelf,entries:shelf.entries.map(entry => entry.id === item.id ? updated : entry)};
            if (Object.keys(corrections).length) next.corrections = corrections;
            else delete next.corrections;
            await commitScriptureShelf(next);
            closeSheet();
            render();
            toast(text === original.text ? "已還原官方正文" : "已儲存個人修正");
        } catch (error) { status.textContent = error.message; }
        finally { save.disabled = false; }
    };
    const save = button("儲存修正","primary",() => update(editor.value.trim()));
    body.append(field,status,put(node("div","form-actions"),
        button("還原官方正文","text-button",() => update(original.text)),save));
}

function clearScriptureLoad() {
    scriptureRequest?.abort();
    scriptureRequest = null;
    scriptureActiveChapter = null;
    scriptureLoadError = "";
}

async function requestScripture(path, apply, allLanguages=false) {
    scriptureRequest?.abort();
    const controller = new AbortController();
    scriptureRequest = controller;
    scriptureLoadError = "";
    render();
    const timer = setTimeout(() => controller.abort(), Object.hasOwn(mormonChapterIndex,path)||storyForPath(path)? 1000000 : 15000);
    try {
        const languages=allLanguages?scriptureLanguages.map(([lang])=>lang):getScriptureShelf().visible;
        const chapter = await loadScriptureDocument(path,controller.signal,languages,partial=>{
            if(scriptureRequest===controller && scriptureBrowsePath===path){scriptureActiveChapter=partial;render();}
        });
        if (scriptureRequest !== controller) return false;
        await apply(chapter);
        return true;
    } catch (error) {
        if (scriptureRequest === controller) {
            scriptureLoadError = controller.signal.aborted || error instanceof TypeError ?
                "暫時無法連線，請連線後再試。" : error.message;
        }
        return false;
    } finally {
        clearTimeout(timer);
        if (scriptureRequest === controller) { scriptureRequest = null; render(); }
        controller.abort();
    }
}

function canHydrateScripture(item) {
    if (!item || !scriptureOnlineIndex[item.path]) return false;
    const index = scriptureOnlineIndex[item.path];
    return scriptureLanguages.some(([lang]) => {
        if (item.variants[lang]?.snapshot) return false;
        const {span} = scriptureSource(item,lang);
        return span && (Array.isArray(index) ? index.includes(span) :
            span.split(/[-,]/).every(anchor => Number(anchor.slice(1)) <= index));
    });
}

async function hydrateScriptureBookmark(id) {
    const item = getScriptureShelf().entries.find(entry => entry.id === id);
    if (!canHydrateScripture(item) || scriptureRequest) return;
    await requestScripture(item.path,async chapter => {
        const shelf = getScriptureShelf();
        const saved = shelf.entries.find(entry => entry.id === id);
        if (scriptureOpenId !== id || !saved) return;
        const updated = attachScriptureSnapshots(saved,chapter);
        await commitScriptureShelf({...shelf,entries:shelf.entries.map(entry => entry.id === id ? updated : entry)});
    },true);
}

async function openScriptureReader(path, span, bookmarkId = null) {
    clearScriptureLoad();
    scriptureBrowsePath = path;
    scriptureReaderBookmark = bookmarkId;
    scriptureOpenId = null;
    scriptureLanguagesOpen = false;
    const opened = await requestScripture(path,chapter => {scriptureActiveChapter = chapter;});
    if(opened && scriptureBrowsePath===path && !scriptureActiveChapter?.errors?.[getScriptureShelf().visible[0]]) {
        const shelf=getScriptureShelf();
        const recent={path,span:span||"p1",lang:shelf.visible[0]||"zho"};
        try{await commitScriptureShelf({...shelf,recent});}catch{}
    }
    if (opened && span && scriptureBrowsePath === path) {
        document.getElementById("reading-" + span.split(/[-,]/, 1)[0])?.scrollIntoView({block:"start"});
    }
}

function leaveScriptureReader(path) {
    clearScriptureLoad();
    scriptureBrowsePath = null;
    scriptureLanguagesOpen = false;
    const bookmark = getScriptureShelf().entries.find(item => item.id === scriptureReaderBookmark);
    scriptureReaderBookmark = null;
    if (bookmark) {
        scriptureOpenId = bookmark.id;
        render();
        hydrateScriptureBookmark(bookmark.id);
        return;
    }
    scriptureReading = true;
    scriptureCatalogPage = storyForPath(path)?null:path.split("/")[3];
    render();
    document.getElementById("chapter-" + path.split("/")[4])?.scrollIntoView({block:"nearest"});
}

function renderScriptureCatalog(frame, panel, book) {
    const counts = mormonChapterVerseCounts[book];
    const title = counts ? mormonBooks[book] : scriptureCollections.bofm;
    const back = button(counts ? "‹ 書卷" : "‹ 讀物", "text-button", () => {
        scriptureCatalogPage = counts ? "books" : null;
        render();
        if (counts) document.getElementById("book-" + book)?.scrollIntoView({block:"nearest"});
    }, counts ? "返回摩爾門經書卷" : "返回讀物瀏覽");
    frame.append(put(node("header","practice-head gutter"),back,node("h1","",title)),panel);
    if (counts) {
        counts.forEach((count, index) => {
            const chapter = index + 1;
            const row = scriptureRow("第 " + chapter + " 章", count + " 節", () => openScriptureReader(mormonChapterPath(book, chapter)));
            row.id = "chapter-" + chapter;
            panel.append(row);
        });
        return;
    }
    panel.append(readingDownloadControls(null));
    for (const [bookId, chapters] of Object.entries(mormonChapterVerseCounts)) {
        const row = scriptureRow(mormonBooks[bookId], chapters.length + " 章", () => {
            scriptureCatalogPage = bookId;
            render();
        });
        row.id = "book-" + bookId;
        panel.append(row);
    }
}

function browseScriptures(panel) {
    const shelf=getScriptureShelf();
    if(shelf.recent && (Object.hasOwn(mormonChapterIndex,shelf.recent.path)||storyForPath(shelf.recent.path))){
        const {title}=scriptureTitle(shelf.recent.path,shelf.recent.span);
        panel.append(button("繼續閱讀 · "+title,"continue-scene",()=>openScriptureReader(shelf.recent.path,shelf.recent.span)));
    }
    panel.append(readingBookShelf());
}

function renderScriptureLibrary(panel) {
    const shelf = getScriptureShelf();
    if (!shelf.entries.length) panel.append(node("p","hint","在 Gospel Library 選取經節或段落，複製分享連結後回這裡收藏。"));
    for (const item of shelf.entries) {
        const {title,context} = scriptureTitle(item.path,item.variants[item.origin].span);
        const count = Object.values(item.variants).filter(variant => variant.snapshot || variant.excerpt).length;
        panel.append(scriptureRow(title, [context,count ? count + " 語可離線讀" : "已存位置"].filter(Boolean).join(" · "), () => {
            clearScriptureLoad();
            scriptureOpenId = item.id;
            scriptureBrowsePath = null;
            render();
            hydrateScriptureBookmark(item.id);
        }));
    }
}

function scriptureDisplayMenu(shelf, canShowRuby, chapterUnits, hasText = Boolean(chapterUnits)) {
    const story=storyForPath(scriptureBrowsePath);
    const toggle = button("語言 · " + shelf.visible.length + " ▾", "pill scripture-language-toggle", () => {
        scriptureLanguagesOpen = !scriptureLanguagesOpen;
        render();
        app.querySelector(".scripture-language-toggle")?.focus();
    });
    toggle.setAttribute("aria-expanded",String(scriptureLanguagesOpen));
    toggle.setAttribute("aria-controls","scripture-language-options");
    const row = put(node("div","conversation-toolbar gutter scripture-language-bar"),toggle);
    if (canShowRuby && shelf.visible.includes("jpn")) {
        const ruby = button("振假名","pill",async () => {
            const current = getScriptureShelf();
            try { await commitScriptureShelf({...current,rubies:current.rubies === false}); render(); }
            catch (error) { toast(error.message); }
        });
        ruby.setAttribute("aria-pressed",String(shelf.rubies !== false));
        row.append(ruby);
    }
    if(story){
        const pictures=button("插畫","pill",async()=>{
            const current=getScriptureShelf();
            try{await commitScriptureShelf({...current,storyPictures:current.storyPictures===false});render();}catch(error){toast(error.message);}
        });
        pictures.setAttribute("aria-pressed",String(shelf.storyPictures!==false));row.append(pictures);
    }
    if (chapterUnits) {
        const jump = node("select","scripture-jump");
        jump.setAttribute("aria-label",story?"跳到頁面":"跳到經節");
        const label = node("option","",story?"跳到頁面":"跳到經節");
        label.value = "";
        jump.append(label);
        for (const anchor of chapterUnits) {
            const option = node("option","","第 " + anchor.slice(1) + (story?" 頁":" 節"));
            option.value = anchor;
            jump.append(option);
        }
        jump.addEventListener("change",() => {
            if (jump.value) document.getElementById("reading-" + jump.value)?.scrollIntoView({block:"start"});
            jump.value = "";
        });
        row.append(jump);
    }
    if (hasText) row.append(speechSpeedControls());
    if (!scriptureLanguagesOpen) return row;
    const options = node("div","conversation-language-menu");
    options.id = "scripture-language-options";
    for (const [code,name] of orderedScriptureLanguages()) {
        const check = node("input");
        check.type = "checkbox";
        check.checked = shelf.visible.includes(code);
        check.value = code;
        check.addEventListener("change",async () => {
            const current = getScriptureShelf();
            const visible = check.checked ? [...new Set([...current.visible,code])] : current.visible.filter(lang => lang !== code);
            try {
                await commitScriptureShelf({...current,visible});
                render();
                if(scriptureBrowsePath){const path=scriptureBrowsePath;requestScripture(path,chapter=>{scriptureActiveChapter=chapter;});}
                app.querySelector("#scripture-language-options input[value=\"" + code + "\"]")?.focus();
            } catch (error) { check.checked = !check.checked; toast(error.message); }
        });
        options.append(put(node("label","conversation-language-option"),check,node("span","",name)));
    }
    row.append(options);
    return row;
}

function scriptureTextBlock([,name,locale,language], location, version, prefs, action, status) {
    const id = "scripture:" + scriptureCorrectionKey(location);
    const ruby = language === "ja" && version.ruby?.map(mark => ({...mark,manual:true}));
    const audio = playButton({id,language,text:version.text,ruby},
        "朗讀" + name + " · " + scriptureTitle(location.path,location.span).title);
    const block = node("article","scripture-card");
    block.append(put(node("header","scripture-card-heading"),node("h2","",name),
        status && node("span","scripture-status",status),put(node("div","cluster scripture-card-controls"),audio,action)));
    const body = node("p","scripture-excerpt");
    sentence(body,{...version,locale,language},prefs.rubies !== false && Boolean(version.ruby),true);
    block.append(body);
    return block;
}

function renderScriptureReader(frame,panel,path,shelf) {
    const {title,context} = scriptureTitle(path);
    const story=storyForPath(path);
    const units = scriptureActiveChapter?.path === path ? Object.keys(scriptureActiveChapter.units) : null;
    frame.append(put(node("header","practice-head gutter"),
        button(scriptureReaderBookmark ? "‹ 收藏" : story?"‹ 讀物":"‹ 章節","text-button",() => leaveScriptureReader(path),
            scriptureReaderBookmark ? "返回原收藏" : "返回章節目錄"),
        node("h1","",title)),scriptureDisplayMenu(shelf,true,units),panel);
    if (context) panel.append(node("p","scripture-citation",context));
    if(story)panel.append(readingDownloadControls(story),storyCredits(story,scriptureActiveChapter));
    if (!units) {
        const status = node("p","hint",scriptureRequest ? "正在讀取本機或匯入正文…" : scriptureLoadError || "請連線後載入正文。");
        status.setAttribute("role","status");
        panel.append(put(node("div","scripture-network-status"),status,
            !scriptureRequest && button("再試一次","pill",() => openScriptureReader(path,null,scriptureReaderBookmark))));
        return;
    }
    const selected = orderedScriptureLanguages().filter(([lang]) => shelf.visible.includes(lang));
    const failed=selected.filter(([lang])=>scriptureActiveChapter?.errors?.[lang]);
    if(scriptureRequest||failed.length){panel.append(put(node("div","scripture-network-status"),node("p","hint",scriptureRequest?"正在匯入尚未取得的語言…":failed.map(([lang,name])=>name+"："+scriptureActiveChapter.errors[lang]).join("；")),!scriptureRequest&&button("重試未完成語言","pill",()=>requestScripture(path,chapter=>{scriptureActiveChapter=chapter;}))));}
    if (!selected.length) panel.append(node("p","hint","從上方「語言」選擇要閱讀的版本。"));
    for (const span of units) {
        const section = node("section","scripture-unit");
        section.id = "reading-" + span;
        const label = "第 " + span.slice(1) + (story?" 頁":" 節");
        const ref = {path,span,lang:selected[0]?.[0] || "zho"};
        const id = targetScriptureId(shelf,ref);
        const saved = shelf.entries.find(entry => entry.id === id);
        const bookmark = button(saved ? "★" : "☆","icon scripture-bookmark",() => toggleScriptureBookmark(ref),
            (saved ? "取消收藏" : "收藏") + label);
        bookmark.setAttribute("aria-pressed",String(Boolean(saved)));
        section.append(put(node("header","scripture-unit-heading"),node("h2","",label),bookmark));
        if(story&&shelf.storyPictures!==false)section.append(storyPicture(story,Number(span.slice(1))));
        for (const row of selected) {
            const [lang] = row;
            const location = {path,span,lang};
            const variant = saved?.variants[lang];
            const original = activeScripture(path,span,lang);
            const version = scripturePassageVersion(location,variant?.span === span ? variant : null,shelf);
            if(!version)continue;
            const status = original && version.text !== original.text ? "個人修正" : null;
            section.append(scriptureTextBlock(row,location,version,shelf,null,status));
        }
        panel.append(section);
    }
    if(story)return;
    const chapterIndex = mormonChapterPaths.indexOf(path);
    const navigation = node("nav","scripture-chapter-nav");
    navigation.setAttribute("aria-label","切換章節");
    for (const [step, label, text] of [[-1,"上一章","‹ 上一章"],[1,"下一章","下一章 ›"]]) {
        const destination = mormonChapterPaths[chapterIndex + step];
        if (!destination) continue;
        const nextTitle = scriptureTitle(destination).title;
        navigation.append(button(text,"pill",() => openScriptureReader(destination,null,scriptureReaderBookmark),label + " · " + nextTitle));
    }
    panel.append(navigation);
}

function renderScriptureCard(frame, panel, item, shelf) {
    const {title,context} = scriptureTitle(item.path,item.variants[item.origin].span);
    const ordered = orderedScriptureLanguages();
    const selected = ordered.filter(([lang]) => shelf.visible.includes(lang));
    const hasText = selected.some(([lang]) => scripturePassageVersion(scriptureSource(item,lang),item.variants[lang],shelf));
    frame.append(put(node("header","practice-head gutter"),
        button("‹ 收藏","text-button",() => {clearScriptureLoad(); scriptureOpenId = null; scriptureLanguagesOpen = false; render();},"返回讀物收藏"),
        node("h1","",title),
        button("★","icon scripture-bookmark scripture-remove",() => removeScriptureBookmark(item.id),"移除收藏")),
        scriptureDisplayMenu(shelf,Boolean(item.variants.jpn?.snapshot?.ruby?.length),null,hasText),panel);
    if (context) panel.append(node("p","scripture-citation",context));
    if (!selected.length) panel.append(node("p","hint","從上方「語言」選擇要閱讀的版本。"));
    const missing = [];
    const isTalk = scriptureKind(item.path) === "talk";
    for (const row of selected) {
        const [lang,name] = row;
        const variant = item.variants[lang];
        const location = scriptureSource(item,lang);
        const original = variant?.snapshot;
        const version = scripturePassageVersion(location,variant,shelf);
        if (!version) { missing.push(name); continue; }
        const action = original && button("修正","text-button scripture-correct",() => editScriptureCorrection(item,location,name),
            "修正" + name + "正文");
        const status = original && version.text !== original.text ? "個人修正" :
            isTalk && !original && !variant?.verified ? "段落待核對" : null;
        panel.append(scriptureTextBlock(row,location,version,shelf,action,status));
    }
    const footer = node("div","scripture-card-footer");
    if (canHydrateScripture(item)) {
        const hint = scriptureRequest ? "正在補入這筆收藏的正文…" : scriptureLoadError || "連線後可補入這筆收藏的正文。";
        footer.append(node("p","hint",hint));
        if (!scriptureRequest) footer.append(button("載入收藏正文","pill",() => hydrateScriptureBookmark(item.id)));
    } else if (missing.length) footer.append(node("p","hint",missing.join("、") + "尚未收錄正文。"));
    if (!Object.values(item.variants).some(variant => variant.snapshot) && !canHydrateScripture(item)) {
        footer.append(button("個人摘錄","text-button",() => editScriptureText(item,"個人摘錄")));
    }
    if (Object.hasOwn(mormonChapterIndex,item.path)||storyForPath(item.path)) {
        footer.append(button(storyForPath(item.path)?"開啟讀物":"開啟整章","pill",() => openScriptureReader(item.path,item.variants[item.origin].span,item.id)));
    }
    const sources = put(node("details","scripture-sources"),node("summary","","官方來源"));
    for (const [lang,name] of selected.length ? selected : ordered) {
        const variant = item.variants[lang];
        const location = scriptureSource(item,lang);
        const verified = variant?.verified;
        sources.append(put(node("div","scripture-source-row"),
            button(name,"text-button",() => shareScriptureLink(location),name + "官方來源"),
            node("span","hint",verified ? "位置已核對" : isTalk ? "段落待核對" : "經節位置")));
    }
    footer.append(storyForPath(item.path)?storyCredits(storyForPath(item.path),scriptureActiveChapter):sources);
    panel.append(footer);
}

function renderScriptures() {
    const shelf = getScriptureShelf();
    const item = shelf.entries.find(entry => entry.id === scriptureOpenId);
    const view = item?.id ?? scriptureBrowsePath ?? scriptureCatalogPage ?? (scriptureReading ? "browse" : "library");
    const previous = app.querySelector(".scripture-scroll");
    const sameView = previous?.dataset.view === view;
    const oldTop = sameView ? previous.scrollTop : 0;
    const top = sameView ? previous.getBoundingClientRect().top : 0;
    const unit = sameView && Array.from(previous.querySelectorAll(".scripture-unit")).find(row => row.getBoundingClientRect().bottom > top);
    const offset = unit ? unit.getBoundingClientRect().top - top : 0;
    const frame = node("div","frame scripture-frame");
    const panel = node("section","scroll gutter scripture-scroll");
    panel.dataset.view = view;
    if (item) renderScriptureCard(frame,panel,item,shelf);
    else if (scriptureBrowsePath) renderScriptureReader(frame,panel,scriptureBrowsePath,shelf);
    else if (scriptureCatalogPage) renderScriptureCatalog(frame,panel,scriptureCatalogPage);
    else {
        const read = button("瀏覽","text-button",() => {scriptureReading = true; render();});
        const saved = button("收藏","text-button",() => {scriptureReading = false; render();});
        read.setAttribute("aria-pressed",String(scriptureReading));
        saved.setAttribute("aria-pressed",String(!scriptureReading));
        const paste = button("貼上並收藏","pill",pasteOfficialScripture);
        frame.append(heading(),homeTabs(),put(node("div","scripture-nav gutter"),read,saved,paste),panel);
        if (scriptureReading) browseScriptures(panel);
        else renderScriptureLibrary(panel);
    }
    app.replaceChildren(frame);
    const sameUnit = unit && document.getElementById(unit.id);
    const destination = sameUnit ? sameUnit.getBoundingClientRect().top - panel.getBoundingClientRect().top - offset : oldTop;
    panel.scrollTop = destination;
}

document.addEventListener("click", event => {
    if (scriptureLanguagesOpen && event.target?.isConnected && !event.target.closest?.(".scripture-language-bar")) {
        scriptureLanguagesOpen = false;
        app.querySelector("#scripture-language-options")?.remove();
        app.querySelector(".scripture-language-toggle")?.setAttribute("aria-expanded","false");
    }
},true);
document.addEventListener("keydown",event => {
    if (scriptureLanguagesOpen && event.key === "Escape") {
        scriptureLanguagesOpen = false;
        render();
        app.querySelector(".scripture-language-toggle")?.focus();
    }
});
