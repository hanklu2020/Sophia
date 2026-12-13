"use strict";

const phraseBookFormat = "growth-phrases-v2";
const bookID = value => typeof value === "string" && /^[a-z0-9][a-z0-9:-]{0,127}$/i.test(value);
const bookText = value => typeof value === "string" ? value : "";

function bookSituation(value) {
    const fields = ["audience","closeness","details"];
    const entries = fields.map(key => [key,bookText(value?.[key])]).filter(([,text]) => text);
    return entries.length ? Object.fromEntries(entries) : null;
}

function cardContent(card) {
    return {context:bookText(card.context),situation:bookSituation(card.situation)};
}

function versionContent(version) {
    const text = bookText(version.text);
    return {text,label:bookText(version.label),note:bookText(version.note),locale:bookText(version.locale),
        situation:bookSituation(version.situation),
        ruby:version.language === "ja" ? fixedJapaneseReadings(text,version.ruby,true) : []};
}

function sameContent(a,b) { return JSON.stringify(a) === JSON.stringify(b); }

function exportedPhraseBook(cards) {
    return {format:phraseBookFormat,cards:cards.map(card => {
        const base = cardContent(card);
        return {id:card.id,...base,base,originId:card.originId,
            versions:card.versions.map(version => {
                const base = versionContent(version);
                return {id:version.id,language:version.language,...base,base};
            })};
    })};
}

function readPhraseBook(source) {
    const file = typeof source === "string" ? JSON.parse(source.replace(/^\uFEFF/,"")) : source;
    if (!Array.isArray(file?.cards) || !file.cards.length) throw new Error("找不到句卡。");
    const collection = file.collection;
    if (collection && (!bookID(collection.id) || !bookText(collection.name).trim())) throw new Error("群組格式不符。");
    let cards = file.cards;
    if (file.format === "growth-phrases-v1" && collection && Object.hasOwn(baseLanguages,file.language)) {
        cards = cards.map(card => {
            if (!bookID(card?.id)) throw new Error("句卡格式不符。");
            const id = "pack-" + collection.id + ":" + card.id;
            return {id,context:card.context,versions:[{...card,id:id + ":" + file.language,
                language:file.language,locale:file.language === "es" ? baseLanguages.es.locale : ""}]};
        });
    } else if (file.format !== phraseBookFormat) throw new Error("Growth 句庫格式不符。");
    const cardIDs = new Set();
    for (const card of cards) {
        if (!bookID(card?.id) || cardIDs.has(card.id) || !Array.isArray(card.versions) || !card.versions.length)
            throw new Error("句卡格式不符。");
        cardIDs.add(card.id);
        const versionIDs = new Set();
        for (const version of card.versions) {
            if (!bookID(version?.id) || versionIDs.has(version.id) ||
                !/^[a-z]{2,8}$/.test(bookText(version.language)) || !bookText(version.text).trim())
                throw new Error("說法格式不符。");
            versionIDs.add(version.id);
        }
    }
    return {collection,cards};
}

function combinePhraseBooks(files) {
    const records = new Map();
    for (const {collection,cards} of files) {
        for (const card of cards) {
            const first = records.get(card.id);
            if (!first) { records.set(card.id,{card:{...card,versions:[...card.versions]},collection}); continue; }
            for (const version of card.versions) {
                const existing = first.card.versions.find(v => v.id === version.id);
                if (!existing) first.card.versions.push(version);
                else if (!sameContent(versionContent(existing),versionContent(version)))
                    throw new Error("選取的檔案包含同一句的不同修訂，請分開匯入。");
            }
        }
    }
    return [...records.values()];
}

function phraseToken(version) {
    const text = comparedText(version.text);
    return text ? version.language + ":" + text : "";
}

function exchangeRows(records,book,targets) {
    const identified = new Map();
    const byText = new Map();
    for (const card of book.cards) {
        for (const id of [card.id,...(card.importIDs || [])]) identified.set(id,card);
        for (const version of card.versions) {
            const token = phraseToken(version);
            if (token) {
                if (!byText.has(token)) byText.set(token,new Set());
                byText.get(token).add(card);
            }
        }
    }
    return records.map(({card,collection}) => {
        const known = identified.get(card.id);
        const matches = new Map();
        if (!known) for (const token of new Set(card.versions.map(phraseToken))) {
            for (const match of byText.get(token) || []) matches.set(match,1 + (matches.get(match) || 0));
        }
        const candidates = [...matches.keys()].sort((a,b) => matches.get(b) - matches.get(a));
        const target = known || candidates.find(item => item.id === targets.get(card.id));
        const operations = target ? exchangeOperations(card,target,collection,!known) : [{kind:"card",id:"card"}];
        return {card,collection,target,candidates,operations};
    }).filter(row => row.operations.length);
}

function exchangeOperations(card,target,collection,linked) {
    const operations = [];
    if (!collection && !linked && (Object.hasOwn(card,"context") || Object.hasOwn(card,"situation"))) {
        const current = cardContent(target);
        const incoming = cardContent(card);
        const base = card.base && cardContent(card.base);
        if (!sameContent(incoming,current) && !sameContent(incoming,base))
            operations.push({id:"context",kind:"context",current,incoming,conflict:!!base && !sameContent(current,base)});
    }
    if (linked) operations.push({id:"link",kind:"link"});
    for (const version of card.versions) {
        const local = target.versions.find(item => item.id === version.id && item.language === version.language);
        const sameLanguage = target.versions.filter(item => item.language === version.language);
        const incoming = versionContent(version);
        const base = version.base && versionContent({...version.base,language:version.language});
        if (sameContent(incoming,base) && !linked && (local || !collection)) continue;
        if (local && sameContent(incoming,versionContent(local))) continue;
        const duplicate = sameLanguage.some(item => item !== local && (version.id === item.exchangeID &&
            item.text === incoming.text && item.note === incoming.note || (!local && (collection || linked) &&
            (linked ? phraseToken(item) === phraseToken(version) : sameContent(versionContent(item),incoming)))));
        if (duplicate) continue;
        const current = local && versionContent(local);
        const conflict = !!local && (base ? !sameContent(current,base) : !!collection);
        operations.push({id:"version:" + version.id,kind:local ? "revision" : "version",version,current,incoming,base,
            localID:local?.id,conflict});
    }
    return operations;
}

async function importedVersion(original,data,base) {
    let {ruby} = data;
    const staleRuby = base && base.text !== data.text &&
        (sameContent(base.ruby,ruby) || sameContent(original.base?.ruby,original.ruby));
    if (original.language === "ja" && /\p{Script=Han}/u.test(data.text.replaceAll("〇","")) && (!ruby.length || staleRuby)) {
        ruby = preserveManualRuby(base ? {...base, language: "ja"} : null, data.text, await collectRuby(data.text));
    }
    if (original.language === "ja") ruby = fixedJapaneseReadings(data.text,ruby,true);
    return {...data,id:original.id,language:original.language,ruby};
}

async function applyExchange(book,rows,chosen) {
    const cards = new Map(book.cards.map(card => [card.id,card]));
    const layout = [...book.layout];
    const standalone = [];
    for (const row of rows) {
        const {card,collection,target} = row;
        const selected = row.operations.filter(operation => chosen(row,operation) !== "skip");
        if (!selected.length) continue;
        if (!target) {
            const versions = await Promise.all(card.versions.map(v => importedVersion(v,versionContent(v))));
            cards.set(card.id,{id:card.id,...cardContent(card),favorite:false,
                originId:versions.some(v => v.id === card.originId) ? card.originId : versions[0].id,versions});
            if (!collection) { standalone.push(card.id); continue; }
            const id = "pack-" + collection.id;
            const index = layout.findIndex(group => group.id === id);
            if (index < 0) layout.unshift({id,name:collection.name,cards:[card.id],collapsed:false});
            else layout[index] = {...layout[index],cards:[...layout[index].cards,card.id]};
            continue;
        }
        const live = cards.get(target.id);
        const updated = {...live,versions:[...live.versions]};
        for (const operation of selected) {
            if (operation.kind === "context") { Object.assign(updated,operation.incoming); continue; }
            if (operation.kind === "link") {
                updated.importIDs = [...new Set([...(updated.importIDs || []),card.id])];
                continue;
            }
            const {version,incoming,base,localID} = operation;
            const item = await importedVersion(version,incoming,base);
            const index = updated.versions.findIndex(v => v.id === localID);
            if (index >= 0 && chosen(row,operation) === "apply") {
                const previous = updated.versions[index];
                updated.versions[index] = {...previous,...item,id:previous.id,
                    originalText:previous.originalText || (previous.text !== item.text ? previous.text : "")};
            } else if (!updated.versions.some(v => v.language === item.language && sameContent(versionContent(v),versionContent(item)))) {
                if (updated.versions.some(v => v.id === item.id)) Object.assign(item,{id:uniqueID(),exchangeID:version.id});
                updated.versions.push(item);
            }
        }
        cards.set(updated.id,updated);
    }
    return {...book,cards:[...cards.values()],layout:[...standalone,...layout]};
}

async function commitPhraseBook(book) {
    const snapshot = JSON.parse(JSON.stringify(book));
    saveQueue = saveQueue.catch(() => {}).then(() => send("save",snapshot));
    const didSave = await saveQueue;
    if (didSave === false) throw new Error("儲存失敗，目前資料仍保留。");
    state = book;
}

function phraseImport() {
    const body = sheet("匯入與還原");
    const file = node("input","phrase-files");
    file.type = "file";
    file.accept = ".json,.txt,application/json,text/plain";
    file.multiple = true;
    file.setAttribute("aria-label","選擇 Growth 備份或句庫檔案");
    const status = node("p","hint");
    status.setAttribute("role","status");
    const [field,text] = input("textarea","JSON 內容","","貼上 Growth 匯出的 JSON");
    const open = async read => {
        if (body.dataset.committing) return;
        body.dataset.committing = "true";
        status.textContent = "正在讀取…";
        try {
            const files = (await read()).map(source => JSON.parse(source.replace(/^\uFEFF/, "")));
            if (files.some(item => item?.format === fullBackupFormat)) {
                if (files.length !== 1) throw new Error("請一次選擇一份完整備份。");
                previewFullRestore(files[0]);
            } else {
                reviewExchange(combinePhraseBooks(files.map(readPhraseBook)));
            }
        } catch (error) { status.textContent = error.message; }
        finally { delete body.dataset.committing; file.value = ""; }
    };
    file.addEventListener("change",() => {
        if (!file.files.length) return;
        const files = [...file.files];
        open(() => Promise.all(files.map(async item => {
            try { return await item.text(); }
            catch { throw new Error("無法讀取「" + item.name + "」。"); }
        })));
    });
    body.append(node("p","hint","選取 Growth 完整備份或句庫 JSON。"),file,status,
        put(node("details","exchange-paste"),node("summary","","貼上 JSON"),field,
            button("讀取","pill",() => open(() => [text.value]))));
}

function cardCaption(card) { return (preferredSource(card) || card.versions[0]).text; }

function exchangeChoice(value,label) {
    const option = node("option","",label);
    option.value = value;
    return option;
}

function reviewExchange(records) {
    const targets = new Map();
    const actions = new Map();
    const body = sheet("確認匯入");
    const list = node("div","exchange-list");
    const status = node("p","hint");
    status.setAttribute("role","status");
    const error = node("p","hint error");
    let rows = [];
    const actionKey = (row,operation) => [row.card.id,row.target?.id,operation.id].join("/");
    const chosen = (row,operation) => actions.get(actionKey(row,operation)) || (operation.conflict ? "skip" : "apply");
    const apply = button("匯入","primary",async () => {
        if (body.dataset.committing) return;
        body.dataset.committing = "true";
        apply.disabled = true;
        list.inert = true;
        error.textContent = "";
        try {
            const book = await applyExchange(state,rows,chosen);
            const affected = new Set(rows.flatMap(row => row.operations
                .filter(op => chosen(row,op) !== "skip")
                .flatMap(op => op.kind === "card" ? row.card.versions.map(v => v.language) :
                    op.version ? [op.version.language] : [])));
            const active = affected.has(language) ? language : book.order.find(id => affected.has(id)) || language;
            await commitPhraseBook({...book,active,favoritesOnly:false});
            language = active;
            showFavorites = false;
            filter = "";
            positions.set(positionKey(),0);
            delete body.dataset.committing;
            closeSheet();
            render();
            toast("已更新句庫。");
        } catch (failure) { error.textContent = failure.message; }
        finally {
            delete body.dataset.committing;
            list.inert = false;
            update();
        }
    });
    function update() {
        const kinds = rows.flatMap(row => row.operations.filter(op => chosen(row,op) !== "skip")
            .map(op => op.kind));
        const counts = [["card","張新卡"],["version","個說法"],["revision","句修訂"],
            ["context","個情境"],["link","張合併"]].flatMap(([kind,label]) => {
            const count = kinds.filter(value => value === kind).length;
            return count ? [count + " " + label] : [];
        });
        status.textContent = counts.join(" · ") || (rows.length ? "請選取要匯入的內容。" : "句庫已是最新。");
        apply.disabled = !kinds.length;
    }
    function showOperation(row,op) {
        const select = node("select","exchange-choice");
        const title = {card:"新增句卡",context:"更新情境",link:"合併到現有句卡",
            revision:"修訂" + (op.version ? resource(op.version.language).name : ""),
            version:"新增" + (op.version ? resource(op.version.language).name : "") + "說法"}[op.kind];
        select.setAttribute("aria-label",title);
        select.append(exchangeChoice("apply",op.kind === "revision" ? "採用新版" : title));
        if (op.kind === "revision" && op.current.text !== op.incoming.text)
            select.append(exchangeChoice("alternative","保留成另一種說法"));
        select.append(exchangeChoice("skip","略過"));
        select.value = chosen(row,op);
        select.addEventListener("change",() => { actions.set(actionKey(row,op),select.value); update(); });
        const context = value => [value.context,situationLabel(value.situation,false)].filter(Boolean).join(" · ") ||
            value.situation?.details || "";
        const oldText = op.kind === "context" ? context(op.current) : op.current?.text;
        const newText = op.kind === "context" ? context(op.incoming) : op.incoming?.text;
        const detail = node("div","exchange-diff");
        if (newText != null && oldText != null && (oldText !== newText || op.conflict)) {
            detail.append(put(node("div"),node("p","meta","手機目前"),node("p","",oldText)),
                put(node("div"),node("p","meta","匯入版本"),node("p","",newText)));
        } else if (newText != null) detail.append(node("p","",newText));
        for (const [key,label] of [["note","備註"],["label","說法名稱"],["locale","口音"]]) {
            const previous = op.current?.[key] || "";
            const next = op.incoming?.[key] || "";
            if (previous !== next) {
                detail.append(node("p","hint",label + " · " + (previous || "（空白）") + " → " + (next || "（空白）")));
            }
        }
        if (op.kind === "card") detail.append(node("p","hint",
            [...new Set(row.card.versions.map(v => resource(v.language).name))].join("、")));
        return put(node("div","exchange-operation"),put(node("div","exchange-heading"),
            node("strong","",title),select),op.conflict ? node("p","hint","手機目前的內容與匯出時不同。") : null,detail);
    }
    function paint() {
        rows = exchangeRows(records,state,targets);
        list.replaceChildren();
        for (const row of rows) {
            let match;
            if (row.candidates.length) {
                const select = node("select");
                select.append(exchangeChoice("","各自保留"));
                for (const card of row.candidates) {
                    const detail = card.context ? "（" + card.context + "）" : "";
                    select.append(exchangeChoice(card.id,"合併到「" + cardCaption(card) + "」" + detail));
                }
                select.value = targets.get(row.card.id) || "";
                select.addEventListener("change",() => { targets.set(row.card.id,select.value); paint(); });
                match = put(node("label","field"),node("span","","可能是同一張句卡"),select);
            }
            list.append(put(node("article","exchange-card"),node("h3","",cardCaption(row.card)),match,
                ...row.operations.map(op => showOperation(row,op))));
        }
        update();
    }
    body.append(status,list,error,put(node("div","form-actions exchange-footer"),apply));
    paint();
}

function cardPicker(cards,changed) {
    const list = node("div","card-picker");
    const selected = new Set();
    const all = checkRow("全選",value => {
        for (const {card,check} of entries) {
            check.checked = value;
            if (value) selected.add(card);
            else selected.delete(card);
        }
        update();
    });
    function update() {
        all.check.checked = Boolean(cards.length) && selected.size === cards.length;
        all.check.indeterminate = selected.size > 0 && selected.size < cards.length;
        changed([...selected]);
    }
    const entries = cards.map(card => {
        const row = checkRow(cardCaption(card),value => {
            if (value) selected.add(card);
            else selected.delete(card);
            update();
        });
        return {...row,card};
    });
    if (cards.length) list.append(all.label,...entries.map(row => row.label));
    return list;
}

function checkRow(text,change) {
    const check = node("input");
    check.type = "checkbox";
    check.addEventListener("change",() => change(check.checked));
    return {check,label:put(node("label","check"),check,node("span","",text))};
}

function exportPhraseSelection() {
    const body = sheet("匯出句庫");
    const ordered = state.layout.flatMap(item => typeof item === "string" ? [item] : item.cards);
    const byID = new Map(state.cards.map(card => [card.id,card]));
    const cards = ordered.map(id => byID.get(id)).filter(Boolean);
    let selected = [];
    const detail = button("下一步","primary",() => exportPhrases(selected));
    detail.disabled = true;
    body.append(cardPicker(cards,items => {
        const included = new Set(items);
        selected = cards.filter(card => included.has(card));
        detail.disabled = !selected.length;
        detail.textContent = selected.length ? "匯出 " + selected.length + " 張" : "下一步";
    }),put(node("div","form-actions exchange-footer"),detail));
}

function exportPhrases(cards) {
    const name = "Growth-Sentences-" + new Intl.DateTimeFormat("sv-SE").format(new Date());
    showGrowthJSON("匯出句庫", name, exportedPhraseBook(cards), "共 " + cards.length + " 張句卡。");
}

function showGrowthJSON(title, name, json, summary, compact = false) {
    const body = sheet(title);
    const content = JSON.stringify(json, null, compact ? undefined : 2) + "\n";
    const status = node("p","hint");
    const [field,text] = input("textarea","JSON 內容",content,"");
    text.readOnly = true;
    const copy = button("複製 JSON","text-button",async () => {
        try { await navigator.clipboard.writeText(content); }
        catch {
            fallback.open = true;
            text.focus();
            text.select();
            if (!document.execCommand?.("copy")) { status.textContent = "請用選取文字的選單複製。"; return; }
        }
        status.textContent = "已複製，可貼到 ChatGPT。";
    });
    const fallback = put(node("details","exchange-paste"),node("summary","","查看 JSON"),field);
    const shareFile = async (mime,filename) => {
        const file = new File([content],filename,{type:mime});
        const data = {files:[file]};
        try {
            if (navigator.share && (!navigator.canShare || navigator.canShare(data))) await navigator.share(data);
            else if (!native) {
                const link = node("a");
                link.href = URL.createObjectURL(file);
                link.download = filename;
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href),1000);
            } else throw new Error();
        } catch (error) {
            if (error.name === "AbortError") return;
            shareText.hidden = mime === "text/plain" || !navigator.share;
            status.textContent = shareText.hidden ? "可複製 JSON 並貼到 ChatGPT。" : "可改用分享文字檔，或複製 JSON。";
        }
    };
    const shareText = button("分享文字檔","pill",() => shareFile("text/plain",name + ".txt"));
    shareText.hidden = true;
    body.append(node("p","hint",summary),status,
        put(node("div","form-actions"),copy,shareText,
            button("分享 JSON 檔","primary",() => shareFile("application/json",name + ".json"))),fallback);
}
