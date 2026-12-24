"use strict";

const fullBackupFormat = "growth-backup-v1";
const portableBookFields = [
    "cards", "layout", "order", "active", "rubies", "notes", "voicePrefs", "accents",
    "slow", "homeView", "practice", "lastSituation", "favoritesOnly", "practicePreferences", "scriptureShelf", "coreWordMarks"
];
const languageID = value => typeof value === "string" && /^[a-z]{2,8}$/.test(value);
const isRecord = value => value != null && typeof value === "object" && !Array.isArray(value);
const hasText = value => typeof value === "string" && Boolean(value.trim());

function requiredBackupField(condition, detail) {
    if (!condition) throw new Error("無法還原備份（" + detail + "）。");
}

function backupIndex(rows, name) {
    requiredBackupField(Array.isArray(rows), name + "格式有誤");
    const index = new Map();
    for (const row of rows) {
        requiredBackupField(bookID(row?.id) && !index.has(row.id), name + "有無效或重複的 ID");
        index.set(row.id, row);
    }
    return index;
}

function validateBackupCards(cards, name) {
    const index = backupIndex(cards, name);
    for (const card of cards) {
        requiredBackupField(typeof card.context === "string" || card.context == null, name + "的使用情境格式有誤");
        const versions = backupIndex(card.versions, "句卡的說法");
        requiredBackupField(versions.size > 0, name + "有句卡缺少說法");
        for (const version of versions.values()) {
            requiredBackupField(hasText(version.text) && languageID(version.language), name + "的句子或語言格式有誤");
            for (const key of ["label", "note", "locale", "originalText"]) {
                requiredBackupField(version[key] == null || typeof version[key] === "string", "句子的" + key + "格式有誤");
            }
            if (version.ruby != null) {
                requiredBackupField(Array.isArray(version.ruby) &&
                    cleanRuby(version.ruby, version.text).length === version.ruby.length,
                    "句子的振假名位置與原文不符");
            }
        }
    }
    return index;
}

function portableBook(book) {
    return Object.fromEntries(portableBookFields.filter(key => Object.hasOwn(book, key)).map(key => [key, book[key]]));
}

function makeFullBackup(book) {
    return {format: fullBackupFormat, book: portableBook(book), dialogues: activeDialogueBook(book)};
}

function validatePortableBook(book) {
    requiredBackupField(isRecord(book) && Array.isArray(book.order) && book.order.length > 0 &&
        book.order.every(languageID) && new Set(book.order).size === book.order.length &&
        (book.active == null || book.order.includes(book.active)), "主要語言或語言排序有誤");
    const cards = validateBackupCards(book.cards, "句庫");
    const layoutIDs = new Set();
    const positioned = new Set();
    function place(id) {
        requiredBackupField(cards.has(id) && !positioned.has(id), "句庫排序引用了不存在或重複的句卡");
        positioned.add(id);
    }
    requiredBackupField(Array.isArray(book.layout), "缺少句庫排序");
    for (const item of book.layout) {
        const id = typeof item === "string" ? item : item?.id;
        requiredBackupField(bookID(id) && !layoutIDs.has(id), "分組或排序 ID 有誤");
        layoutIDs.add(id);
        if (typeof item === "string") {
            place(item);
        } else {
            requiredBackupField(hasText(item.name) && Array.isArray(item.cards) && !cards.has(id), "句庫分組格式有誤");
            item.cards.forEach(place);
        }
    }
    requiredBackupField(positioned.size === cards.size, "有句卡缺少排序位置");
    for (const key of ["voicePrefs", "accents"]) {
        const map = book[key];
        requiredBackupField(map == null || (isRecord(map) && Object.values(map).every(value => typeof value === "string")),
            "語音偏好格式有誤");
    }
    for (const key of ["rubies", "notes", "slow", "favoritesOnly", "coreWordMarks"]) {
        requiredBackupField(book[key] == null || typeof book[key] === "boolean", "顯示或朗讀偏好格式有誤");
    }
    requiredBackupField(book.homeView == null || ["scenes", "library", "scriptures"].includes(book.homeView), "首頁偏好格式有誤");
    requiredBackupField(validateScriptureShelf(book.scriptureShelf), "經文收藏或來源格式有誤");
    const preferences = book.practicePreferences;
    requiredBackupField(preferences == null || (isRecord(preferences) && languageID(preferences.listening) &&
        Array.isArray(preferences.visible) && preferences.visible.every(languageID) &&
        new Set(preferences.visible).size === preferences.visible.length &&
        typeof preferences.slow === "boolean" && typeof preferences.rubies === "boolean"), "情境的語言顯示或播放偏好格式有誤");
}

function validateDialogueBook(dialogues) {
    requiredBackupField(isRecord(dialogues) && dialogues.format === "growth-dialogues-v1" && isRecord(dialogues.styleProfiles),
        "情境格式或版本不支援");
    const languages = dialogues.languageIds;
    requiredBackupField(Array.isArray(languages) && languages.every(languageID) &&
        new Set(languages).size === languages.length, "情境語言格式有誤");
    const cards = validateBackupCards(dialogues.cards, "情境句卡");
    const scenes = backupIndex(dialogues.scenes, "情境");
    requiredBackupField(!scenes.size || languages.length > 0, "情境缺少可練習的語言");

    for (const card of cards.values()) {
        const versions = new Map(card.versions.map(version => [version.id, version]));
        requiredBackupField(isRecord(card.versionIdsByRegister), "情境句卡缺少語氣版本");
        for (const register of Object.values(card.versionIdsByRegister)) {
            requiredBackupField(isRecord(register) && Object.entries(register).every(([lang, id]) =>
                languageID(lang) && versions.get(id)?.language === lang), "情境的語氣引用或語言有誤");
        }
    }

    for (const scene of scenes.values()) {
        const {profileIds, roles} = scene;
        const name = scene.title || scene.id;
        requiredBackupField(hasText(scene.title) && hasText(scene.objective) && typeof scene.context === "string" &&
            isRecord(roles) && hasText(roles.learner) && hasText(roles.partner) &&
            (scene.group == null || typeof scene.group === "string") &&
            Array.isArray(profileIds) && profileIds.includes(scene.defaultProfileId) &&
            new Set(profileIds).size === profileIds.length, name + "的情境資料有誤");
        for (const id of profileIds) {
            const profile = Object.hasOwn(dialogues.styleProfiles, id) && dialogues.styleProfiles[id];
            requiredBackupField(bookID(id) && hasText(profile?.name) &&
                bookID(profile?.registerBySpeaker?.learner) && bookID(profile?.registerBySpeaker?.partner),
                name + "的語氣設定有誤");
        }
        const turns = backupIndex(scene.turns, "對話回合");
        requiredBackupField(turns.has(scene.entryTurnId), name + "的起始回合不存在");
        const next = new Map();
        for (const turn of turns.values()) {
            requiredBackupField(["learner", "partner"].includes(turn.speaker) && Array.isArray(turn.cardIds) &&
                turn.cardIds.length > 0, name + "有無效的說話者或句卡");
            for (const cardId of turn.cardIds) {
                const card = cards.get(cardId);
                requiredBackupField(card && typeof card.context === "string", name + "引用了不存在的句卡");
                for (const profileId of profileIds) {
                    const register = dialogues.styleProfiles[profileId].registerBySpeaker[turn.speaker];
                    requiredBackupField(languages.every(lang => Boolean(card.versionIdsByRegister[register]?.[lang])),
                        name + "有回合缺少所選語氣的句子");
                }
            }
            if (turn.visualCue != null) {
                requiredBackupField(hasText(turn.visualCue.label) && isRecord(turn.visualCue.textByLanguage) &&
                    languages.every(lang => hasText(turn.visualCue.textByLanguage[lang])), name + "的視覺提示缺少語言");
            }
            const routes = [turn.next, turn.branch, turn.outcome].filter(item => item != null);
            requiredBackupField(routes.length === 1, name + "的回合出口有誤");
            if (turn.branch != null) {
                const {trigger, options} = turn.branch;
                requiredBackupField(["learner-choice", "partner-response"].includes(trigger) &&
                    Array.isArray(options) && options.length >= 2 && (trigger !== "partner-response" || options.length === 2) &&
                    options.every(option => hasText(option?.label) && turns.has(option.next)), name + "的對話分支有誤");
                next.set(turn.id, options.map(option => option.next));
            } else if (turn.next != null) {
                requiredBackupField(turns.has(turn.next), name + "引用了不存在的回合");
                next.set(turn.id, [turn.next]);
            } else {
                const checks = turn.outcome.completionChecks;
                requiredBackupField(Array.isArray(checks) && checks.length > 0 && checks.every(hasText),
                    name + "缺少完成條件");
                next.set(turn.id, []);
            }
        }
        const reachable = new Set();
        const path = new Set();
        function walk(id) {
            requiredBackupField(!path.has(id), name + "的對話分支形成循環");
            if (reachable.has(id)) return;
            reachable.add(id);
            path.add(id);
            next.get(id).forEach(walk);
            path.delete(id);
        }
        walk(scene.entryTurnId);
        requiredBackupField(reachable.size === turns.size, name + "有無法走到的回合");
    }
}

function readFullBackup(file) {
    requiredBackupField(file?.format === fullBackupFormat, "完整備份版本不支援");
    validatePortableBook(file.book);
    validateDialogueBook(file.dialogues);
    const book = {
        ...portableBook(file.book),
        growthBookVersion,
        voicePrefs: file.book.voicePrefs ?? {},
        accents: file.book.accents ?? {},
        active: file.book.active ?? file.book.order[0],
        dialogueBook: file.dialogues
    };
    const progressDropped = book.practice != null && !validPractice(book);
    if (progressDropped) delete book.practice;
    return {book, progressDropped};
}

function describeBackupChange(before, after) {
    const changes = (current, incoming, nameOf) => {
        const incomingIDs = new Set(incoming.map(entry => entry.id));
        return {before: current.length, after: incoming.length,
            removed: current.filter(entry => !incomingIDs.has(entry.id)).map(nameOf)};
    };
    return {
        scenes: changes(activeDialogueBook(before).scenes, activeDialogueBook(after).scenes, item => item.title),
        cards: changes(before.cards, after.cards, item => cardCaption(item) || item.id),
        scriptures: changes(before.scriptureShelf?.entries ?? [], after.scriptureShelf?.entries ?? [],
            item => scriptureTitle(item.path,item.variants[item.origin].span).title)
    };
}

async function replaceWithBackup(book) {
    stopPlayback();
    notice.replaceChildren();
    const previous = makeFullBackup(state);
    const historical = state.upgradeBackup;
    const replacement = {...book, restorePoint: previous, ...(historical ? {upgradeBackup: historical} : {})};
    await commitPhraseBook(replacement);
    language = state.active;
    showFavorites = state.favoritesOnly === true;
    showSearch = false;
    filter = "";
    cardID = null;
    detailPath = [];
    positions.clear();
    practiceSetup = null;
    practiceOpen = false;
    resetPracticeTurn();
    scriptureReading = !(state.scriptureShelf?.entries.length);
    clearScriptureLoad();
    scriptureOpenId = null;
    scriptureBrowsePath = null;
    scriptureCatalogPage = null;
    scriptureReaderBookmark = null;
    scriptureLanguagesOpen = false;
}

function previewFullRestore(file, fromRestorePoint = false) {
    const {book, progressDropped} = readFullBackup(file);
    const counts = describeBackupChange(state, book);
    const body = sheet(fromRestorePoint ? "預覽復原" : "預覽完整覆蓋");
    const apply = button(fromRestorePoint ? "復原這一份" : "確認完整覆蓋", "primary danger", async () => {
        if (body.dataset.committing) return;
        body.dataset.committing = "true";
        apply.disabled = cancel.disabled = true;
        status.textContent = "正在儲存…";
        try {
            await replaceWithBackup(book);
            delete body.dataset.committing;
            closeSheet();
            render();
            toast(fromRestorePoint ? "已復原" : "已完整覆蓋");
        } catch (error) {
            status.textContent = error.message ? "儲存失敗。 " + error.message : "儲存失敗，目前資料仍保留。";
        } finally {
            delete body.dataset.committing;
            apply.disabled = cancel.disabled = false;
        }
    });
    const cancel = button("取消", "text-button", closeSheet);
    const status = node("p", "error");
    status.setAttribute("role", "status");
    body.append(node("p", "hint", "確認後會取代目前的情境、句庫和練習資料，並建立復原點。"));
    const groups = [["情境", counts.scenes], ["句卡", counts.cards]];
    if (counts.scriptures.before || counts.scriptures.after) groups.push(["經文收藏", counts.scriptures]);
    for (const [label, change] of groups) {
        body.append(node("p", "backup-count", label + " " + change.before + " → " + change.after));
        if (!change.removed.length) continue;
        const list = node("ul", "backup-removed");
        for (const name of change.removed) list.append(node("li", "", name));
        const details = put(node("details","exchange-paste"), node("summary", "", "將移除 " + change.removed.length + " 個" + label), list);
        details.open = true;
        body.append(details);
    }
    if (progressDropped) body.append(node("p", "hint", "檔案中的練習回合已不存在，還原後需重新開始該情境。"));
    body.append(status, put(node("div", "form-actions", ""), cancel, apply));
}

function exportFullBackup() {
    const backup = makeFullBackup(state);
    const date = new Intl.DateTimeFormat("sv-SE").format(new Date());
    showGrowthJSON("全部匯出", "Growth-Full-Backup-" + date, backup,
        backup.dialogues.scenes.length + " 個情境，" + backup.book.cards.length + " 張句卡，包含練習進度和偏好。", true);
}

function dataManagement() {
    const body = sheet("資料管理");
    body.append(
        menuItem("全部匯出", exportFullBackup, false, "完整情境、句庫和練習資料"),
        menuItem("匯入與還原", phraseImport, false, "加入句卡，或覆蓋整套資料"),
        menuItem("匯出選取的句庫", exportPhraseSelection)
    );
    if (state.restorePoint) body.append(menuItem("復原上一次覆蓋", () => {
        try { previewFullRestore(state.restorePoint, true); }
        catch (error) { toast(error.message); }
    }));
    if (state.upgradeBackup) body.append(menuItem("升級前備份", showUpgradeBackup));
}
