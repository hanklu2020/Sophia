// Pin the official maintained browser package and matching Korean dictionary release.
import fs from "node:fs";
import path from "node:path";
const root="node_modules/lindera-wasm",out="language-assets/ko-engine-6.0.0",version="6.0.0";
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
if(pkg.version!==version)throw Error("Unexpected Lindera version");
const files=fs.readdirSync(root),js=files.filter(f=>/^lindera_wasm\.js$/.test(f)),wasm=files.filter(f=>f.endsWith(".wasm"));
if(js.length!==1||wasm.length!==1)throw Error("Unexpected WASM package layout: "+files.join(","));
fs.mkdirSync(out,{recursive:true});
for(const f of files.filter(f=>f===js[0]||f===wasm[0]||/^(license|notice|readme)/i.test(f))) fs.copyFileSync(path.join(root,f),path.join(out,f));
const dictRoot=process.argv[2];if(!dictRoot)throw Error("Missing official ko-dic release path");
function walk(root){return fs.readdirSync(root,{withFileTypes:true}).flatMap(d=>d.isDirectory()?walk(path.join(root,d.name)):[path.join(root,d.name)]);}
const dict=walk(dictRoot);
const names=["metadata.json","dict.trie","dict.valsidx","dict.vals","dict.wordsidx","dict.words","matrix.mtx","char_def.bin","unk.bin"];
console.log("Korean archive:",dict.map(x=>path.basename(x)));
for(const name of names){const found=dict.filter(f=>path.basename(f)===name);if(found.length!==1)throw Error("Missing or ambiguous dictionary file "+name);fs.copyFileSync(found[0],path.join(out,name));}
for(const f of dict.filter(f=>/^(license|notice|copying)/i.test(path.basename(f))))fs.copyFileSync(f,path.join(out,"ko-dic-"+path.basename(f)));
fs.writeFileSync(path.join(out,"engine.json"),JSON.stringify({js:js[0],wasm:wasm[0],version,files:names}));
