"use strict";

const audienceOptions = ["伴侶","朋友","同事","資深同事","主管","長輩","客戶","店員","陌生人"];
const closenessOptions = ["很熟","普通熟悉","剛認識","平常互用敬語","平常說話很隨意"];
const batchTargetLimit = 5;
let requestingGeneration = false;

function situationLabel(situation,withDetails = true) {
    return [situation?.audience,situation?.closeness,withDetails ? situation?.details : ""].filter(Boolean).join(" · ");
}

function situationForm(initial = {}, open = false) {
    const form = node("details","situation-form");
    const heading = node("summary","","對象與情境");
    form.open = open;
    function choice(title,items,value) {
        const select = node("select");
        select.setAttribute("aria-label",title);
        for (const name of new Set(["",...items,...(value ? [value] : [])])) {
            const option = node("option","",name || "未指定");
            option.value = name;
            select.append(option);
        }
        select.value = value || "";
        return [put(node("label","field"),node("span","",title),select),select];
    }
    const [audienceField,audience] = choice("對象",audienceOptions,initial.audience);
    const [closenessField,closeness] = choice("熟悉程度",closenessOptions,initial.closeness);
    const [detailsField,details] = input("textarea","情境（選填）",initial.details,"例如今天下班前需要回覆");
    details.rows = 2;
    details.maxLength = 400;
    const read = () => ({audience:audience.value,closeness:closeness.value,details:details.value.trim()});
    function caption() {
        const label = situationLabel(read(),false) || read().details;
        heading.textContent = label ? "對象與情境 · " + label : "對象與情境";
    }
    form.addEventListener("input",caption);
    caption();
    form.append(heading,put(node("div","situation-fields"),audienceField,closenessField,detailsField));
    return {form,read};
}

async function usageSettings() {
    const body = sheet("每日生成上限");
    const status = node("p","meta","讀取中");
    body.append(status);
    try {
        const usage = await send("usage");
        if (!overlay.contains(body)) return;
        status.textContent = "今天已送出 " + usage.used + "／" + usage.limit + " 次。";
        const [field,count] = input("input","每天最多生成次數",String(usage.limit),"10");
        count.type = "number";
        count.min = "1"; count.max = "100"; count.step = "1";
        const saveLimit = button("儲存","primary",async () => {
            if (!count.value || !count.checkValidity()) { count.reportValidity(); return; }
            saveLimit.disabled = true;
            try {
                await send("generationLimit",{limit:Number(count.value)});
                closeSheet();
            } catch (error) {
                toast(error.message);
                saveLimit.disabled = false;
            }
        });
        body.append(field,put(node("div","form-actions"),saveLimit));
    } catch (error) {
        status.textContent = error.message;
    }
}

function comparedText(value) {
    return value.normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu,"");
}

function usefulNote(value) {
    if (typeof value !== "string") return "";
    const note = value.trim().replace(/\s+/g," ");
    const sentences = note.split(/[。！？]+/u).filter(Boolean);
    if (note.length < 5 || note.length > 96 || sentences.length > 1 ||
        /^(?:這(?:是|句|個說法)|此句|這樣說).{0,20}(?:自然|通用|標準|禮貌)[。！]?$/u.test(note) && !/適合|如果|場合|對.+說|可改|避免|容易|聽起來/u.test(note)) return "";
    return note;
}

function generationPayload(draft,missing) {
    const {source,card,mode,situation,choice,locales} = draft;
    const ids = missing ? [...new Set(missing.flatMap(pair => pair.languages))] : draft.ids;
    return {
        mode,source:source.text,sourceLanguage:source.language,sourceLocale:source.locale || accent(source.language),
        sourceNote:source.note || "",context:situation,clarification:choice || "",
        allowQuestion:!missing && !choice,
        targets:ids.map(id => ({id,language:resource(id).name,locale:locales[id]})),
        ...(missing ? {missing} : {}),
        ...(mode === "review" ? {existing:card.versions.filter((version,index,all) =>
            ids.includes(version.language) && all.findIndex(item => item.language === version.language) === index)
            .map(version => ({language:version.language,text:version.text,locale:version.locale || locales[version.language],
                note:version.note,situation:version.situation || situation}))} : {})
    };
}

function offlineAnswer(sample,draft) {
    return {groups:[{id:"original",versions:draft.ids.filter(id => sample.text[id]).map(language =>
        ({language,text:sample.text[language],note:sample.notes?.[language] || ""}))}]};
}

async function generateMenu(card,source,options = {}) {
    await checkKey();
    const mode = options.mode || "variants";
    const initial = options.situation || (mode !== "review" ? source.situation : null) ||
        (card.context || card.situation ? {...card.situation,details:card.context || card.situation?.details} : state.lastSituation) || {};
    const targets = new Set(options.ids || (options.preferred ? [options.preferred] :
        mode === "review" ? [...new Set(card.versions.map(v => v.language).filter(id => id !== source.language))].slice(0,batchTargetLimit) : []));
    const sample = samples.find(item => item.text[source.language] === source.text && item.context === card.context);
    const body = sheet(mode === "review" ? "重新審校這張卡" : "產生說法");
    const situation = situationForm(initial);
    const chips = node("div","chips");
    const mentions = node("p","hint");
    const status = node("p","hint generation-status");
    const error = node("p","hint error");
    const [queryField,query] = input("input","搜尋語言","","例如 日文");
    let activeMode = mode;
    let usage;
    let running = false;
    const run = button("產生","primary",async () => {
        if (running) return;
        if (requestingGeneration) { error.textContent = "正在生成，請等這次完成。"; return; }
        error.textContent = "";
        running = true;
        const metadata = situation.read();
        const ids = [...targets];
        if (hasKey) { state.lastSituation = metadata; save(); }
        const draft = {card,source,mode:activeMode,situation:metadata,choice:options.choice,ids,
            locales:Object.fromEntries(ids.map(id => [id,activeMode === "review" ?
                (card.versions.find(v => v.language === id)?.locale || accent(id)) : accent(id)])),
            groups:[],review:null,preferred:options.preferred};
        update();
        try {
            const result = hasKey ? await requestGeneration(draft) : offlineAnswer(sample,draft);
            if (!overlay.contains(body)) return;
            if (!draft.choice && typeof result.question === "string" && result.question.trim() &&
                Array.isArray(result.choices) && result.choices.some(value => typeof value === "string")) {
                const answer = sheet("確認你想表達的意思");
                answer.append(node("p","hint",result.question.slice(0,140)));
                for (const choice of result.choices.filter(value => typeof value === "string").slice(0,2)) {
                    answer.append(menuItem(choice.slice(0,100),() => generateMenu(card,source,
                        {...options,mode:activeMode,ids,situation:metadata,choice:choice.slice(0,100)})));
                }
                answer.append(menuItem("採用日常中性說法",() => generateMenu(card,source,
                    {...options,mode:activeMode,ids,situation:metadata,choice:"在意思不變的情況下採用日常中性說法"})));
                return;
            }
            mergeGeneration(draft,result);
            generationReview(draft);
        } catch (failure) {
            error.textContent = failure.message;
        } finally {
            running = false;
            refreshUsage();
        }
    });
    function update() {
        const stopped = usage && usage.used >= usage.limit;
        run.disabled = running || stopped || (!hasKey && (!sample || activeMode !== "variants" || !targets.size))
            || (activeMode === "extend" && !targets.size);
        run.textContent = running ? "產生中" : activeMode !== "extend" && !targets.size ? "只審校原句" : "產生";
        status.textContent = usage ? "今天已送出 " + usage.used + "／" + usage.limit + " 次" : "";
    }
    async function refreshUsage() {
        if (hasKey) {
            try { usage = await send("usage"); }
            catch (failure) { if (overlay.contains(body)) error.textContent = failure.message; }
        }
        update();
    }
    function fill() {
        chips.replaceChildren();
        const term = query.value.trim().toLowerCase();
        for (const id of allLanguages()) {
            if (activeMode === "review" && (id === source.language || !card.versions.some(v => v.language === id))) continue;
            if (activeMode === "variants" && !hasKey && sample && (!sample.text[id] || id === source.language)) continue;
            if (![resource(id).name,resource(id).native].some(v => v.toLowerCase().includes(term))) continue;
            const label = resource(id).name + (id === source.language ? "（原語言）" : "");
            const chip = button(label,"chip",() => {
                if (running) return;
                if (targets.has(id)) targets.delete(id);
                else if (targets.size >= batchTargetLimit) { error.textContent = "每次最多選五個語言。"; return; }
                else targets.add(id);
                error.textContent = "";
                chip.setAttribute("aria-pressed",String(targets.has(id)));
                update();
            },label);
            chip.setAttribute("aria-pressed",String(targets.has(id)));
            chips.append(chip);
        }
    }
    let modes;
    if (mode !== "review") {
        modes = node("div","chips generation-modes");
        for (const [value,label] of [["variants","同一句多種說法"],["extend","延伸這個情境"]]) {
            const control = button(label,"chip",() => {
                if (running) return;
                activeMode = value;
                for (const child of modes.children) child.setAttribute("aria-pressed",String(child === control));
                fill();
                update();
            });
            control.setAttribute("aria-pressed",String(activeMode === value));
            modes.append(control);
        }
    }
    mentions.textContent = hasKey ? "按下產生後，原句與情境會送給 Gemini。" :
        sample ? "這張卡可離線試用同一句的生成流程。" : "新句生成需要在設定加入 Gemini 金鑰。";
    body.append(...[sentence(node("p","sentence"),source,state.rubies),modes,situation.form,
        options.choice ? node("p","hint",options.choice) : null,queryField,chips,mentions,status,error,
        put(node("div","form-actions"),!hasKey ? button("設定金鑰","text-button",async () => {
            try { hasKey = await send("key"); generateMenu(card,source,{...options,mode:activeMode,ids:[...targets],situation:situation.read()}); }
            catch (failure) { toast(failure.message); }
        }) : null,button("手動新增","pill",() => edit(card,null,[...targets][0] || source.language)),run)].filter(Boolean));
    query.addEventListener("input",fill);
    fill(); update(); refreshUsage();
    if (hasKey) loadVoices().then(() => { if (overlay.contains(body)) fill(); });
}

async function requestGeneration(draft,missing) {
    if (requestingGeneration) throw new Error("正在生成，請等這次完成。");
    requestingGeneration = true;
    try { return await send("generate",generationPayload(draft,missing)); }
    finally { requestingGeneration = false; }
}

function mergeGeneration(draft,result,missing) {
    const originals = draft.mode !== "extend";
    const initial = !missing;
    const groups = Array.isArray(result.groups) ? result.groups : [];
    if (originals && !draft.groups.length) draft.groups.push({id:"original",idea:"",items:[]});
    const sourceNote = usefulNote(result.sourceReview?.note);
    const sourceText = typeof result.sourceReview?.text === "string" ? result.sourceReview.text.trim().slice(0,800) : "";
    if (initial && ((sourceText && comparedText(sourceText) !== comparedText(draft.source.text)) ||
        (draft.mode === "review" && sourceNote !== (draft.source.note || "")) || sourceNote)) {
        draft.review = {
            id:uniqueID(),language:draft.source.language,text:sourceText || draft.source.text,note:sourceNote,
            locale:draft.source.locale || accent(draft.source.language),label:"審校原句",selected:false,
            replaces:draft.source.id,previous:draft.source.text,recommended:true
        };
    }
    const newIDs = new Set(draft.groups.map(entry => entry.id));
    for (const row of groups.slice(0,5)) {
        if (!row || typeof row.id !== "string") continue;
        if (originals && row.id !== "original" || missing && !missing.some(pair => pair.id === row.id)) continue;
        let group = draft.groups.find(entry => entry.id === row.id);
        const idea = typeof row.idea === "string" ? row.idea.trim().slice(0,80) : "";
        if (!group) {
            if (!idea || newIDs.has(row.id) || draft.groups.some(entry => comparedText(entry.idea) === comparedText(idea))) continue;
            group = {id:row.id.slice(0,70),idea,items:[]};
            newIDs.add(row.id);
            draft.groups.push(group);
        }
        const allowed = missing ? missing.find(pair => pair.id === row.id).languages : draft.ids;
        const countLimit = draft.mode === "variants" ? 3 : 1;
        for (const item of Array.isArray(row.versions) ? row.versions : []) {
            if (!item || !allowed.includes(item.language) || typeof item.text !== "string") continue;
            const text = item.text.trim().slice(0,800);
            const same = group.items.filter(v => v.language === item.language);
            const normalized = comparedText(text);
            if (!normalized || same.length >= countLimit || same.some(v => comparedText(v.text) === normalized)) continue;
            if (draft.mode === "extend" &&
                ((item.language === draft.source.language && comparedText(draft.source.text) === normalized) ||
                draft.groups.some(other => other !== group &&
                    other.items.some(v => v.language === item.language && comparedText(v.text) === normalized)))) continue;
            const existing = draft.card.versions.find(v => v.language === item.language);
            const first = !same.length;
            const replaces = draft.mode === "review" || (item.language === draft.preferred && first) ? existing?.id : null;
            let note = usefulNote(item.note);
            if (originals && same.some(v => v.note === note)) note = "";
            group.items.push({id:uniqueID(),language:item.language,text,note,
                label:typeof item.label === "string" ? item.label.trim().slice(0,36) : "",
                locale:draft.locales[item.language],previous:replaces ? existing.text : "",
                replaces,recommended:first,selected:false,
                saved:draft.mode === "review" && replaces && existing.text === text && (existing.note || "") === note});
        }
    }
    draft.groups = draft.groups.filter(group => originals || group.items.length);
}

function missingLanguages(draft) {
    return draft.groups.map(group => ({id:group.id,idea:group.idea,
        languages:draft.ids.filter(id => !group.items.some(item => item.language === id))}))
        .filter(group => group.languages.length > 0);
}

function reviewCandidate(item,change) {
    const check = node("input");
    check.type = "checkbox";
    check.checked = item.selected;
    check.addEventListener("change",() => { item.selected = check.checked; change(); });
    const phrase = node("p","candidate-text",item.text);
    const noteText = item.note ? node("p","usage-inline",item.note) : node("p","usage-inline");
    const heading = [resource(item.language).name,item.label].filter(Boolean).join(" · ");
    const preview = {...item};
    const [textField,text] = input("textarea","句子",item.text,"");
    const [noteField,note] = input("input","使用提醒",item.note,"");
    text.maxLength = 800;
    note.maxLength = 180;
    function editText() {
        item.text = preview.text = text.value;
        item.note = note.value;
        phrase.textContent = item.text;
        noteText.textContent = item.note;
        change();
    }
    text.addEventListener("input",editText);
    note.addEventListener("input",editText);
    const details = put(node("details","candidate-edit"),node("summary","","編輯"),textField,noteField);
    return put(node("article","candidate"),put(node("div","candidate-top"),
        put(node("label","check"),check,node("span","",heading)),playButton(preview)),
        item.previous && item.previous !== item.text ? node("p","hint","原句 " + item.previous) : null,
        phrase,noteText,details);
}

async function saveGeneration(draft,selected,body) {
    const translated = await Promise.all(selected.map(async ({group,item}) => {
        const text = item.text.trim();
        const ruby = item.language === "ja" ? await collectRuby(text) : [];
        return {group,item,version:makeVersion(item.language,text,{
            note:item.note.trim(),locale:item.locale,ruby,label:item.label === "審校原句" ? "" : item.label,situation:draft.situation
        })};
    }));
    if (!overlay.contains(body) || !state.cards.includes(draft.card)) return 0;
    const originalCards = state.cards.slice();
    const originalLayout = state.layout.slice();
    const touchedCards = new Map();
    const completed = [];
    const newCards = [];
    let saved = 0;
    for (const {group,item,version} of translated) {
        let card = draft.card;
        if (draft.mode === "extend" && group) {
            card = state.cards.find(c => c.id === group.savedCardId) || newCards.find(c => c.id === group.savedCardId);
            if (!card) {
                card = {id:uniqueID(),context:situationLabel(draft.situation),situation:draft.situation,favorite:false,versions:[]};
                group.savedCardId = card.id;
                newCards.push(card);
            }
        }
        if (!touchedCards.has(card)) touchedCards.set(card,{versions:card.versions.slice(),originId:card.originId});
        const index = item.replaces ? card.versions.findIndex(v => v.id === item.replaces) : -1;
        if (index >= 0) {
            const existing = card.versions[index];
            const unchanged = existing.text === version.text;
            card.versions[index] = {...existing,...version,id:existing.id,label:existing.label,
                originalText:existing.originalText || (unchanged ? "" : existing.text),
                ruby:unchanged ? existing.ruby : version.ruby};
        } else if (!card.versions.some(v => v.language === version.language &&
            comparedText(v.text) === comparedText(version.text) &&
            situationLabel(v.situation || {...card.situation,details:card.context}) === situationLabel(version.situation))) {
            card.versions.push(version);
        } else {
            completed.push(item);
            continue;
        }
        if (!card.originId) card.originId = card.versions[0].id;
        completed.push(item);
        saved++;
    }
    state.cards.unshift(...newCards);
    state.layout.unshift(...newCards.map(card => card.id));
    try { await save(); }
    catch (error) {
        state.cards = originalCards;
        state.layout = originalLayout;
        for (const [card,previous] of touchedCards) Object.assign(card,previous);
        throw error;
    }
    for (const item of completed) item.saved = true;
    return saved;
}

function generationReview(draft) {
    const body = sheet("挑選要保留的說法");
    const main = node("div","generation-results");
    const status = node("p","hint error");
    const missing = missingLanguages(draft);
    const every = [...(draft.review?.saved || !draft.review ? [] : [{group:null,item:draft.review}]),
        ...draft.groups.flatMap(group => group.items.filter(item => !item.saved).map(item => ({group,item})))];
    let busy = false;
    const store = button("儲存","primary",async () => {
        const selected = every.filter(({item}) => item.selected && item.text.trim());
        if (busy || !selected.length) return;
        busy = true;
        body.dataset.committing = "true";
        for (const control of body.querySelectorAll("button,input,textarea")) control.disabled = true;
        try {
            const saved = await saveGeneration(draft,selected,body);
            if (!overlay.contains(body)) return;
            delete body.dataset.committing;
            redrawDetail();
            if (missing.length) generationReview(draft);
            else closeSheet();
            toast(saved ? "已儲存 " + saved + " 句。" : "已在句庫裡。");
        } catch (failure) {
            if (!overlay.contains(body)) return;
            delete body.dataset.committing;
            generationReview(draft);
            toast(failure.message);
        }
    });
    function update() {
        const selected = every.filter(({item}) => item.selected && item.text.trim());
        store.disabled = busy || !selected.length;
        store.textContent = selected.length ? "儲存選取的 " + selected.length + " 句" : "儲存";
    }
    function paint() {
        main.replaceChildren();
        if (draft.review && !draft.review.saved) main.append(reviewCandidate(draft.review,update));
        for (const group of draft.groups) {
            const items = group.items.filter(item => !item.saved);
            if (!items.length) continue;
            if (group.idea) main.append(put(node("div","idea-heading"),node("h3","",group.idea),
                button("選這組","text-button",() => { for (const item of items) item.selected = true; paint(); })));
            for (const item of items.filter(item => item.recommended)) main.append(reviewCandidate(item,update));
            const alternatives = items.filter(item => !item.recommended);
            if (alternatives.length) main.append(put(node("details","alternates review-alternates"),
                node("summary","","其他說法（" + alternatives.length + "）"),
                ...alternatives.map(item => reviewCandidate(item,update))));
        }
        update();
    }
    const retry = missing.length && hasKey ? button("只重試缺少的語言","pill",async () => {
        if (busy || requestingGeneration) return;
        busy = true;
        retry.disabled = true;
        status.textContent = "正在補齊說法…";
        update();
        try {
            const result = await requestGeneration(draft,missing);
            if (!overlay.contains(body)) return;
            mergeGeneration(draft,result,missing);
            generationReview(draft);
        } catch (failure) { if (overlay.contains(body)) status.textContent = failure.message; }
        finally { busy = false; retry.disabled = false; update(); }
    }) : null;
    if (missing.length) status.textContent = "待補 " + [...new Set(missing.flatMap(pair => pair.languages))].map(id => resource(id).name).join("、") + "。";
    else if (!every.length) status.textContent = draft.mode === "extend" ? "暫時沒有可保留的延伸句。" : "原句可保留，沒有需要採用的改寫。";
    body.classList.add("generation-review");
    body.append(main,status,put(node("div","form-actions review-footer"),
        every.length > 1 ? button("全選推薦","text-button",() => {
            for (const {item} of every) if (item.recommended) item.selected = true;
            paint();
        }) : null,retry,store));
    paint();
}
