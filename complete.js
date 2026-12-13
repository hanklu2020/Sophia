"use strict";

function cardMissingLanguages(card) {
    const present = new Set(card.versions.map(version => version.language));
    return state.order.filter(id => !present.has(id));
}

function cardSituation(card,source) {
    return {...card.situation,...source.situation,
        details:source.situation?.details || card.context || card.situation?.details || ""};
}

function completeCard(card) {
    const ids = cardMissingLanguages(card);
    const body = sheet("補齊語言");
    const source = preferredSource(card);
    const targets = new Set(ids);
    const control = completionControl(body,() => [{card,ids:[...targets]}]);
    const chips = node("div","chips");
    for (const id of ids) {
        const item = button(resource(id).name,"chip",() => {
            if (targets.has(id)) targets.delete(id);
            else targets.add(id);
            item.setAttribute("aria-pressed",String(targets.has(id)));
            control.update();
        });
        item.setAttribute("aria-pressed","true");
        chips.append(item);
    }
    body.append(sentence(node("p","sentence"),source,state.rubies),chips,control.footer);
    control.update();
}

function findMissingCards() {
    const body = sheet("找缺少語言的句卡");
    const [field,languagePicker] = selectLanguage(language);
    languagePicker.replaceChildren(...state.order.map(id => exchangeChoice(id,resource(id).name)));
    languagePicker.value = language;
    const list = node("div");
    let selected = [];
    const control = completionControl(body,() => selected.map(card => ({card,ids:[languagePicker.value]})));
    function show() {
        selected = [];
        const cards = state.cards.filter(card => cardMissingLanguages(card).includes(languagePicker.value));
        list.replaceChildren(cards.length ? cardPicker(cards,items => { selected = items; control.update(); }) :
            node("p","hint","這個語言已經補齊。"));
        control.update();
    }
    languagePicker.addEventListener("change",show);
    body.append(field,list,control.footer);
    show();
}

function completionJobs(selection) {
    return selection.flatMap(({card,ids}) => {
        const source = preferredSource(card);
        const missing = cardMissingLanguages(card);
        const targets = ids.filter(id => missing.includes(id));
        const sample = samples.find(item => item.text[source.language] === source.text && item.context === card.context);
        const jobs = [];
        for (let index = 0; index < targets.length; index += batchTargetLimit) {
            const ids = targets.slice(index,index + batchTargetLimit);
            jobs.push({card,source,ids,mode:"review",situation:cardSituation(card,source),groups:[],
                locales:Object.fromEntries(ids.map(id => [id,accent(id)])),
                sample:ids.every(id => sample?.text[id]) ? sample : null});
        }
        return jobs;
    });
}

function completionControl(body,getSelection) {
    const status = node("p","hint");
    status.setAttribute("role","status");
    const result = node("p","hint error");
    let key = false;
    let usage;
    let busy = false;
    let loaded = false;
    let stopRequested = false;
    const stop = button("停止後續生成","text-button",() => {
        stopRequested = true;
        stop.disabled = true;
        status.textContent = "目前這次完成後，就會停止。";
    });
    const configure = button("設定金鑰","text-button",async () => {
        try { hasKey = await send("key"); await refresh(); }
        catch (error) { result.textContent = error.message; }
    });
    const run = button("產生","primary",async () => {
        if (busy || requestingGeneration) { result.textContent = "正在生成，請等這次完成。"; return; }
        const jobs = completionJobs(getSelection());
        const calls = jobs.filter(job => !job.sample).length;
        if (!jobs.length || calls && (!key || !usage || calls > usage.limit - usage.used)) return;
        busy = true;
        stopRequested = false;
        stop.disabled = false;
        body.dataset.committing = "true";
        for (const item of body.children) if (item !== footer) item.inert = true;
        result.textContent = "";
        update();
        const candidates = [];
        let outstanding = 0;
        let failureMessage = "";
        try {
            for (const [index,job] of jobs.entries()) {
                if (stopRequested) break;
                status.textContent = "正在補齊 " + (index + 1) + "／" + jobs.length + " 組…";
                const missing = [{id:"original",idea:"",languages:job.ids}];
                const answer = job.sample ? offlineAnswer(job.sample,job) : await requestGeneration(job,missing);
                mergeGeneration(job,answer,missing);
                const items = job.groups.flatMap(group => group.items);
                outstanding += job.ids.length - items.length;
                for (const item of items) candidates.push({job,item});
            }
        } catch (error) { failureMessage = error.message; }
        finally {
            busy = false;
            delete body.dataset.committing;
            for (const item of body.children) if (item !== footer) item.inert = false;
            if (candidates.length) {
                const messages = [failureMessage,stopRequested ? "已停止後續生成。" : "",
                    outstanding ? "有 " + outstanding + " 個語言尚未產生，可稍後補齊。" : ""];
                reviewCompletion(candidates,messages.filter(Boolean).join(" "));
            } else {
                result.textContent = failureMessage || "這次沒有收到可儲存的說法。";
                refresh();
            }
        }
    });
    function update() {
        const jobs = completionJobs(getSelection());
        const calls = jobs.filter(job => !job.sample).length;
        configure.hidden = !loaded || !calls || key;
        stop.hidden = !busy || jobs.length < 2;
        run.disabled = busy || !jobs.length || calls > 0 && (!key || !usage || calls > usage.limit - usage.used);
        if (busy) return;
        const available = usage ? Math.max(0,usage.limit - usage.used) : 0;
        const quota = key && usage ? "，今天還可送出 " + available + " 次" : "";
        status.textContent = !jobs.length ? "" : calls ?
            "這次會送出 " + calls + " 次 Gemini 請求" + quota + "。" : "這些內建說法可離線補齊。";
        if (key && usage && calls > available) status.textContent += " 請先減少選取的句卡。";
    }
    async function refresh() {
        try {
            await checkKey();
            key = hasKey;
            if (key) usage = await send("usage");
        } catch (error) { result.textContent = error.message; }
        finally { loaded = true; update(); }
    }
    const footer = put(node("div","exchange-footer"),status,result,put(node("div","form-actions"),configure,stop,run));
    refresh();
    return {update,footer};
}

function reviewCompletion(candidates,message) {
    const body = sheet("挑選要保留的說法");
    body.classList.add("generation-review");
    const list = node("div","generation-results");
    const status = node("p","hint error",message);
    const store = button("儲存","primary",async () => {
        if (body.dataset.committing) return;
        body.dataset.committing = "true";
        list.inert = true;
        store.disabled = true;
        selectAll.disabled = true;
        try {
            const additions = new Map();
            for (const {job,item} of selected()) {
                const card = state.cards.find(card => card.id === job.card.id);
                if (!card || !cardMissingLanguages(card).includes(item.language)) continue;
                if (!additions.has(card.id)) additions.set(card.id,[]);
                const versions = additions.get(card.id);
                if (versions.some(version => version.language === item.language)) continue;
                const text = item.text.trim();
                const ruby = item.language === "ja" ? await collectRuby(text) : [];
                versions.push(makeVersion(item.language,text,{note:item.note.trim(),label:item.label,
                    locale:item.locale,situation:job.situation,ruby}));
            }
            const cards = state.cards.map(card => additions.has(card.id) ?
                {...card,versions:[...card.versions,...additions.get(card.id)]} : card);
            if (additions.size) await commitPhraseBook({...state,cards});
            delete body.dataset.committing;
            closeSheet();
            redrawDetail();
            toast("已儲存 " + [...additions.values()].flat().length + " 個語言版本。");
        } catch (error) { status.textContent = error.message; }
        finally {
            delete body.dataset.committing;
            list.inert = false;
            selectAll.disabled = false;
            update();
        }
    });
    const selectAll = button("全選推薦","text-button",() => {
        for (const {item} of candidates) item.selected = true;
        paint();
    });
    const selected = () => candidates.filter(({item}) => item.selected && item.text.trim());
    function update() {
        const count = selected().length;
        store.disabled = !count;
        store.textContent = count ? "儲存 " + count + " 句" : "儲存";
    }
    function paint() {
        list.replaceChildren();
        let shown;
        for (const {job,item} of candidates) {
            if (job.card !== shown) {
                shown = job.card;
                list.append(node("h3","",cardCaption(job.card)));
            }
            list.append(reviewCandidate(item,update));
        }
        update();
    }
    body.append(list,status,put(node("div","form-actions exchange-footer"),selectAll,store));
    paint();
}
