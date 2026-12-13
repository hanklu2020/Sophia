"use strict";

// Preserve the existing native bridge's voice and token contract.
const sophiaSpeech = (() => {
    const engine = window.speechSynthesis;
    let active = null;
    const normalize = code => String(code || "").replaceAll("_","-").toLowerCase();
    const language = code => {
        const locale = normalize(code);
        return /^zh-(hk|mo)(-|$)/.test(locale) ? "yue" : locale.split("-")[0];
    };
    function available() { return engine ? engine.getVoices() : []; }
    function voices() {
        return available().map(v => ({id:v.voiceURI,code:v.lang.replaceAll("_","-"),name:v.name,label:v.name}));
    }
    function listVoices() {
        if (!engine || available().length) return Promise.resolve(voices());
        return new Promise(resolve => {
            const done = () => { clearTimeout(timer); engine.removeEventListener("voiceschanged",done); resolve(voices()); };
            const timer = setTimeout(done,1000);
            engine.addEventListener("voiceschanged",done,{once:true});
        });
    }
    function stop() {
        const previous = active;
        active = null;
        if (previous) {
            clearTimeout(previous.timer);
            previous.resolve(true);
        }
        if (previous) engine?.cancel();
        return true;
    }
    function play({code,text,voice,slow,token}) {
        if (!engine || typeof SpeechSynthesisUtterance !== "function")
            return Promise.reject(new Error("此瀏覽器不支援系統語音朗讀。"));
        stop();
        const locale = normalize(code);
        const list = available();
        const sameLanguage = list.filter(v => language(v.lang) === language(code));
        const exact = sameLanguage.filter(v => normalize(v.lang) === locale);
        const selected = sameLanguage.find(v => v.voiceURI === voice) ||
            exact.find(v => v.default) || exact[0] ||
            sameLanguage.find(v => v.default) || sameLanguage[0];
        if (list.length && !selected)
            return Promise.reject(new Error("找不到這個語言的系統聲音，請檢查 iPhone 語音設定。"));
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = selected?.lang || code;
        if (selected) utterance.voice = selected;
        utterance.rate = slow ? 0.65 : 1;
        return new Promise((resolve,reject) => {
            const run = {utterance,resolve,reject,timer:null};
            active = run;
            function finish(error) {
                if (active !== run) return;
                active = null;
                clearTimeout(run.timer);
                if (error) reject(error);
                else {
                    resolve(true);
                    if (token != null) window.growthSpeechEnded?.(token,true);
                }
            }
            run.timer = setTimeout(() => {
                finish(new Error("語音未開始播放，請再試一次或更換系統聲音。"));
                engine.cancel();
            },12000);
            utterance.onstart = () => {
                if (active !== run) return;
                clearTimeout(run.timer);
                run.timer = setTimeout(() => {
                    finish(new Error("朗讀逾時，請再試一次。"));
                    engine.cancel();
                },Math.max(60000,Math.min(300000,text.length*1000)));
            };
            utterance.onend = () => finish();
            utterance.onerror = event => finish(new Error("無法播放語音（" + (event.error || "未知錯誤") + "）。"));
            try { engine.speak(utterance); }
            catch (error) { finish(error); }
        });
    }
    return {voices,listVoices,play,stop};
})();
window.addEventListener("pagehide",()=>sophiaSpeech.stop());
document.addEventListener("visibilitychange",()=>{if(document.hidden)sophiaSpeech.stop();});
