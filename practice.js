"use strict";

function activeDialogueBook(book = state) {
    return book.dialogueBook ?? growthScenes;
}

function practiceCard(id) {
    return activeDialogueBook().cards.find(card => card.id === id);
}
let practiceSetup = null;
let practiceOpen = false;
let practiceMenuOpen = false;
let practiceEditingBranch = null;
let practiceJumpTo = null;
let practiceFocus = null;
let favoritePending = false;
const practiceAudience = {
    "熟人": {audience: "朋友或熟人", closeness: "熟悉"},
    "禮貌": {audience: "同事或不太熟的人", closeness: "一般"}
};

function showLibrary() {
    return state.homeView === "library";
}

function homeTabs() {
    const tabs = node("nav", "home-tabs gutter");
    tabs.setAttribute("aria-label", "Growth 首頁");
    for (const [view, title] of [["scenes", "情境"], ["library", "句庫"], ["scriptures", "讀物"]]) {
        const tab = button(title, "home-tab", () => {
            if ((state.homeView ?? "scenes") === view) return;
            if (showLibrary()) remember();
            scriptureLanguagesOpen = false;
            scriptureOpenId = null;
            stopPlayback();
            state.homeView = view;
            save();
            render();
        });
        tab.setAttribute("aria-pressed", String((state.homeView ?? "scenes") === view));
        tabs.append(tab);
    }
    return tabs;
}

function validPractice(book) {
    const run = book.practice;
    const dialogues = activeDialogueBook(book);
    const scene = dialogues.scenes.find(item => item.id === run?.sceneId);
    if (!scene || !dialogues.languageIds.includes(run.language) || !scene.profileIds.includes(run.profileId)) return null;
    const turn = scene.turns.find(item => item.id === run.turnId);
    return turn && (!run.completed || turn.outcome) ? {scene, turn, run} : null;
}

function renderScenesHome() {
    const list = node("section", "scroll gutter scenes-list");
    const active = validPractice(state);
    if (active && !active.run.completed) {
        list.append(button("繼續練習 · " + active.scene.title, "continue-scene", () => {
            resumePractice();
        }));
    }
    let group;
    let lastLabel;
    for (const scene of activeDialogueBook().scenes) {
        const label = scene.group || "";
        if (!group || label !== lastLabel) {
            group = node("section", "scenes-group");
            if (label) group.append(node("h2", "", label));
            list.append(group);
            lastLabel = label;
        }
        const row = button("", "scene-row", () => setupPractice(scene));
        row.append(put(node("span", "scene-info"), node("strong", "", scene.title),
            node("span", "scene-objective", scene.objective)), node("span", "scene-arrow", "›"));
        group.append(row);
    }
    if (!group) list.append(node("p", "hint", "目前沒有情境。可從「資料管理」還原完整備份。"));
    app.replaceChildren(put(node("div", "frame"), heading(), homeTabs(), list));
}

function practiceHeader(title, leave) {
    return put(node("header", "practice-head gutter"),
        button("‹ 情境", "text-button", leave, "返回情境"), node("h1", "", title));
}

function matchingPracticeCard(id) {
    return state.cards.find(card => card.id === id || card.importIDs?.includes(id));
}

async function favoritePracticeCard(id) {
    if (favoritePending) return;
    favoritePending = true;
    const existing = matchingPracticeCard(id);
    if (existing) {
        existing.favorite = !existing.favorite;
    } else {
        const source = practiceCard(id);
        const versions = source.versions.map(version => {
            return {...version, situation: practiceAudience[version.label] ?? null};
        });
        const card = {id, context: source.context, originId: (versions.find(v => v.language === "zh") || versions[0]).id,
            favorite: true, versions};
        state.cards.push(card);
        state.layout.unshift(id);
    }
    const message = existing ? (existing.favorite ? "已收藏" : "已取消收藏") : "已加入句庫並收藏";
    render();
    try {
        await save();
        toast(message);
    } catch {
        // save() reports the failure. A later save can persist the pending change.
    } finally {
        favoritePending = false;
    }
}

function routeOptions(turn) {
    if (turn.branch) return turn.branch.options.map(option => option.next);
    return turn.next ? [turn.next] : [];
}

function practicePath(scene, run) {
    const turns = new Map(scene.turns.map(turn => [turn.id, turn]));
    const path = run.path;
    if (Array.isArray(path) && path.at(-1) === run.turnId && new Set(path).size === path.length &&
        path.every((id,i) => turns.has(id) && (!i || routeOptions(turns.get(path[i - 1])).includes(id)))) return [...path];

    // Older backups only store the last turn. Recover preceding turns when the path is certain.
    const paths = new Map();
    function find(id) {
        if (id === run.turnId) return [[id]];
        if (paths.has(id)) return paths.get(id);
        const turn = turns.get(id);
        // Imported books are acyclic. Also protect against older or damaged local data.
        paths.set(id, []);
        if (!turn) return [];
        const options = turn.branch?.trigger === "partner-response"
            ? [turn.branch.options[run.partnerRoute === 1 ? 1 : 0]?.next].filter(Boolean)
            : routeOptions(turn);
        const found = options.flatMap(next => find(next).map(suffix => [id, ...suffix])).slice(0, 2);
        paths.set(id, found);
        return found;
    }
    const found = find(scene.entryTurnId);
    return found.length === 1 ? found[0] : [run.turnId];
}

function practicePreferences(current = validPractice(state)) {
    const languages = activeDialogueBook().languageIds;
    const stored = state.practicePreferences;
    const fallback = [current?.run.language, state.active, ...languages].find(lang => languages.includes(lang));
    const listening = languages.includes(stored?.listening) ? stored.listening : fallback;
    const order = [...new Set([...state.order, ...languages])];
    const selected = Array.isArray(stored?.visible) ? stored.visible : [listening];
    return {
        listening,
        visible: order.filter(lang => languages.includes(lang) && selected.includes(lang)),
        slow: typeof stored?.slow === "boolean" ? stored.slow : state.slow === true,
        rubies: typeof stored?.rubies === "boolean" ? stored.rubies : state.rubies !== false
    };
}

function changePracticePreferences(change, focus) {
    state.practicePreferences = {...practicePreferences(), ...change};
    practiceFocus = focus;
    save();
    render();
}

function resumePractice() {
    resetPracticeTurn();
    practiceSetup = null;
    practiceOpen = true;
    practiceJumpTo = state.practice.turnId;
    render();
}

function resetPracticeTurn() {
    practiceMenuOpen = false;
    practiceEditingBranch = null;
    practiceJumpTo = null;
    practiceFocus = null;
}

function leavePractice() {
    stopPlayback();
    resetPracticeTurn();
    practiceSetup = null;
    practiceOpen = false;
    render();
}

function setupPractice(scene, previous = null) {
    stopPlayback();
    resetPracticeTurn();
    practiceSetup = {scene, profileId: previous?.profileId ?? scene.defaultProfileId};
    practiceOpen = false;
    render();
}

function startPractice({scene, profileId}, partnerRoute = Math.floor(Math.random() * 2)) {
    stopPlayback();
    const preferences = practicePreferences();
    state.practice = {
        sceneId: scene.id, language: preferences.listening, profileId, turnId: scene.entryTurnId,
        path: [scene.entryTurnId], partnerRoute, completed: false
    };
    // Keep the fallback selected from the previous session even when it had no separate preferences.
    state.practicePreferences ??= preferences;
    practiceSetup = null;
    practiceOpen = true;
    resetPracticeTurn();
    practiceJumpTo = scene.entryTurnId;
    save();
    render();
    playCurrentPartner();
}

function renderPracticeSetup() {
    const {scene, profileId} = practiceSetup;
    const panel = put(node("section", "scroll gutter practice-setup"),
        node("h2", "", scene.objective), node("p", "practice-context", scene.context));
    if (scene.profileIds.length > 1) {
        const profiles = node("div", "practice-options");
        for (const id of scene.profileIds) {
            const pick = button(activeDialogueBook().styleProfiles[id].name, "pill", () => {
                practiceSetup.profileId = id;
                render();
            });
            pick.setAttribute("aria-pressed", String(profileId === id));
            profiles.append(pick);
        }
        panel.append(node("h3", "", "對話語氣"), profiles);
    }
    const actions = node("footer", "practice-footer gutter");
    actions.append(button("開始練習", "primary", () => startPractice(practiceSetup)));
    const active = validPractice(state);
    if (active?.scene.id === scene.id && !active.run.completed) {
        actions.append(button("接著上次練習", "text-button", resumePractice));
    }
    app.replaceChildren(put(node("div", "frame"), practiceHeader(scene.title, leavePractice),
        conversationToolbar(practicePreferences()), panel, actions));
    focusPracticeControl();
}

function togglePracticeMenu() {
    if (!practiceMenuOpen) stopPlayback();
    practiceMenuOpen = !practiceMenuOpen;
    practiceFocus = practiceMenuOpen ? "listen-" + practicePreferences().listening : "language-menu";
    render();
}

document.addEventListener("click", event => {
    if (practiceMenuOpen && event.target?.isConnected && !event.target.closest?.(".conversation-toolbar")) {
        event.preventDefault();
        event.stopPropagation();
        togglePracticeMenu();
    }
}, true);

document.addEventListener("keydown", event => {
    if (practiceMenuOpen && event.key === "Escape") {
        event.preventDefault();
        togglePracticeMenu();
    }
});

document.addEventListener("visibilitychange", () => {
    if (document.hidden && practiceOpen) stopPlayback();
});
window.addEventListener("pagehide", () => { if (practiceOpen) stopPlayback(); });
window.addEventListener("blur", () => { if (practiceOpen) stopPlayback(); });

function practiceControl(element, key) {
    element.dataset.practiceControl = key;
    return element;
}

function focusPracticeControl() {
    const key = practiceFocus;
    practiceFocus = null;
    if (!key) return;
    Array.from(app.querySelectorAll("[data-practice-control]")).find(control =>
        control.dataset.practiceControl === key)?.focus({preventScroll: true});
}

function conversationToolbar(preferences) {
    const label = "聽" + resource(preferences.listening).name +
        (preferences.visible.length ? " · 顯示 " + preferences.visible.length + " 語" : " · 純聽");
    const toggle = practiceControl(button(label + " ▾", "pill conversation-language-toggle", togglePracticeMenu, label), "language-menu");
    toggle.setAttribute("aria-expanded", String(practiceMenuOpen));
    toggle.setAttribute("aria-controls", "conversation-language-menu");
    const slow = practiceControl(button("慢速", "pill conversation-toggle",
        () => changePracticePreferences({slow: !preferences.slow}, "slow")), "slow");
    slow.setAttribute("aria-pressed", String(preferences.slow));
    const rubies = practiceControl(button("振假名", "pill conversation-toggle",
        () => changePracticePreferences({rubies: !preferences.rubies}, "rubies")), "rubies");
    rubies.setAttribute("aria-pressed", String(preferences.rubies));
    const toolbar = put(node("div", "conversation-toolbar gutter"), toggle, slow, rubies);
    if (!practiceMenuOpen) return toolbar;
    const panel = node("div", "conversation-language-menu");
    panel.id = "conversation-language-menu";
    function languageGroup(title, name, isActive, apply, single) {
        const group = put(node("fieldset", "conversation-language-group"), node("legend", "", title));
        for (const code of activeDialogueBook().languageIds) {
            const choice = practiceControl(node("input"), name + "-" + code);
            choice.type = single ? "radio" : "checkbox";
            choice.name = name;
            choice.checked = isActive(code);
            choice.addEventListener("change", () => apply(code, choice.checked));
            group.append(put(node("label", "conversation-language-option"), choice, node("span", "", resource(code).name)));
        }
        return group;
    }
    panel.append(
        languageGroup("顯示語言", "show", code => preferences.visible.includes(code), (code, checked) => {
            const visible = checked ? [...preferences.visible, code] : preferences.visible.filter(item => item !== code);
            changePracticePreferences({visible}, "show-" + code);
        }, false),
        languageGroup("朗讀語言", "listen", code => preferences.listening === code,
            code => changePracticePreferences({listening: code}, "listen-" + code), true)
    );
    toolbar.append(panel);
    return toolbar;
}

function practiceVersions(turn, profileId, language) {
    const register = activeDialogueBook().styleProfiles[profileId].registerBySpeaker[turn.speaker];
    return turn.cardIds.map(id => {
        const card = practiceCard(id);
        const versionId = card?.versionIdsByRegister[register]?.[language];
        return card?.versions.find(version => version.id === versionId);
    });
}

function nextPartnerTurn(turn, run) {
    if (turn.next) return turn.next;
    if (turn.branch?.trigger === "partner-response") return routeOptions(turn)[run.partnerRoute === 1 ? 1 : 0];
}

function moveConversation(current, from, destination, byUser = false) {
    const {scene, run} = current;
    const path = practicePath(scene, run);
    const position = path.indexOf(from);
    const turn = scene.turns.find(item => item.id === from);
    if (position === -1 || !routeOptions(turn).includes(destination)) return;
    if (path[position + 1] === destination) {
        practiceEditingBranch = null;
        render();
        return;
    }
    stopPlayback();
    run.path = [...path.slice(0, position + 1), destination];
    run.turnId = destination;
    run.completed = false;
    practiceEditingBranch = null;
    practiceMenuOpen = false;
    practiceJumpTo = destination;
    if (byUser) practiceFocus = destination + "-play-0";
    save();
    render();
    playCurrentPartner();
}

function speechForTurn(turn, run, language, index) {
    const version = practiceVersions(turn, run.profileId, language)[index];
    return version ? {...version, id: [run.sceneId, turn.id, index, language].join(":")} : null;
}

function playCurrentPartner(startIndex = 0) {
    const current = validPractice(state);
    if (!practiceOpen || practiceMenuOpen || document.hidden || !current || current.run.completed ||
        current.turn.speaker !== "partner") return;
    const {turn, run} = current;
    const preferences = practicePreferences(current);
    const speech = speechForTurn(turn, run, preferences.listening, startIndex);
    if (!speech) return;
    play(speech, false, preferences.slow, () => {
        const stillCurrent = validPractice(state);
        if (!practiceOpen || practiceMenuOpen || document.hidden || stillCurrent?.run !== run || run.turnId !== turn.id) return;
        if (startIndex + 1 < turn.cardIds.length) playCurrentPartner(startIndex + 1);
        else {
            const next = nextPartnerTurn(turn, run);
            if (next) moveConversation(current, turn.id, next);
        }
    });
}

function conversationPlay(speech, label, start, isMain) {
    const control = button("", isMain ? "icon speaker conversation-play" : "icon conversation-cue-play", () => {
        if (playback?.version.id === speech.id) stopPlayback();
        else start();
    }, label);
    control.dataset.playId = speech.id;
    control.dataset.playLabel = label;
    return control;
}

function conversationCue(turn, run, preferences) {
    const cue = turn.visualCue;
    if (!cue) return null;
    if (preferences.visible.length) {
        const lang = preferences.visible.includes(preferences.listening) ? preferences.listening : preferences.visible[0];
        const text = node("span", "", cue.textByLanguage[lang]);
        text.lang = resource(lang).locale;
        return put(node("aside", "conversation-cue"), node("strong", "", cue.label), text);
    }
    const lang = preferences.listening;
    const text = cue.textByLanguage[lang];
    const speech = {id: [run.sceneId, turn.id, "cue", lang].join(":"), language: lang, locale: accent(lang), text,
        speechText: /^\d+$/.test(text) ? [...text].join(", ") : text};
    const control = conversationPlay(speech, "聽線索", () => play(speech, false, preferences.slow), false);
    control.textContent = "聽線索";
    return put(node("aside", "conversation-cue"), control);
}

function conversationBubble(scene, turn, run, preferences, index, active) {
    const cardId = turn.cardIds[index];
    const speech = speechForTurn(turn, run, preferences.listening, index);
    const speaker = scene.roles[turn.speaker];
    const role = node("span", "conversation-role", speaker);
    const mainLabel = resource(preferences.listening).name + "朗讀 · " + speaker + (turn.cardIds.length > 1 ? " " + (index + 1) : "");
    const main = speech && conversationPlay(speech, mainLabel, () => {
        if (active && turn.speaker === "partner" && !run.completed) playCurrentPartner(index);
        else play(speech, false, preferences.slow);
    }, true);
    if (main) practiceControl(main, turn.id + "-play-" + index);
    const favorite = button(matchingPracticeCard(cardId)?.favorite ? "★" : "☆", "icon conversation-star",
        () => favoritePracticeCard(cardId), matchingPracticeCard(cardId)?.favorite ? "取消收藏這句" : "收藏這句");
    const bubble = put(node("div","conversation-bubble"), put(node("div", "conversation-bubble-head"),
        role, main, preferences.visible.length ? favorite : null));
    for (const lang of preferences.visible) {
        const version = speechForTurn(turn, run, lang, index);
        if (!version) continue;
        const line = sentence(node("span","sentence"), version, preferences.rubies,true);
        if (preferences.visible.length === 1 && lang === preferences.listening) {
            bubble.append(put(node("div", "conversation-line"), line));
            continue;
        }
        const label = resource(lang).name;
        const action = () => {
            if (performance.now() < suppressClick) return;
            if (playback?.version.id === version.id) stopPlayback();
            else play(version, false, preferences.slow);
        };
        const speak = practiceControl(button("", "conversation-line-label core-conversation-play",action,
            label + "朗讀 · " + version.text), turn.id + "-" + index + "-" + lang);
        speak.dataset.playId = version.id;
        speak.dataset.playLabel = label + "朗讀 · " + version.text;
        speak.append(node("span","",label),node("span","conversation-inline-play","▶"));
        const wrapper = put(node("div","conversation-line conversation-line-button"),speak,line);
        line.addEventListener("click",action);
        bubble.append(wrapper);
    }
    if (!speech) bubble.append(node("p", "hint", "這一句暫時無法朗讀。"));
    return bubble;
}

function conversationActions(current, turn, next, active) {
    const {run} = current;
    const branch = turn.branch;
    const actions = node("div", "conversation-actions");
    if (branch) {
        const chosen = branch.options.find(option => option.next === next);
        const editing = practiceEditingBranch === turn.id;
        if (branch.trigger === "learner-choice" && (active || editing)) {
            if (editing) {
                actions.append(button("取消改選", "text-button", () => {
                    practiceEditingBranch = null;
                    practiceFocus = turn.id + "-edit";
                    render();
                }));
            }
            branch.options.forEach((option,index) => {
                actions.append(practiceControl(button(option.label, "conversation-choice",
                    () => moveConversation(current, turn.id, option.next, true)), turn.id + "-option-" + index));
            });
        } else if (chosen) {
            const label = branch.trigger === "learner-choice" ? "改選情況" : "聽另一個回應";
            const control = practiceControl(button(label, "text-button conversation-change", () => {
                stopPlayback();
                if (branch.trigger === "learner-choice") {
                    practiceEditingBranch = turn.id;
                    practiceFocus = turn.id + "-option-0";
                    render();
                } else {
                    const other = branch.options.find(option => option.next !== next);
                    if (other) moveConversation(current, turn.id, other.next, true);
                }
            }), turn.id + "-edit");
            actions.append(put(node("div", "conversation-selection"), node("span","",chosen.label), control));
        }
    }
    if (active && !run.completed && branch?.trigger !== "learner-choice") {
        if (turn.outcome) actions.append(button("完成練習", "pill", () => {
            stopPlayback();
            run.completed = true;
            run.path = practicePath(current.scene, run);
            practiceJumpTo = "result";
            save();
            render();
        }));
        else actions.append(button("接下去", "pill", () => {
            const destination = nextPartnerTurn(turn, run);
            if (destination) moveConversation(current, turn.id, destination, true);
        }));
    }
    return actions.childElementCount ? actions : null;
}

function conversationResult(scene, turn, run, path) {
    const result = node("section","conversation-result");
    result.dataset.conversationTurn = "result";
    result.append(node("h2","","已完成"));
    for (const text of turn.outcome.completionChecks) result.append(node("p","",text));
    const choices = path.filter(id => scene.turns.find(turn => turn.id === id)?.branch);
    const last = choices.at(-1);
    const actions = node("div","conversation-actions");
    if (last) actions.append(button("試另一個情況", "pill", () => {
        const from = scene.turns.find(turn => turn.id === last);
        if (from.branch.trigger === "learner-choice") practiceEditingBranch = last;
        practiceJumpTo = last;
        practiceFocus = last + (practiceEditingBranch === last ? "-option-0" : "-edit");
        render();
    }));
    actions.append(button("再練一次", "text-button", () => setupPractice(scene, run)));
    result.append(actions);
    return result;
}

function renderPractice() {
    const current = validPractice(state);
    if (!current) {
        practiceOpen = false;
        renderScenesHome();
        return;
    }
    const {scene, turn, run} = current;
    const preferences = practicePreferences(current);
    const previous = app.querySelector(".conversation-scroll");
    const previousTop = previous?.getBoundingClientRect().top;
    const anchor = previous && Array.from(previous.children).find(row => row.dataset.conversationTurn &&
        row.getBoundingClientRect().bottom > previousTop + 1);
    const offset = anchor && anchor.getBoundingClientRect().top - previousTop;
    const panel = node("section", "scroll conversation-scroll");
    panel.setAttribute("aria-label", "對話記錄");
    const rows = new Map();
    const path = practicePath(scene, run);
    const turns = new Map(scene.turns.map(item => [item.id, item]));
    for (const [i,id] of path.entries()) {
        const item = turns.get(id);
        const active = id === turn.id;
        const row = node("section", "conversation-turn " + (item.speaker === "learner" ? "conversation-self" : "conversation-other"));
        row.dataset.conversationTurn = id;
        if (active) row.setAttribute("aria-current","step");
        const cue = conversationCue(item, run, preferences);
        if (cue) row.append(cue);
        item.cardIds.forEach((_,index) => row.append(conversationBubble(scene, item, run, preferences, index, active)));
        const actions = conversationActions(current, item, path[i + 1], active);
        if (actions) row.append(actions);
        rows.set(id,row);
        panel.append(row);
    }
    if (run.completed && turn.outcome) {
        const result = conversationResult(scene, turn, run, path);
        rows.set("result",result);
        panel.append(result);
    }
    const jump = button("回到目前回合", "pill conversation-jump", () => {
        practiceJumpTo = run.completed ? "result" : turn.id;
        render();
    });
    jump.hidden = true;
    const frame = put(node("div", "frame conversation-frame"), practiceHeader(scene.title, leavePractice),
        conversationToolbar(preferences), panel, jump);
    app.replaceChildren(frame);
    const panelTop = panel.getBoundingClientRect().top;
    const destination = rows.get(practiceJumpTo || (!previous && (run.completed ? "result" : turn.id)));
    if (destination) {
        const rect = destination.getBoundingClientRect();
        panel.scrollTop += rect.height > panel.clientHeight ? rect.top - panelTop :
            Math.max(0, rect.bottom - (panelTop + panel.clientHeight));
    } else if (anchor && rows.has(anchor.dataset.conversationTurn)) {
        panel.scrollTop += rows.get(anchor.dataset.conversationTurn).getBoundingClientRect().top - panelTop - offset;
    } else if (previous) panel.scrollTop = previous.scrollTop;
    practiceJumpTo = null;
    focusPracticeControl();

    let lastTop = panel.scrollTop;
    function updateJump() {
        const newest = rows.get(run.completed ? "result" : turn.id);
        jump.hidden = newest.getBoundingClientRect().top < panel.getBoundingClientRect().bottom - 60;
    }
    panel.addEventListener("scroll", () => {
        if (panel.scrollTop < lastTop - 4 && playback?.onFinished) stopPlayback();
        lastTop = panel.scrollTop;
        updateJump();
    }, {passive:true});
    updateJump();
}
