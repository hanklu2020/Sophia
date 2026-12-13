"use strict";

const baseLanguages = {
    es: {name: "西班牙語", native: "Español", locale: "es-MX"},
    en: {name: "英文", native: "English", locale: "en-US"},
    zh: {name: "中文", native: "中文", locale: "zh-TW"},
    ja: {name: "日文", native: "日本語", locale: "ja-JP"},
    ko: {name: "韓文", native: "한국어", locale: "ko-KR"}
};
const baseOrder = Object.keys(baseLanguages);

const samples = [
    {
        context: "問熟人今天幾點回家。",
        text: {zh:"你今天幾點回來？", ja:"今日は何時に帰ってくる？", ko:"오늘 몇 시에 돌아와?", en:"What time are you coming home today?", es:"¿A qué hora vuelves hoy?"},
        readings: [[0,2,"きょう"],[3,5,"なんじ"],[6,7,"かえ"]]
    },
    {
        context: "下班前向今天幫忙的同事道謝。",
        text: {zh:"今天辛苦了，謝謝你幫忙。", ja:"今日は助かりました。お疲れさまでした。", ko:"오늘 도와주셔서 감사해요.", en:"Thanks for your help today.", es:"Gracias por tu ayuda hoy."},
        readings: [[0,2,"きょう"],[3,4,"たす"],[11,12,"つか"]],
        notes: {en:"道謝時可以直接說感謝對方幫忙。You worked hard today 比較像是在評價工作表現。"}
    },
    {
        context: "改天再和朋友約見面。",
        text: {zh:"我們改天再約吧。", ja:"また今度会おうね。", ko:"우리 다음에 또 만나자.", en:"Let's get together another time.", es:"Nos vemos otro día."},
        readings: [[2,4,"こんど"],[4,5,"あ"]]
    },
    {
        context: "請對方把剛才的話再說一次。",
        text: {zh:"可以再說一次嗎？", ja:"もう一度言ってもらえますか？", ko:"다시 한번 말씀해 주시겠어요?", en:"Could you say that again?", es:"¿Lo puedes repetir?"}, 
        readings: [[2,4,"いちど"],[4,5,"い"]]
    },
    {
        context: "向店員詢問商品。",
        text: {zh:"這個有別的顏色嗎？", ja:"これ、ほかの色もありますか？", en:"Does this come in other colors?"},
        readings: [[6,7,"いろ"]]
    },
    {
        context: "只儲存日文。",
        text: {ja:"次の駅で降ります。"},
        readings: [[0,1,"つぎ"],[2,3,"えき"],[4,5,"お"]]
    }
];

function uniqueID() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 11);
}

function sampleReadings(sample) {
    return (sample.readings || []).map(([start,end,reading]) => ({start,end,reading}));
}

function makeVersion(language, text, options = {}) {
    return {id:uniqueID(), language, text, label:options.label || "", note:options.note || "",
        locale:options.locale || "", ruby:options.ruby || [],...(options.situation ? {situation:options.situation} : {})};
}

function sampleBook() {
    return {
        order:[...baseOrder], active:"zh", rubies:true, voicePrefs:{}, accents:{},
        cards:samples.map((sample, index) => ({
            id:"sample-" + index, context:sample.context, favorite:false, versions:
            Object.entries(sample.text).map(([language,value]) => makeVersion(language,value,{
                note:sample.notes?.[language], ruby:language === "ja" ? sampleReadings(sample) : []
            }))
        }))
    };
}
