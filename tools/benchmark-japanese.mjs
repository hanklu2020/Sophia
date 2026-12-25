import fs from "node:fs";
import kuromoji from "kuromoji";
import init,{TokenizerBuilder} from "lindera-wasm-web-ipadic";
const fixtures=[
 ["今日はよく晴れた。","今日","きょう"],["今日の仕事を始める。","今日","きょう"],
 ["明日、学校へ行く。","学校","がっこう"],["お父さんが帰ってきた。","帰っ","かえっ"],
 ["彼女は手を握っている。","握っ","にぎっ"],["特別な人に会う。","特別","とくべつ"],
 ["市場で魚を買う。","市場","いちば"],["株式市場が開く。","市場","しじょう"],
 ["一人で読んだ。","一人","ひとり"],["大人になった。","大人","おとな"],
 ["昨日の夕食はおいしい。","昨日","きのう"],["日本語を勉強する。","勉強","べんきょう"],
 ["生きることは大切だ。","生きる","いきる"],["立ち止まって考える。","立ち止まっ","たちどまっ"],
 ["子供が本を読んだ。","子供","こども"],["お兄さんが来た。","来","き"],
 ["明るい部屋で過ごす。","明るい","あかるい"],["食べ物を持ってきた。","食べ物","たべもの"],
 ["二日後に会う。","二日","ふつか"],["何をしていますか。","何","なに"]
];
const hira=s=>String(s||"").replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
let t=performance.now();
const k=await new Promise((resolve,reject)=>kuromoji.builder({dicPath:"node_modules/kuromoji/dict"}).build((e,v)=>e?reject(e):resolve(v)));
const kLoad=performance.now()-t;
t=performance.now();
await init({module_or_path:fs.readFileSync("node_modules/lindera-wasm-web-ipadic/lindera_wasm_bg.wasm")});
const b=new TokenizerBuilder();b.setDictionary("embedded://ipadic");const l=b.build();
const lLoad=performance.now()-t;
const results=[];
for(const [name,load,run] of [["Kuromoji 0.1.2",kLoad,s=>k.tokenize(s).map(t=>[t.surface_form,hira(t.reading)])],["Lindera 2.0.0",lLoad,s=>l.tokenize(s).map(t=>[t.surface,hira(t.reading)])]]){
 let correct=0;const failures=[];
 for(const [s,word,expect] of fixtures){const actual=run(s).find(x=>x[0]===word)?.[1];if(actual===expect)correct++;else failures.push([word,expect,actual]);}
 t=performance.now();for(let n=0;n<50;n++)for(const [s] of fixtures)run(s);
 results.push({name,initMs:Math.round(load),correct,total:fixtures.length,thousandShortSentencesMs:Math.round(performance.now()-t),failures});
}
console.log(JSON.stringify(results,null,2));
