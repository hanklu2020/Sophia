"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const context=vm.createContext({assert,console});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../core-lexicon.js"),"utf8"),context);
vm.runInContext(`
assert.equal(core100.length,100);
assert.equal(new Set(core100.map(e=>e.id)).size,100);
assert.equal(coreEN.length,50); assert.equal(coreKO.length,50); assert.equal(coreJAType.length,50);
assert.equal(coreOrder.join(","),"es,en,zh,ja,ko");
for (const group of Array.from({length:10},(_,i)=>i)) assert.equal(core100.filter(e=>e.group===group).length,10);
for (const entry of core100) for(const lang of coreOrder) assert.ok(entry.terms[lang]);
function hits(lang,text,form,expected) {
    const found=coreFind(text,lang).find(h=>h.form===form);
    assert.ok(found,lang+": "+form+" missing: "+text);
    assert.equal(found.candidates.join(","),expected);
    assert.equal(text.slice(found.start,found.end),form);
}
hits("en","I went to work yesterday.","went","core-007");
hits("en","She has already done it.","done","core-006");
hits("en","When will you go?","When","core-093");
hits("en","When I came, they left.","When","core-076");
hits("en","I know that you came.","that","core-080");
hits("en","I saw the tree.","saw","core-048");
hits("es","Ayer fui a trabajar.","fui","core-007");
hits("es","Hice una lista.","Hice","core-005");
hits("es","Hice la tarea.","Hice","core-006");
hits("es","Hice algo.","Hice","core-005,core-006");
hits("es","¿Cuándo llegaste?","Cuándo","core-093");
hits("ja","昨日は仕事に行きました。","行きました","core-007");
hits("ja","彼は本を見ました。","見ました","core-038,core-048");
hits("ja","明日来ない。","来ない","core-008");
hits("ko","어제 학교에 갔습니다.","갔습니다","core-007");
hits("ko","오늘 일했어요.","일했어요","core-050");
hits("ko","봤어요.","봤어요","core-038,core-048");
hits("ko","먹으면서 걸어요.","면서","core-078");
hits("ko","맛있다고 했어요.","다고","core-080");
hits("zh","我昨天去了學校。","去了","core-007");
hits("zh","我看見他了。","看見","core-048");
hits("zh","今天我去工作。","去","core-007");
assert.equal(coreFind("target together runway artwork","en").length,0);
assert.equal(coreFind("tomate embargo","es").length,0);
assert.equal(coreFind("会社","ja").length,0);
assert.equal(coreFind("사과","ko").length,0);
assert.equal(coreFind("中國","zh").length,0);
for (const lang of coreOrder) {
    const forms=coreForms.get(lang);
    assert.ok(forms.size>100);
    for(const candidates of forms.values()) for(const e of candidates) assert.ok(core100.includes(e));
}
console.log("PASS: 100 stable entries, 10 groups, five-language order, 22 morphology/context examples, five substring negatives.");
`,context);
