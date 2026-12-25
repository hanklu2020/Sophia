"use strict";

// WebKit can report an immediate end when speak follows cancel too closely.
const sophiaSpeech = (() => {
    const engine = window.speechSynthesis;
    const quietMs = 350;
    let active = null, cancelledAt = -Infinity, previousAudioType;
    // Ask iOS to treat reading as media playback, not ambient/system sound.
    // The OS still owns output routing; do not override a connected headset.
    function mediaSession(){
        try {
            const session=navigator.audioSession;
            if(session){
                if(previousAudioType===undefined)previousAudioType=session.type;
                session.type="playback";
            }
        }catch{}
    }
    function releaseSession(){
        try{if(previousAudioType!==undefined&&navigator.audioSession?.type==="playback")navigator.audioSession.type=previousAudioType;}catch{}
        previousAudioType=undefined;
    }
    const now = () => performance.now();
    const normalize = code => String(code || "").replaceAll("_","-").toLowerCase();
    const language = code => {
        const locale = normalize(code);
        return /^zh-(hk|mo)(-|$)/.test(locale) ? "yue" : locale.split("-")[0];
    };
    const available = () => engine ? engine.getVoices() : [];
    const effects = new Set("Albert BadNews Bahh Bells Boing Bubbles Cellos Deranged Fred GoodNews Hysterical Junior Kathy Organ Princess Ralph Trinoids Whisper Zarvox".split(" "));
    const uri = v => v.voiceURI || v.id || "";
    const localeOf = v => normalize(v.lang || v.code);
    const variant = v => {
        const match = /^com\.apple\.voice\.(premium|enhanced|compact|super-compact)\.([^.]+)\.(.+)$/i.exec(uri(v));
        return match && {rank:{"super-compact":1,compact:2,enhanced:3,premium:4}[match[1].toLowerCase()],key:normalize(match[2])+"|"+match[3].toLowerCase()};
    };
    const rank = v => variant(v)?.rank || 0;
    const effect = v => uri(v).startsWith("com.apple.speech.synthesis.voice.") && effects.has(uri(v).split(".").at(-1));
    function catalog(list,preferences={}) {
        const groups = new Map();
        for (const v of list) {
            if (effect(v)) continue;
            const key = variant(v)?.key || localeOf(v)+"|"+uri(v);
            const previous = groups.get(key);
            const selected = preferences[v.code || v.lang];
            if (!previous || uri(v)===selected || (uri(previous)!==selected && rank(v)>rank(previous))) groups.set(key,v);
        }
        return [...groups.values()];
    }
    const voices = () => available().map(v => ({id:v.voiceURI,code:v.lang.replaceAll("_","-"),name:v.name,label:v.name}));
    function listVoices() {
        if (!engine || available().length) return Promise.resolve(voices());
        return new Promise(resolve => {
            const done = () => {
                if (!available().length) return;
                finish();
            };
            const finish = () => {
                clearTimeout(timer);
                engine.removeEventListener("voiceschanged",done);
                resolve(voices());
            };
            const timer = setTimeout(finish,2500);
            engine.addEventListener("voiceschanged",done);
        });
    }
    function cancelEngine() {
        cancelledAt = now();
        engine.cancel();
    }
    function stop() {
        const previous = active;
        active = null;
        if (previous) {
            clearTimeout(previous.timer);
            previous.resolve(true);
            if (previous.submitted) cancelEngine();
            releaseSession();
        }
        return true;
    }
    function choose(code,voice) {
        const locale = normalize(code);
        const same = available().filter(v => language(v.lang) === language(code));
        const exact = same.filter(v => normalize(v.lang) === locale);
        const saved = same.find(v => v.voiceURI === voice);
        if (saved) return saved;
        const oldGroup = variant({id:voice})?.key;
        const ranked = list => catalog(list).sort((a,b)=>rank(b)-rank(a)||Number(b.default)-Number(a.default));
        const eligible = ranked(same);
        return (oldGroup && eligible.find(v=>variant(v)?.key===oldGroup)) ||
            ranked(exact)[0] || eligible[0] || exact[0] || same[0];
    }
    function play({code,text,voice,slow,token}) {
        if (!engine || typeof SpeechSynthesisUtterance !== "function")
            return Promise.reject(new Error("此瀏覽器不支援系統語音朗讀。"));
        stop();
        mediaSession(); // synchronous on the play button gesture
        return new Promise((resolve,reject) => {
            const run = {resolve,reject,timer:null,submitted:false,retried:false,utterance:null};
            active = run;
            function finish(error) {
                if (active !== run) return;
                active = null;
                clearTimeout(run.timer);
                releaseSession();
                if (error) reject(error);
                else {
                    resolve(true);
                    if (token != null) window.growthSpeechEnded?.(token,true);
                }
            }
            function waitIdle(deadline=now()+3000) {
                if (active !== run) return;
                const remaining = quietMs - (now()-cancelledAt);
                if (remaining > 0 || engine.speaking || engine.pending) {
                    if (now() >= deadline) { finish(new Error("語音引擎尚未停止，請稍後再試。")); return; }
                    run.timer = setTimeout(()=>waitIdle(deadline),Math.max(40,remaining));
                    return;
                }
                start();
            }
            function start() {
                if (active !== run) return;
                const selected = choose(code,voice);
                if (!selected) {
                    finish(new Error("找不到這個語言的系統聲音，請檢查 iPhone 語音設定。"));
                    return;
                }
                const u = new SpeechSynthesisUtterance(text);
                run.utterance = u;
                u.voice = selected;
                u.lang = selected.lang;
                u.rate = slow ? 0.50 : 1;
                u.volume = 1;
                let started = null;
                const current = () => active === run && run.utterance === u;
                function timeout(message) {
                    if (!current()) return;
                    finish(new Error(message));
                    cancelEngine();
                }
                run.timer = setTimeout(()=>timeout("語音未開始播放，請再試一次或更換系統聲音。"),12000);
                u.onstart = () => {
                    if (!current()) return;
                    started = now();
                    clearTimeout(run.timer);
                    run.timer = setTimeout(()=>timeout("朗讀逾時，請再試一次。"),Math.max(60000,Math.min(300000,text.length*1000)));
                };
                u.onend = () => {
                    if (!current()) return;
                    if (started === null || now()-started < 40) {
                        clearTimeout(run.timer);
                        run.submitted = false;
                        run.utterance = null;
                        if (run.retried) {
                            finish(new Error("語音異常結束，請再按一次播放或更換聲音。"));
                            return;
                        }
                        run.retried = true;
                        cancelledAt = now(); // quiet period without another cancel
                        waitIdle();
                        return;
                    }
                    finish();
                };
                u.onerror = event => {
                    if (current()) finish(new Error("無法播放語音（" + (event.error || "未知錯誤") + "）。"));
                };
                try { run.submitted = true; if(engine.paused)engine.resume(); engine.speak(u); }
                catch(error) { finish(error); }
            }
            // Keep the normal path synchronous with the user's tap.
            if (available().length) waitIdle();
            else listVoices().then(()=>{if(active===run)waitIdle();},finish);
        });
    }
    return {voices,listVoices,play,stop,catalog};
})();
window.addEventListener("pagehide",()=>sophiaSpeech.stop());
document.addEventListener("visibilitychange",()=>{if(document.hidden)sophiaSpeech.stop();});

