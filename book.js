"use strict";

const growthBookVersion = 2;
const upgradeBackupKey = "growth-before-020";

function cleanRuby(list, text) {
    const valid = [];
    const splitsSurrogate = index => /[\uD800-\uDBFF]/.test(text[index - 1] || "") &&
        /[\uDC00-\uDFFF]/.test(text[index] || "");
    const candidates = Array.isArray(list) ? list.filter(mark => mark && typeof mark.reading === "string") : [];
    for (const mark of candidates.sort((a, b) => a.start - b.start)) {
        const {start, end, reading, manual} = mark;
        if (!reading.trim() || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 ||
            end > text.length || end <= start || start < (valid.at(-1)?.end || 0) ||
            splitsSurrogate(start) || splitsSurrogate(end)) continue;
        valid.push({start, end, reading, ...(manual ? {manual: true} : {})});
    }
    return valid;
}

function knownJapaneseReadings(text) {
    const marks = Array.from(text.matchAll(/もう一度/gu), match =>
        ({start: match.index + 2, end: match.index + 4, reading: "いちど"}));
    if (/^何(?:をしてる|してるの)[？?。]?$/u.test(text)) marks.unshift({start: 0, end: 1, reading: "なに"});
    return marks;
}

function fixedJapaneseReadings(text, ruby, fill = false) {
    let marks = cleanRuby(ruby, text);
    for (const correction of knownJapaneseReadings(text)) {
        const overlaps = mark => mark.start < correction.end && correction.start < mark.end;
        const existing = marks.filter(overlaps);
        if (existing.some(mark => mark.manual) || (!fill && !existing.length)) continue;
        marks = [...marks.filter(mark => !overlaps(mark)), correction];
    }
    return cleanRuby(marks, text);
}

function retainedManualRuby(previous, text) {
    if (!previous || previous.language !== "ja") return [];
    const old = previous.text;
    let prefix = 0;
    while (prefix < old.length && prefix < text.length && old[prefix] === text[prefix]) prefix++;
    let suffix = 0;
    while (suffix < old.length - prefix && suffix < text.length - prefix &&
        old[old.length - suffix - 1] === text[text.length - suffix - 1]) suffix++;
    const tail = old.length - suffix;
    const offset = text.length - old.length;
    return cleanRuby(previous.ruby, old).filter(mark => mark.manual).flatMap(mark => {
        if (mark.end < prefix) return [mark];
        if (mark.start > tail) return [{...mark, start: mark.start + offset, end: mark.end + offset}];
        return [];
    });
}

function preserveManualRuby(previous, text, fresh) {
    const manual = retainedManualRuby(previous, text);
    const automatic = fresh.filter(mark => !manual.some(other => mark.start < other.end && other.start < mark.end));
    return fixedJapaneseReadings(text, [...manual, ...automatic], true);
}

function speechTextFor(version) {
    if (version.language !== "ja") return version.text;
    const text = version.text;
    const overrides = knownJapaneseReadings(text);
    const marks = fixedJapaneseReadings(text, version.ruby, true).filter(mark =>
        mark.manual || overrides.some(item => item.start === mark.start && item.end === mark.end));
    let speech = text;
    for (const mark of marks.reverse()) speech = speech.slice(0, mark.start) + mark.reading + speech.slice(mark.end);
    return speech;
}

function validateGrowthBook(book) {
    if (!book || !Array.isArray(book.cards) || !Array.isArray(book.order) || !book.order.length ||
        book.cards.some(card => typeof card?.id !== "string" || !Array.isArray(card.versions) ||
            card.versions.some(version => typeof version?.id !== "string" ||
                typeof version.text !== "string" || typeof version.language !== "string")) ||
        (book.layout !== undefined && !Array.isArray(book.layout))) throw new Error("無法讀取原有句庫，請重試。");
}

function prepareGrowthBook(book) {
    validateGrowthBook(book);
    if (book.growthBookVersion === growthBookVersion) return book;
    if (book.growthBookVersion > growthBookVersion) throw new Error("這份存檔需要更新版本的 Growth。");
    const cards = book.cards.map(card => ({
        ...card, versions: card.versions.map(version => {
            if (version.language !== "ja" || !knownJapaneseReadings(version.text).length) return version;
            const ruby = fixedJapaneseReadings(version.text, version.ruby, true);
            return JSON.stringify(ruby) === JSON.stringify(version.ruby) ? version : {...version, ruby};
        })
    }));
    return {
        ...book,
        cards,
        layout: book.layout ?? cards.map(card => card.id),
        voicePrefs: book.voicePrefs ?? {},
        accents: book.accents ?? {},
        growthBookVersion,
        upgradeBackup: book.upgradeBackup ?? book
    };
}

function rememberedUpgradeBackup() {
    try {
        const saved = localStorage.getItem(upgradeBackupKey);
        return saved ? JSON.parse(saved) : null;
    } catch {
        return null;
    }
}

function rememberUpgradeBackup(book) {
    try {
        if (!localStorage.getItem(upgradeBackupKey)) localStorage.setItem(upgradeBackupKey, JSON.stringify(book));
    } catch {
        // The persisted migration also keeps a copy of the original book.
    }
}

function showUpgradeBackup() {
    const book = state.upgradeBackup ?? rememberedUpgradeBackup();
    if (!book) return;
    const body = sheet("升級前備份");
    const fileName = "Growth-Backup-Before-0.2.0.json";
    const text = JSON.stringify(book, null, 2);
    const field = node("textarea");
    field.value = text;
    field.readOnly = true;
    field.setAttribute("aria-label", "升級前完整存檔");
    const share = button("分享備份","primary", async () => {
        const file = new File([text], fileName, {type: "application/json"});
        try {
            await navigator.share({files: [file]});
        } catch (error) {
            if (error.name === "AbortError") return;
            field.focus();
            field.select();
        }
    });
    const copy = button("複製備份", "pill", async () => {
        try {
            await navigator.clipboard.writeText(text);
            toast("已複製備份");
        } catch {
            field.focus();
            field.select();
        }
    });
    body.append(node("p","hint","包含升級前的句庫、收藏、分組與設定。"), field,
        put(node("div","form-actions"),copy,share));
}

function restoreUpgradeBackup(backup) {
    const body = sheet("還原升級前備份");
    const apply = button("還原備份", "primary", async () => {
        apply.disabled = true;
        try {
            await commitPhraseBook(prepareGrowthBook(backup));
            closeSheet();
            language = state.order.includes(state.active) ? state.active : state.order[0];
            render();
        } catch (error) {
            apply.disabled = false;
            toast(error.message);
        }
    });
    body.append(node("p", "hint", "將以升級前的 " + (backup.cards?.length ?? 0) + " 張句卡、分組與設定還原。"),
        put(node("div", "form-actions"), button("取消", "text-button", closeSheet), apply));
}
