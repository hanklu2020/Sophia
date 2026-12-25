"use strict";

const app = document.getElementById("app");
const overlay = document.getElementById("overlay");
const notice = document.getElementById("toast");
const native = window.webkit?.messageHandlers?.growth;
const requests = new Map();
let sequence = 0;
let state;
let voices = [];
let voiceRequest;
let hasKey = false;
let language = "zh";
let cardID = null;
let detailPath = [];
let filter = "";
let showSearch = false;
let showFavorites = false;
let playback;
let speechToken = 0;
let toastTimer;
let saveQueue = Promise.resolve();
let suppressClick = 0;
const positions = new Map();

window.growthReply = ({id,result,error}) => {
    const request = requests.get(id);
    if (!request) return;
    requests.delete(id);
    clearTimeout(request.timeout);
    if (error) request.reject(new Error(error));
    else request.resolve(result);
};

function send(action,payload = {}) {
    if (!native) return preview(action,payload);
    return new Promise((resolve,reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => {
            requests.delete(id);
            reject(new Error("操作逾時，請再試一次。"));
        }, action === "key" ? 300000 : 55000);
        requests.set(id,{resolve,reject,timeout});
        native.postMessage({id,action,payload});
    });
}

function preview(action,payload) {
    if (action === "ready") {
        return sophiaStorage.read().then(book => ({book, voices:sophiaSpeech.voices(), hasKey:false}));
    }
    if (action === "save") return sophiaStorage.write(payload);
    if (action === "ruby") return japaneseAnalyze(payload.text).then(data=>data.ruby);
    if (action === "play") return sophiaSpeech.play(payload);
    if (action === "stop") return Promise.resolve(sophiaSpeech.stop());
    if (action === "key" || action === "generate") return Promise.reject(new Error("請使用 iPhone App。"));
    if (action === "keyStatus") return Promise.resolve(false);
    if (action === "voices") return sophiaSpeech.listVoices();
    if (action === "usage") return Promise.resolve({used:0,limit:10});
    if (action === "generationLimit") return Promise.resolve({used:0,limit:payload.limit});
    return Promise.resolve(true);
}

function loadVoices() {
    if (!voiceRequest || !native) {
        voiceRequest = send("voices").then(list => { voices = list; }).catch(error => {
            voiceRequest = undefined;
            toast(error.message);
        });
    }
    return voiceRequest;
}

async function checkKey() {
    try { hasKey = await send("keyStatus"); }
    catch (error) { toast(error.message); }
}

function save() {
    const snapshot = JSON.parse(JSON.stringify(state));
    saveQueue = saveQueue.catch(() => {}).then(() => send("save",snapshot));
    saveQueue.catch(error => toast(error.message));
    return saveQueue;
}

function node(tag,classes,text) {
    const element = document.createElement(tag);
    if (classes) element.className = classes;
    if (text !== undefined) element.textContent = text;
    return element;
}

function put(parent,...children) {
    parent.append(...children.filter(Boolean));
    return parent;
}

function button(text,classes,run,label) {
    const result = node("button",classes,text);
    result.type = "button";
    if (label) result.setAttribute("aria-label",label);
    result.addEventListener("click",() => {
        if (performance.now() >= suppressClick) run();
    });
    return result;
}

function input(tag,name,value,placeholder) {
    const item = node(tag);
    if (tag === "input") item.type = "text";
    item.value = value || "";
    item.placeholder = placeholder || "";
    item.setAttribute("aria-label",name);
    return [put(node("label","field"),node("span","",name),item),item];
}

function toast(text,action) {
    clearTimeout(toastTimer);
    notice.replaceChildren(node("span","",text));
    if (action) notice.append(button("復原","",() => {
        action();
        notice.replaceChildren();
    }));
    toastTimer = setTimeout(() => notice.replaceChildren(), action ? 7200 : 3300);
}

function localeLanguage(code) {
    if (/^zh-(HK|MO)$/i.test(code)) return "yue";
    return code.split(/[-_]/)[0].toLowerCase();
}

const displayNames = new Intl.DisplayNames(["zh-Hant"],{type:"language"});
const regionNames = new Intl.DisplayNames(["zh-Hant"],{type:"region"});
function resource(id) {
    if (baseLanguages[id]) return baseLanguages[id];
    const match = voices.find(voice => localeLanguage(voice.code) === id);
    let name = id;
    try { name = displayNames.of(id) || id; } catch {}
    return {name, native:match?.label || name, locale:match?.code || id};
}

function regionLabel(code) {
    const region = code?.split("-").find((part,index) => index > 0 && /^[A-Z]{2}$/.test(part));
    if (!region) return code || "";
    try { return regionNames.of(region) || code; } catch { return code; }
}

function allLanguages() {
    return [...new Set([...state.order,...baseOrder,
        ...voices.map(voice => localeLanguage(voice.code)), ...state.cards.flatMap(card => card.versions.map(v => v.language))])];
}

function accent(id) { return state.accents[id] || resource(id).locale; }

function currentCard() { return state.cards.find(card => card.id === cardID); }

function sentence(parent,version,showRuby,markCore=false) {
    parent.lang = version.locale || accent(version.language);
    coreRenderSentence(parent,version,showRuby,markCore);
    japaneseEnhance(parent,version,showRuby,markCore);
    return parent;
}

function settlePlayback(token, finished) {
    if (playback?.token !== token) return;
    const {onFinished} = playback;
    playback = null;
    updatePlayback();
    if (finished) onFinished?.();
}

window.growthSpeechEnded = (token, finished = true) => settlePlayback(token, finished);
window.addEventListener("pagehide", stopPlayback);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopPlayback(); });

function updatePlayback() {
    for (const control of document.querySelectorAll("[data-play-id]")) {
        const active = playback?.version.id === control.dataset.playId &&
            (!control.dataset.playSlow || control.dataset.playSlow === String(playback.slow));
        control.classList.toggle("is-playing",active);
        control.setAttribute("aria-label",active ? "停止朗讀" : control.dataset.playLabel);
    }
}

function playButton(version, label = "朗讀「" + version.text + "」") {
    const control = button("","icon speaker",() => play(version),label);
    control.dataset.playId = version.id;
    control.dataset.playLabel = label;
    return control;
}

function stopPlayback() {
    if (!playback) return;
    playback = null;
    updatePlayback();
    send("stop").catch(error => toast(error.message));
}

async function play(version,restart = false,slow = state.slow === true,onFinished) {
    if (!restart && playback?.version.id === version.id && playback.slow === slow) {
        stopPlayback();
        return;
    }
    stopPlayback();
    const token = ++speechToken;
    playback = {version,token,slow,onFinished};
    updatePlayback();
    const code = version.locale || accent(version.language);
    try {
        const result = await send("play",{code,text:version.speechText || speechTextFor(version),voice:state.voicePrefs[code] || "",slow,token});
        if (result === false) throw new Error("無法播放這句，請再試一次。");
    } catch (error) {
        if (playback?.token !== token) return;
        settlePlayback(token, false);
        toast(error.message);
    }
}

function heading() {
    const mark = node("img","mark");
    mark.src = "mark.png"; mark.alt = "";
    const brand = put(node("div","brand"),mark,node("span","","Sophia"));
    return put(node("header","top gutter"),brand,put(node("div","top-actions"),
        showLibrary() ? button("","icon search-icon",() => toggleSearch(),"搜尋句子") : null,
        button("⋯","icon",settings,"設定")));
}

function positionKey() { return language + (showFavorites ? "-favorites" : ""); }

function remember() {
    const list = app.querySelector(".language-list");
    if (list) positions.set(positionKey(),list.scrollTop);
}

function switchLanguage(next) {
    if (!next || next === language) return;
    remember();
    filter = "";
    state.active = language = next;
    render();
    save();
}

function languageBar() {
    const index = state.order.indexOf(language);
    const previous = state.order[index-1];
    const next = state.order[index+1];
    return put(node("nav","nav gutter"),
        previous ? button("‹ " + resource(previous).name,"nav-side",() => switchLanguage(previous)) : node("span"),
        button(resource(language).name,"nav-current",languagePicker,"選擇與編排語言，目前" + resource(language).name),
        next ? button(resource(next).name + " ›","nav-side",() => switchLanguage(next)) : node("span"));
}

function searchField() {
    const field = node("input");
    field.type = "search";
    field.placeholder = "搜尋" + resource(language).name + "句子";
    field.setAttribute("aria-label",field.placeholder);
    field.value = filter;
    field.addEventListener("input",() => {
        filter = field.value;
        const list = app.querySelector(".language-list");
        fillList(list);
        list.scrollTop = 0;
    });
    return put(node("div","search-wrap gutter"),field);
}

function toggleSearch() {
    remember();
    showSearch = !showSearch;
    filter = "";
    render();
    if (showSearch) app.querySelector('input[type="search"]').focus();
}

function fillList(list) {
    list.replaceChildren();
    const query = filter.toLocaleLowerCase().trim();
    const visible = new Map();
    for (const card of state.cards) {
        if (showFavorites && !card.favorite) continue;
        const local = card.versions.filter(v => v.language === language);
        const first = local[0];
        if (!first || (query && !local.some(v => (v.text + " " + v.ruby.map(r => r.reading).join(" ")).toLocaleLowerCase().includes(query)))) continue;
        visible.set(card.id,{version:first,favorite:card.favorite});
    }
    function addRow(id,group) {
        const {version:first,favorite} = visible.get(id);
        const read = sentence(node("div","sentence row-main"),first,state.rubies,true);
        const openCard = () => {
            if (performance.now() < suppressClick) return;
            remember();
            detailPath = [...list.querySelectorAll(".row[data-drop-id]")].map(row => row.dataset.dropId);
            cardID = id;
            render();
        };
        read.tabIndex = 0;
        read.setAttribute("role","group");
        read.setAttribute("aria-label","句卡：按 Enter 開啟");
        read.addEventListener("click",openCard);
        read.addEventListener("keydown",event => {
            if (event.target===read && ["Enter"," "].includes(event.key)) { event.preventDefault();openCard(); }
        });
        read.dataset.dragId = id;
        read.dataset.dragLabel = first.text;
        const star = favorite ? node("span","favorite-marker","★") : null;
        if (star) star.setAttribute("aria-label","已收藏");
        const line = put(node("article",group ? "row group-member" : "row"),read,
            put(node("div","row-audio"),playButton(first),star));
        line.dataset.dropId = id;
        if (group) line.dataset.parentId = group.id;
        list.append(line);
    }
    for (const item of state.layout) {
        if (typeof item === "string") {
            if (visible.has(item)) addRow(item);
            continue;
        }
        const cards = item.cards.filter(id => visible.has(id));
        if (!cards.length) continue;
        const expanded = Boolean(query) || !item.collapsed;
        const label = button("","group-label",() => {
            if (query) return;
            item.collapsed = !item.collapsed;
            save();
            refreshLayout();
        },item.name + "，" + cards.length + " 句");
        label.setAttribute("aria-expanded",String(expanded));
        label.dataset.dragId = item.id;
        label.dataset.dragLabel = item.name;
        label.append(node("span","group-chevron",expanded ? "⌄" : "›"),
            node("strong","",item.name),node("span","group-count",cards.length + " 句"));
        const head = put(node("div","group-heading"),label,
            button("⋯","icon",() => showGroupMenu(item),item.name + "的群組操作"));
        head.dataset.group = "true";
        head.dataset.dropId = item.id;
        list.append(head);
        if (expanded) for (const id of cards) addRow(id,item);
    }
    if (list.children.length === 0) {
        list.append(put(node("div","empty"),node("p","",query ? "找不到符合的句子。" :
            showFavorites ? "這個語言還沒有收藏。" : "這個語言還沒有句子。"),
            !query && !showFavorites ? button("新增一句","pill",() => edit()) : null));
    }
    coreApplyMarkPreference();
    updatePlayback();
}

function changeBySwipe(x,y) {
    if (Math.abs(x) < 52 || Math.abs(x) < Math.abs(y) * 1.45) return;
    suppressClick = performance.now() + 260;
    switchLanguage(state.order[state.order.indexOf(language) + (x < 0 ? 1 : -1)]);
}

function addSwipe(surface,swipe = changeBySwipe) {
    let start;
    surface.addEventListener("touchstart",event => {
        const touch = event.touches[0];
        start = event.touches.length === 1 ? {x:touch.clientX,y:touch.clientY} : null;
    },{passive:true});
    surface.addEventListener("touchcancel",() => { start = null; },{passive:true});
    surface.addEventListener("touchend",event => {
        if (!start) return;
        const touch = event.changedTouches[0];
        if (touch) swipe(touch.clientX - start.x,touch.clientY - start.y);
        start = null;
    },{passive:true});
}

function browseDetail(x,y) {
    if (Math.abs(x) < 52 || Math.abs(x) < Math.abs(y) * 1.45) return;
    suppressClick = performance.now() + 260;
    const existing = new Set(state.cards.filter(card => card.id === cardID || !showFavorites || card.favorite).map(card => card.id));
    const path = detailPath.filter(id => existing.has(id));
    const current = path.indexOf(cardID);
    if (current === -1) return;
    const next = path[current + (x < 0 ? 1 : -1)];
    if (!next) return;
    stopPlayback();
    detailPath = showFavorites && !currentCard()?.favorite ? path.filter(id => id !== cardID) : path;
    cardID = next;
    render();
}

function returnToList() {
    const last = cardID;
    cardID = null;
    detailPath = [];
    render();
    const row = [...app.querySelectorAll(".row[data-drop-id]")].find(element => element.dataset.dropId === last);
    row?.scrollIntoView({block:"nearest"});
}

function renderHome() {
    const frame = node("div","frame");
    const list = node("section","scroll language-list gutter");
    list.setAttribute("aria-label", resource(language).name + "句子");
    fillList(list);
    addListGestures(list);
    const nav = languageBar();
    addSwipe(nav);
    app.replaceChildren(put(frame,heading(),homeTabs(),nav,showSearch ? searchField() : null,list,
        button("+","fab",() => edit(),"新增一句")));
    list.scrollTop = positions.get(positionKey()) || 0;
}

function render() {
    if (!state) return;
    app.setAttribute("aria-busy","false");
    const card = currentCard();
    if (card) renderDetail(card);
    else if (practiceSetup) renderPracticeSetup();
    else if (practiceOpen) renderPractice();
    else if (state.homeView === "scriptures") renderScriptures();
    else if (showLibrary()) renderHome();
    else renderScenesHome();
    coreMountLauncher();
    coreApplyMarkPreference();
    if (playback?.version.id.startsWith("scripture:") &&
        !app.querySelector(`[data-play-id="${CSS.escape(playback.version.id)}"]`)) stopPlayback();
    updatePlayback();
}

function redrawDetail() {
    const scroll = app.querySelector(".detail-scroll")?.scrollTop || 0;
    render();
    const next = app.querySelector(".detail-scroll");
    if (next) next.scrollTop = scroll;
}

function renderDetail(card) {
    const frame = node("div","frame");
    const title = put(node("header","detail-head gutter"),
        button("‹ " + resource(language).name,"text-button",returnToList,"返回句庫"),
        node("h1","","句卡"),
        put(node("div","cluster detail-actions"),
            button(card.favorite ? "★" : "☆","icon",() => { card.favorite = !card.favorite; save(); redrawDetail(); },
                card.favorite ? "取消收藏" : "收藏"),
            button("⋯","icon",() => cardGroupMenu(card),"整理句卡")));
    const panel = node("section","scroll detail-scroll gutter");
    const order = [...new Set([...state.order,...card.versions.map(v => v.language)])];
    for (const id of order) {
        const group = card.versions.filter(v => v.language === id);
        if (!group.length) continue;
        const main = group[0];
        const title = put(node("h2"),node("span",id === language ? "entry-language" : "",resource(id).name));
        if (main.locale) title.append(node("small","",regionLabel(main.locale)));
        const block = put(node("article","version"),versionLine(card,main,title,true));
        if (group.length > 1) {
            const more = put(node("details","alternates"),node("summary","","其他說法（" + (group.length - 1) + "）"));
            for (const version of group.slice(1)) {
                const label = node("p","meta",version.label || regionLabel(version.locale) || "備選說法");
                more.append(put(node("section","alternate"),versionLine(card,version,label,false)));
            }
            block.append(more);
        }
        panel.append(block);
    }
    const missing = cardMissingLanguages(card);
    const missingLabel = missing.length > 2 ? missing.length + " 種語言" : missing.map(id => resource(id).name).join("、");
    panel.append(put(node("div","actions"),
        missing.length ? button("補齊 " + missingLabel,"pill",() => completeCard(card)) : null,
        button("產生說法","pill",() => generateMenu(card,preferredSource(card))),
        button("重新審校這張卡","text-button",() => generateMenu(card,preferredSource(card),{mode:"review"}))));
    addSwipe(panel,browseDetail);
    app.replaceChildren(put(frame,title,detailToolbar(card),panel));
}

function detailToolbar(card) {
    const display = node("div","display-options");
    for (const [label,field] of [["語感","notes"],["振假名","rubies"]]) {
        const enabled = state[field] !== false;
        const toggle = button(label,"",() => {
            state[field] = !enabled;
            save();
            redrawDetail();
        },(enabled ? "隱藏" : "顯示") + label);
        toggle.setAttribute("aria-pressed",String(enabled));
        display.append(toggle);
    }
    if (card.context || card.situation?.audience) display.append(button("情境","context-tool",() => editContext(card)));
    return put(node("div","detail-toolbar gutter"),display,speechSpeedControls());
}

function speechSpeedControls() {
    const controls = node("div","speed");
    controls.setAttribute("role","group");
    controls.setAttribute("aria-label","朗讀速度");
    for (const [label,slow] of [["正常",false],["慢速",true]]) {
        const mode = button(label,"",() => {
            if (Boolean(state.slow) === slow) return;
            state.slow = slow;
            for (const option of controls.children) option.setAttribute("aria-pressed",String(option === mode));
            save();
            if (playback) play(playback.version,true);
        });
        mode.setAttribute("aria-pressed",String(Boolean(state.slow) === slow));
        controls.append(mode);
    }
    return controls;
}

function versionLine(card,version,label,primary) {
    const text = put(node("div","version-text"),label,sentence(node("p","sentence"),version,state.rubies,true));
    const detail = [primary ? version.label : "",situationLabel(version.situation,false)].filter(Boolean).join(" · ");
    if (detail) text.append(node("p","hint version-label",detail));
    const controls = put(node("div","cluster"),playButton(version),button("⋯","icon",
        () => versionMenu(card,version,primary),primary ? resource(version.language).name + "句子的操作" : "備選句子的操作"));
    return put(node("div","version-line"),text,controls,
        state.notes !== false && version.note ? node("p","usage-inline",version.note) : null);
}

function preferredSource(card) { return card.versions.find(v => v.id === card.originId) || card.versions[0]; }

function closeSheet() {
    if (overlay.querySelector('[data-committing="true"]')) return;
    const wasCore = Boolean(overlay.querySelector(".core-sheet"));
    overlay.replaceChildren();
    app.inert = false;
    if (wasCore) coreRestoreFocus();
}

function sheet(title) {
    overlay.replaceChildren();
    app.inert = true;
    const dialog = node("section","sheet");
    dialog.setAttribute("role","dialog");
    dialog.setAttribute("aria-modal","true");
    dialog.setAttribute("aria-label",title);
    const content = node("div","sheet-body");
    overlay.append(put(dialog,put(node("header","sheet-header"),node("h2","",title),
        button("×","icon",closeSheet,"關閉")), content));
    overlay.onclick = event => { if (event.target === overlay) closeSheet(); };
    syncSheetViewport();
    return content;
}

function menuItem(text,run,danger = false,hint) {
    const item = button("","sheet-row" + (danger ? " danger" : ""),run);
    item.append(put(node("span"),node("span","",text),hint ? node("small","",hint) : null));
    return item;
}

function languagePicker() {
    const body = sheet("語言");
    for (const id of state.order) body.append(menuItem(resource(id).name,() => {
        closeSheet();
        switchLanguage(id);
    },false,id === language ? "目前頁面" : null));
    body.append(put(node("div","form-actions"),button("編排語言","pill",languageOrder)));
}

function moveLanguage(from,to) {
    if (from < 0 || to < 0 || to >= state.order.length || from === to) return;
    const [id] = state.order.splice(from,1);
    state.order.splice(to,0,id);
    save();
    render();
    languageOrder();
}

function languageOrder() {
    const body = sheet("編排語言");
    const rows = node("div");
    for (const [index,id] of state.order.entries()) {
        const line = put(node("div","sheet-row"),node("span","",resource(id).name));
        line.dataset.position = index;
        const handle = button("≡","icon handle",() => {},resource(id).name + "排序把手");
        handle.addEventListener("pointerdown",event => {
            handle.setPointerCapture(event.pointerId);
            line.classList.add("moving-lang");
        });
        handle.addEventListener("pointercancel",() => line.classList.remove("moving-lang"));
        handle.addEventListener("pointerup",event => {
            line.classList.remove("moving-lang");
            const destination = document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-position]");
            if (destination) moveLanguage(index,Number(destination.dataset.position));
        });
        const hide = button("−","icon",() => {
            if (state.order.length <= 1) { toast("首頁至少保留一個語言。"); return; }
            state.order.splice(index,1);
            if (id === language) state.active = language = state.order[Math.min(index,state.order.length - 1)];
            save();
            render();
            languageOrder();
        }, "從首頁隱藏" + resource(id).name);
        put(line,put(node("div","cluster"),hide,
            button("↑","icon",() => moveLanguage(index,index-1),"將" + resource(id).name + "向前移"),
            button("↓","icon",() => moveLanguage(index,index+1),"將" + resource(id).name + "向後移"),handle));
        rows.append(line);
    }
    body.append(rows,put(node("div","form-actions"),button("加入語言","pill",addHomeLanguage)));
}

function addHomeLanguage() {
    const body = sheet("加入語言");
    const [field,search] = input("input","搜尋","", "例如法文");
    const result = node("div");
    const fill = () => {
        const query = search.value.toLowerCase().trim();
        result.replaceChildren();
        for (const id of allLanguages()) {
            if (state.order.includes(id) || ![resource(id).name,resource(id).native,id].some(name => name.toLowerCase().includes(query))) continue;
            result.append(menuItem(resource(id).name,() => {
                state.order.push(id);
                save();
                render();
                languageOrder();
            }));
        }
        if (!result.children.length) result.append(node("p","hint","這個範圍沒有可加入的語言。"));
    };
    search.addEventListener("input",fill);
    body.append(field,result);
    fill();
    loadVoices().then(() => { if (overlay.contains(body)) fill(); });
}

function toggleRuby() { state.rubies = !state.rubies; save(); redrawDetail(); }

async function settings() {
    await checkKey();
    const body = sheet("設定");
    body.append(
        node("p","hint","Sophia "+document.querySelector('meta[name="sophia-version"]').content),
        menuItem("日文字典（離線）",japaneseDictionarySettings),
        menuItem("西班牙語字典（離線）",()=>multilingualSettings("es")),
        menuItem("韓文字典（離線）",()=>multilingualSettings("ko")),
        menuItem("資料管理",dataManagement),
        menuItem("找缺少語言的句卡",findMissingCards),
        menuItem("編排語言",languageOrder),
        menuItem(state.rubies ? "隱藏日文振假名" : "顯示日文振假名",() => { closeSheet(); toggleRuby(); }),
        menuItem(showFavorites ? "顯示所有句子" : "只看收藏",() => { closeSheet(); remember(); showFavorites = !showFavorites; state.favoritesOnly = showFavorites; state.homeView = "library"; save(); render(); }),
        menuItem("口音與朗讀聲音",voiceMenu),
        menuItem("每日生成上限",usageSettings),
        menuItem("Gemini API 金鑰",async () => {
            try { hasKey = await send("key"); settings(); }
            catch (error) { toast(error.message); }
        },false,hasKey ? "已設定" : "任意新句的生成需要金鑰和網路"));
}

async function voiceMenu() {
    const body = sheet("口音與朗讀聲音");
    body.append(node("p","hint","正在讀取 iPhone 上的語音…"));
    await loadVoices();
    if (!overlay.contains(body)) return;
    body.replaceChildren();
    for (const id of state.order) body.append(menuItem(resource(id).name,() => chooseVoice(id),false,regionLabel(accent(id))));
}

function chooseVoice(id) {
    const body = sheet(resource(id).name + "聲音");
    const matching = sophiaSpeech.catalog(voices.filter(voice => localeLanguage(voice.code) === id),state.voicePrefs);
    const target = accent(id);
    const preferred = matching.filter(voice => voice.code === target);
    const others = matching.filter(voice => voice.code !== target);
    const selected = state.voicePrefs[target];
    preferred.sort((a,b) => Number(b.id === selected) - Number(a.id === selected));
    function appendVoice(parent,voice) {
        parent.append(put(node("div","sheet-row"),button("","caption",() => {
            state.accents[id] = voice.code;
            state.voicePrefs[voice.code] = voice.id;
            save();
            voiceMenu();
        },voice.name + "，" + regionLabel(voice.code)),
        button("試聽","text-button",async () => {
            const sample = samples.find(item => item.text[id])?.text[id] || currentCard()?.versions.find(v => v.language === id)?.text;
            if (!sample) { toast("先新增一句" + resource(id).name + "即可試聽。"); return; }
            try { stopPlayback(); await send("play",{code:voice.code,text:sample,voice:voice.id}); }
            catch (error) { toast(error.message); }
        })));
        const caption = parent.lastChild.firstChild;
        caption.append(node("span","",voice.name),node("small","",regionLabel(voice.code) +
            (state.voicePrefs[voice.code] === voice.id && accent(id) === voice.code ? " · 已選" : "")));
    }
    if (!matching.length) {
        body.append(node("p","hint","這台 iPhone 目前沒有這個語言的系統聲音。"));
        return;
    }
    const primary = preferred.length ? preferred : others;
    const visible = primary.slice(0,3);
    for (const voice of visible) appendVoice(body,voice);
    const remaining = [...primary.slice(3),...(preferred.length ? others : [])];
    if (remaining.length) {
        const more = node("details");
        more.append(node("summary","sheet-row","更多語音（" + remaining.length + "）"));
        for (const voice of remaining) appendVoice(more,voice);
        body.append(more);
    }
}

function versionMenu(card,version,primary) {
    const body = sheet("句子操作");
    body.append(menuItem("編輯句子",() => edit(card,version)),
        menuItem("新增同語言的說法",() => edit(card,null,version.language)),
        menuItem("從這句產生說法",() => generateMenu(card,version)));
    if (version.language === "ja") body.append(menuItem("修正振假名",() => rubyEditor(version)));
    const other = card.versions.find(v => v.language !== version.language);
    if (other && primary) body.append(menuItem("重新產生這個主要說法",() => generateMenu(card,other,{preferred:version.language})));
    if (version.originalText && version.originalText !== version.text) {
        body.append(menuItem("還原審校前的句子",async () => {
            const text = version.originalText;
            const ruby = version.language === "ja" ? await collectRuby(text) : [];
            if (!overlay.contains(body)) return;
            version.originalText = version.text;
            version.text = text;
            version.ruby = ruby;
            save();
            closeSheet();
            redrawDetail();
        }));
    }
    if (!primary) body.append(menuItem("設為主要說法",() => {
        const index = card.versions.findIndex(v => v.language === version.language);
        card.versions = card.versions.filter(v => v.id !== version.id);
        card.versions.splice(index,0,version);
        save();
        closeSheet();
        redrawDetail();
    }));
    body.append(menuItem(card.versions.length === 1 ? "刪除這張句卡" : "刪除此說法",() => {
        removeVersion(card,version);
    },true));
}

function removeVersion(card,version) {
    const versionIndex = card.versions.indexOf(version);
    const cardIndex = state.cards.indexOf(card);
    card.versions.splice(versionIndex,1);
    const empty = card.versions.length === 0;
    const slot = empty ? layoutSlot(card.id) : null;
    if (empty) {
        state.cards.splice(cardIndex,1);
        if (slot) slot.items.splice(slot.index,1);
    }
    closeSheet();
    save();
    render();
    toast(empty ? "已刪除句卡。" : "已刪除說法。",() => {
        if (empty && !state.cards.includes(card)) {
            state.cards.splice(cardIndex,0,card);
            const items = (slot?.group && layoutGroup(slot.group.id)?.cards) || state.layout;
            items.splice(slot?.index ?? 0,0,card.id);
        }
        card.versions.splice(versionIndex,0,version);
        save();
        cardID = card.id;
        render();
    });
}

function editContext(card) {
    const body = sheet("編輯情境");
    const situation = situationForm({...card.situation,details:card.context},true);
    body.append(situation.form,put(node("div","form-actions"),button("儲存","primary",() => {
        card.situation = situation.read();
        card.context = card.situation.details;
        save();
        closeSheet();
        redrawDetail();
    })));
}

function selectLanguage(id) {
    const select = node("select");
    for (const item of allLanguages()) {
        const option = node("option","",resource(item).name);
        option.value = item;
        select.append(option);
    }
    select.value = id;
    return [put(node("label","field"),node("span","","語言"),select),select];
}

function accentsFor(id,selected) {
    const select = node("select");
    const fallback = node("option","","使用" + resource(id).name + "預設口音");
    fallback.value = "";
    select.append(fallback);
    const additional = {en:["en-GB"],es:["es-ES"],zh:["zh-CN"]}[id] || [];
    for (const code of new Set([resource(id).locale,...additional,...voices.filter(v => localeLanguage(v.code) === id).map(v => v.code),...(selected ? [selected] : [])])) {
        const option = node("option","",regionLabel(code));
        option.value = code;
        select.append(option);
    }
    select.value = selected || "";
    return [put(node("label","field"),node("span","","口音"),select),select];
}

async function collectRuby(text) {
    const exact = samples.find(item => item.text.ja === text);
    if (exact) return fixedJapaneseReadings(text,sampleReadings(exact),true);
    let result;
    try { result = await send("ruby",{text}); }
    catch (error) { toast(error.message); return fixedJapaneseReadings(text,[],true); }
    return fixedJapaneseReadings(text,(Array.isArray(result) ? result : []).filter(Boolean).map(mark => {
        const part = text.slice(mark.start,mark.end);
        const match = /^([^\p{Script=Han}々]*)([\p{Script=Han}々]+)([^\p{Script=Han}々]*)$/u.exec(part);
        if (!match) return mark;
        const [,prefix,,suffix] = match;
        if (!mark.reading.startsWith(prefix) || !mark.reading.endsWith(suffix) || mark.reading.length <= prefix.length + suffix.length) return mark;
        return {start:mark.start+prefix.length,end:mark.end-suffix.length,
            reading:mark.reading.slice(prefix.length,mark.reading.length-suffix.length)};
    }),true);
}

function edit(card,version,suggestedLanguage) {
    const body = sheet(version ? "編輯句子" : "新增句子");
    const [languageField,chosen] = selectLanguage(version?.language || suggestedLanguage || language);
    const [textField,value] = input("textarea","句子",version?.text,"輸入或貼上句子");
    const liveRuby = node("div","ruby-preview");
    let previewRequest = 0;
    let previewTimer;
    function updatePreview() {
        const request = ++previewRequest;
        clearTimeout(previewTimer);
        liveRuby.replaceChildren();
        const text = value.value.trim();
        if (!text || chosen.value !== "ja") return;
        previewTimer = setTimeout(async () => {
            if (!overlay.contains(body) || request !== previewRequest) return;
            const ruby = version?.language === "ja" && version.text === text ? fixedJapaneseReadings(text,version.ruby,true) :
            preserveManualRuby(version,text,await collectRuby(text));
            if (overlay.contains(body) && request === previewRequest && ruby.length) {
                liveRuby.append(sentence(node("p","sentence"),{language:"ja",text,ruby},true));
            }
        },350);
    }
    value.addEventListener("input",updatePreview);
    let [accentField,dialect] = accentsFor(chosen.value,version?.locale);
    chosen.addEventListener("change",() => {
        const [field,select] = accentsFor(chosen.value);
        accentField.replaceWith(field);
        accentField = field;
        dialect = select;
        updatePreview();
    });
    const [labelField,label] = input("input","說法名稱（選填）",version?.label,"例如口語、正式");
    const [noteField,note] = input("input","語感提醒（選填）",version?.note,"");
    const [contextField,context] = input("input","使用情境（選填）",card?.context,"例如給熟悉的同事");
    const situation = card ? situationForm(version?.situation || {...card.situation,details:card.context}) : null;
    const error = node("p","hint error");
    const storeVersion = async generate => {
        const text = value.value.trim();
        if (!text) { error.textContent = "請輸入一句話。"; value.focus(); return; }
        for (const control of body.querySelectorAll("button,input,textarea,select")) control.disabled = true;
        const id = chosen.value;
        const ruby = id === "ja" ? (version?.language === id && version.text === text ?
            fixedJapaneseReadings(text,version.ruby,true) : preserveManualRuby(version,text,await collectRuby(text))) : [];
        const localSituation = situation?.read();
        const item = makeVersion(id,text,{label:label.value.trim(),note:note.value.trim(),locale:dialect.value,ruby,
            situation:situationLabel(localSituation) ? localSituation : undefined});
        const target = card || {id:uniqueID(),context:context.value.trim(), favorite:false, versions:[]};
        if (!card) {
            state.cards.unshift(target);
            state.layout.unshift(target.id);
        }
        if (version) {
            item.id = version.id;
            if (version.originalText) item.originalText = version.originalText;
            target.versions[target.versions.indexOf(version)] = item;
        } else target.versions.push(item);
        if (!target.originId) target.originId = target.versions[0].id;
        cardID = target.id;
        if (!card) detailPath = [];
        if (state.order.includes(id) && !card) state.active = language = id;
        save();
        if (overlay.contains(body)) closeSheet();
        render();
        if (generate) generateMenu(target,item);
    };
    body.append(...[textField,liveRuby,languageField,accentField,card ? labelField : contextField,
        situation?.form,version ? noteField : null,error,
        put(node("div","form-actions"), !version ? button("儲存並產生","pill",() => storeVersion(true)) : null,
            button("儲存","primary",() => storeVersion(false)))].filter(Boolean));
    loadVoices().then(() => {
        if (!overlay.contains(body) || chosen.disabled || document.activeElement === dialect) return;
        const [field,select] = accentsFor(chosen.value,dialect.value);
        accentField.replaceWith(field);
        accentField = field;
        dialect = select;
    });
    updatePreview();
}

function rubyEditor(version) {
    const body = sheet("振假名");
    const list = node("div","annotation-well");
    const marks = fixedJapaneseReadings(version.text,version.ruby);
    const fill = () => {
        list.replaceChildren(sentence(node("p","sentence"),{...version,ruby:marks},true));
        for (const item of marks) {
            list.append(menuItem(version.text.slice(item.start,item.end),() => editMark(version,item),false,item.reading));
        }
        if (!marks.length) list.append(node("p","hint","可以選一個字詞，手動加上讀音。"));
    };
    body.append(list,put(node("div","form-actions"),button("新增讀音","pill",() => addMark(version)),
        button("自動產生","primary",async () => {
            const generated = await collectRuby(version.text);
            const fresh = generated.filter(mark => !marks.some(old => old.start < mark.end && mark.start < old.end));
            version.ruby = cleanRuby([...marks,...fresh],version.text);
            save(); redrawDetail(); rubyEditor(version);
            if (!fresh.length) toast("沒有新的讀音可加入。");
        })));
    fill();
}

function addMark(version) {
    const body = sheet("新增讀音");
    const [writtenField,written] = input("input","原句中的字詞","","例如 今日");
    const [readingField,reading] = input("input","讀音","","例如 きょう");
    const error = node("p","hint error");
    const matches = node("div");
    const find = () => {
        matches.replaceChildren();
        const text = written.value.trim();
        const kana = reading.value.trim();
        if (!text || !kana) { error.textContent = "請填寫字詞和讀音。"; return; }
        for (let start = version.text.indexOf(text); start !== -1; start = version.text.indexOf(text,start + text.length)) {
            const item = {start,end:start+text.length,reading:kana,manual:true};
            const label = version.text.slice(Math.max(0,start-8),Math.min(version.text.length,item.end+8));
            matches.append(menuItem("套用至「" + label + "」",() => {
                version.ruby = cleanRuby([...version.ruby.filter(m => m.end <= item.start || m.start >= item.end),item],version.text);
                save(); redrawDetail(); rubyEditor(version);
            },false,"字詞起點 " + (start+1)));
        }
        error.textContent = matches.children.length ? "" : "在原句中找不到這個字詞。";
    };
    body.append(writtenField,readingField,error,
        put(node("div","form-actions"),button("找出字詞","primary",find)),matches);
}

function editMark(version,mark) {
    const body = sheet("修正「" + version.text.slice(mark.start,mark.end) + "」");
    const [field,reading] = input("input","讀音",mark.reading,"");
    const update = value => {
        version.ruby = cleanRuby(fixedJapaneseReadings(version.text,version.ruby).map(item => item.start === mark.start && item.end === mark.end ?
            {...item,reading:value,manual:true} : item),version.text);
        save(); redrawDetail(); rubyEditor(version);
    };
    body.append(field,put(node("div","form-actions"),button("移除讀音","text-button danger",() => update("")),
        button("儲存","primary",() => update(reading.value.trim()))));
}

function syncSheetViewport() {
    const viewport = window.visualViewport;
    if (!viewport || !overlay.childElementCount) return;
    overlay.style.height = viewport.height + "px";
    overlay.style.top = viewport.offsetTop + "px";
}
window.visualViewport?.addEventListener("resize",syncSheetViewport);
window.visualViewport?.addEventListener("scroll",syncSheetViewport);

document.addEventListener("keydown",event => {
    if (event.key === "Escape" && overlay.children.length) closeSheet();
});

async function initializeGrowth() {
    app.setAttribute("aria-busy", "true");
    app.replaceChildren(node("div","loading","Sophia"));
    try {
        const boot = await send("ready");
        if (!boot || !Object.hasOwn(boot,"book")) throw new Error("讀取存檔失敗，請重試。");
        const old = boot.book;
        const backup = old == null ? rememberedUpgradeBackup() : null;
        if (backup) throw new Error("目前讀不到句庫。可以重試，或使用升級前備份。");
        if (old != null) {
            const updated = prepareGrowthBook(old);
            if (updated !== old) {
                rememberUpgradeBackup(old);
                await commitPhraseBook(updated);
            } else {
                state = old;
            }
        } else {
            state = sampleBook();
            state.layout = state.cards.map(card => card.id);
            state.growthBookVersion = growthBookVersion;
        }
        language = state.order.includes(state.active) ? state.active : state.order[0];
        showFavorites = state.favoritesOnly === true;
        scriptureReading = !(state.scriptureShelf?.entries.length);
        render();
    } catch (error) {
        app.setAttribute("aria-busy", "false");
        const recovery = put(node("section","gutter boot-error"), node("p","",error.message),
            button("重試","primary",initializeGrowth));
        const backup = rememberedUpgradeBackup();
        if (backup) recovery.append(button("查看升級前備份","pill",() => restoreUpgradeBackup(backup)));
        app.replaceChildren(recovery);
    }
}

initializeGrowth();


