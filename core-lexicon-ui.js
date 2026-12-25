"use strict";
// One reusable sheet flow: overview -> group -> word, or contextual word from reading.
let coreLanguageIndex=0;
let coreGroupIndex=0;
let coreReturnFocus=null;
const coreLocalizedGroups={
    es:["Verbos básicos","Acciones y objetos","Estados y cambios","Movimiento y acción","Verbos cotidianos","Pronombres","Tiempo","Conectores","Preposiciones","Preguntas y demostrativos"],
    en:["Core verbs","Object actions","States and changes","Actions","Daily verbs","Pronouns","Time","Connectors","Position and relation","Questions and demonstratives"],
    zh:coreGroupNames,
    ja:["基本動詞","操作動詞","状態・変化","行動","日常動詞","人称代名詞","時間","接続表現","位置・関係","疑問・指示"],
    ko:["기본 동사","조작 동사","상태와 변화","행동","일상 동사","인칭 대명사","시간","연결 표현","위치와 관계","의문과 지시"]
};
const coreEntryById=new Map(core100.map(e=>[e.id,e]));
function coreRememberFocus(element) {
    coreReturnFocus=element instanceof HTMLElement?element:document.activeElement;
}
function coreRestoreFocus() {
    const target=coreReturnFocus;
    coreReturnFocus=null;
    if(target?.isConnected) target.focus({preventScroll:true});
}
function coreApplyMarkPreference(scope=app) {
    const on=state?.coreWordMarks!==false;
    app.classList.toggle("core-marks-off",!on);
    for(const link of scope.querySelectorAll(".core-word-link")) {
        link.tabIndex=on?0:-1;
        if(on) {
            link.removeAttribute("aria-disabled");
            link.setAttribute("aria-label","核心詞彙："+link.dataset.coreForm);
        } else {
            link.setAttribute("aria-disabled","true");
            link.removeAttribute("aria-label");
        }
    }
}
function coreMountLauncher() {
    const head=app.querySelector(".top-actions,.detail-actions,.practice-head");
    if(!head||head.querySelector(".core-launch")) return;
    const launch=button("100","icon core-launch",()=>{
        coreRememberFocus(launch);
        coreShowOverview();
    },"核心詞彙 100");
    if(head.matches(".practice-head")) head.append(launch);
    else head.prepend(launch);
}
function coreSheet(title,mode,back) {
    const body=sheet(title), dialog=body.parentElement, header=dialog.querySelector(".sheet-header");
    dialog.classList.add("core-sheet","core-"+mode);
    if(back) header.prepend(button("‹","icon core-back",back,"返回"));
    body.classList.add("core-body");
    return {body,dialog,header};
}
function coreLabel(lang) {return baseLanguages[lang]?.native||lang;}
function coreCell(entry,lang) {
    const cell=node("span","core-cell");
    cell.lang=baseLanguages[lang].locale;
    const term=entry.terms[lang];
    const compact=Array.from(term).length>=(lang==="es"||lang==="en"?9:5);
    cell.append(node("span","core-term"+(compact?" core-term-long":""),term));
    if(lang==="ja"&&entry.kana) cell.append(node("small","core-kana",entry.kana));
    return cell;
}
function coreNav(title,previous,next,prevDisabled,nextDisabled) {
    const back=button("‹","icon",previous,"上一頁");
    const forward=button("›","icon",next,"下一頁");
    back.disabled=prevDisabled;forward.disabled=nextDisabled;
    const titleNode=node("strong","",title);
    return put(node("nav","core-nav"),back,titleNode,forward);
}
function coreHorizontal(surface,next) {
    addSwipe(surface,(x,y)=>{
        if(Math.abs(x)<48||Math.abs(x)<Math.abs(y)*1.45)return;
        suppressClick=performance.now()+260;
        next(x<0?1:-1);
    });
}
function coreShowOverview() {
    const {body,dialog}=coreSheet("核心詞彙 · 100","overview");
    const lang=coreOrder[coreLanguageIndex];
    function select(delta) {
        const to=coreLanguageIndex+delta;
        if(to<0||to>=coreOrder.length)return;
        coreLanguageIndex=to;coreShowOverview();
    }
    body.append(coreNav(coreLabel(lang),()=>select(-1),()=>select(1),coreLanguageIndex===0,coreLanguageIndex===4));
    const languages=node("nav","core-language-tabs");
    languages.setAttribute("aria-label","切換核心詞彙語言");
    for(const [i,id] of coreOrder.entries()){
        const tab=button(["ES","EN","中","日","한"][i],"",()=>{coreLanguageIndex=i;coreShowOverview();},coreLabel(id));
        tab.setAttribute("aria-pressed",String(id===lang));languages.append(tab);
    }
    body.append(languages);
    const grid=node("div","core-overview-grid");
    for(let group=0;group<10;group++){
        const entries=core100.slice(group*10,group*10+10);
        const panel=button("","core-overview-group",()=>{coreGroupIndex=group;coreShowGroup();},coreGroupNames[group]+"，10 詞："+entries.map(e=>e.terms[lang]).join("、"));
        panel.append(node("span","core-category",coreLocalizedGroups[lang][group]));
        const cells=node("span","core-cells");
        for(const entry of entries)cells.append(coreCell(entry,lang));
        panel.append(cells);grid.append(panel);
    }
    body.append(grid);
    const toggle=button("","core-mark-toggle",()=>{
        state.coreWordMarks=state.coreWordMarks===false;
        coreApplyMarkPreference();save();
        refresh();
    });
    function refresh(){
        const on=state.coreWordMarks!==false;
        toggle.textContent="閱讀詞彙標記："+(on?"開啟":"關閉");
        toggle.setAttribute("aria-pressed",String(on));
    }
    refresh();
    body.append(toggle);
    coreHorizontal(dialog,select);
}
function coreShowGroup() {
    const {body,dialog}=coreSheet(coreGroupNames[coreGroupIndex],"group",coreShowOverview);
    function select(delta) {
        const to=coreGroupIndex+delta;
        if(to<0||to>9)return;
        coreGroupIndex=to;coreShowGroup();
    }
    body.append(coreNav((coreGroupIndex+1)+" / 10",()=>select(-1),()=>select(1),coreGroupIndex===0,coreGroupIndex===9));
    const grid=node("div","core-compare-grid");
    for(const lang of coreOrder) {
        const group=node("section","core-compare-group");
        group.append(node("h3","core-category",coreLabel(lang)));
        const words=node("div","core-cells");
        for(const entry of core100.slice(coreGroupIndex*10,coreGroupIndex*10+10)) {
            const cell=button("","core-compare-word",()=>coreShowCard(entry,lang,null,coreShowGroup),
                entry.terms[lang]+"，"+coreLabel(lang));
            cell.append(coreCell(entry,lang));words.append(cell);
        }
        group.append(words);grid.append(group);
    }
    body.append(grid);
    coreHorizontal(dialog,select);
}
function coreFormDetails(entry,lang,open) {
    const detail=node("details","core-forms");
    detail.open=open;
    detail.append(node("summary","",coreLabel(lang)+" · 常見詞形"));
    const forms=coreSetForms.get(lang).get(entry.id)||[];
    const list=node("div","core-form-chips");
    for(const value of forms) {
        if(coreNorm(lang,value)===coreNorm(lang,entry.terms[lang]))continue;
        const chip=node("span","",value);chip.lang=baseLanguages[lang].locale;list.append(chip);
    }
    detail.append(list.children.length?list:node("p","hint","未列其他詞形。"));
    return detail;
}
function coreExpandable(dialog,header) {
    const expand=button("⌃","icon core-expand",()=>set(!dialog.classList.contains("core-expanded")),"展開完整字卡");
    function set(expanded) {
        dialog.classList.toggle("core-expanded",expanded);
        expand.textContent=expanded?"⌄":"⌃";
        expand.setAttribute("aria-expanded",String(expanded));
        expand.setAttribute("aria-label",expanded?"收合字卡":"展開完整字卡");
    }
    expand.setAttribute("aria-expanded","false");
    header.insertBefore(expand,header.lastElementChild);
    let pos;
    header.addEventListener("touchstart",event=>{const t=event.touches[0];pos=event.touches.length===1?{x:t.clientX,y:t.clientY}:null;},{passive:true});
    header.addEventListener("touchcancel",()=>{pos=null;},{passive:true});
    header.addEventListener("touchend",event=>{
        const t=event.changedTouches[0];
        if(!pos||!t)return;
        const dx=t.clientX-pos.x,dy=t.clientY-pos.y;pos=null;
        if(Math.abs(dy)>35&&Math.abs(dy)>Math.abs(dx)*1.3) {
            suppressClick=performance.now()+260;set(dy<0);
        }
    },{passive:true});
}
function coreShowCard(entry,lang,occurrence,back) {
    const {body,dialog,header}=coreSheet(entry.terms.zh,"card",back);
    coreExpandable(dialog,header);
    if(occurrence){
        const shown=node("p","core-occurrence",occurrence.form+" → "+entry.terms[lang]);
        shown.lang=baseLanguages[lang].locale;body.append(shown);
        if(occurrence.uncertain)body.append(put(node("div","core-uncertainty"),
            node("p","hint",lang==="es"&&/^(fui|fuiste|fue|fuimos|fuisteis|fueron)$/i.test(occurrence.form)?"此形式也可能來自 ser（是），請核對本句語意。":"這個詞形也可能有其他詞義，請核對本句的語意。"),
            button("並非此詞義","text-button",back||closeSheet)));
    }
    const rows=node("div","core-card-languages");
    for(const id of coreOrder){
        const row=node("div","core-card-row");
        if(id===lang)row.classList.add("core-current-language");
        row.append(node("span","core-card-label",coreLabel(id)),coreCell(entry,id));
        rows.append(row);
    }
    body.append(rows);
    body.append(coreFormDetails(entry,lang,true));
    for(const id of coreOrder)if(id!==lang)body.append(coreFormDetails(entry,id,false));
}
function coreOpenOccurrence(lang,hit,source) {
    coreRememberFocus(source);
    const entries=hit.candidates.map(id=>coreEntryById.get(id)).filter(Boolean);
    if(!entries.length)return;
    // For multiple plausible concepts, ask before showing a card. Single uncertain concepts carry a clear warning.
    if(entries.length===1){coreShowCard(entries[0],lang,hit,null);return;}
    function choose(){
        const {body,dialog,header}=coreSheet("選擇詞義","card");
        coreExpandable(dialog,header);
        body.append(node("p","core-occurrence",hit.form),node("p","hint","這個詞形可能對應多個核心概念。請按本句語意選擇。"));
        for(const entry of entries)body.append(menuItem(entry.terms.zh+" · "+entry.terms[lang],()=>coreShowCard(entry,lang,hit,choose)));
        body.append(menuItem("本句不是以上意思",closeSheet));
    }
    choose();
}
// Compose spans against the original string, never rewriting a sentence, verse, or ruby annotation.
function coreRenderSentence(parent,version,showRuby,markCore,analysis=null) {
    const text=version.text;
    const source=version.language==="ja"?fixedJapaneseReadings(text,version.ruby):[];
    // Preserve source and manual readings, and never split original ruby across controls.
    const overlap=(hit,mark)=>(hit.start>mark.start&&hit.start<mark.end)||(hit.end>mark.start&&hit.end<mark.end);
    const core=markCore?coreFind(text,version.language).filter(hit=>!showRuby||!source.some(mark=>overlap(hit,mark))):[];
    const auto=analysis?analysis.ruby.filter(mark=>!core.some(hit=>overlap(hit,mark))):[];
    const ruby=showRuby&&version.language==="ja"?japaneseRuby(text,source,auto):[];
    parent.classList.toggle("with-ruby",Boolean(ruby.length));
    const intersects=(a,b)=>a.start<b.end&&b.start<a.end;
    const candidates=version.language==="ja"?(analysis?.tokens||[]).filter(japaneseEligible):multilingualTokens(text,version.language);
    const general=markCore?candidates.filter(t=>!core.some(h=>intersects(h,t))&&!ruby.some(m=>overlap(t,m))):[];
    const hits=[...core.map(h=>({...h,core:true})),...general].sort((a,b)=>a.start-b.start);
    function appendRange(target,start,end){
        let cursor=start;
        for(const mark of ruby){
            if(mark.start<start||mark.end>end)continue;
            target.append(document.createTextNode(text.slice(cursor,mark.start)),
                put(node("ruby"),document.createTextNode(text.slice(mark.start,mark.end)),node("rt","",mark.reading)));
            cursor=mark.end;
        }
        target.append(document.createTextNode(text.slice(cursor,end)));
    }
    let cursor=0;
    for(const hit of hits){
        appendRange(parent,cursor,hit.start);
        const link=node("button",hit.core?"core-word-link":"japanese-word-link");link.type="button";
        if(hit.core){
            link.dataset.coreForm=hit.form;
            link.setAttribute("aria-label","核心詞彙："+hit.form);
        }else link.setAttribute("aria-label","查詢詞彙："+hit.surface);
        appendRange(link,hit.start,hit.end);
        link.addEventListener("click",event=>{
            event.stopPropagation();
            if(performance.now()<suppressClick)return;
            if(hit.core){if(state?.coreWordMarks!==false)coreOpenOccurrence(version.language,hit,link);}
            else if(version.language==="ja")japaneseOpenWord(hit,link);
            else multilingualOpenWord(version.language,hit,link);
        });
        parent.append(link);cursor=hit.end;
    }
    appendRange(parent,cursor,text.length);
    return parent;
}

