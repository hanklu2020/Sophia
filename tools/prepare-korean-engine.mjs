// Run after npm install --no-save lindera-wasm-web-ko-dic@2.1.0.
// Copy only Korean WASM and its package glue, retaining any upstream notices.
import fs from "node:fs";
import path from "node:path";
const root="node_modules/lindera-wasm-web-ko-dic",out="language-assets/ko-engine-2.1.0";
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
if(pkg.version!=="2.1.0")throw Error("Unexpected Lindera version");
const files=fs.readdirSync(root),js=files.filter(f=>f.endsWith(".js")),wasm=files.filter(f=>f.endsWith(".wasm"));
if(js.length!==1||wasm.length!==1)throw Error("Unexpected WASM package layout");
fs.mkdirSync(out,{recursive:true});
for(const f of files.filter(f=>f===js[0]||f===wasm[0]||/^(license|notice|readme)/i.test(f))) fs.copyFileSync(path.join(root,f),path.join(out,f));
fs.writeFileSync(path.join(out,"engine.json"),JSON.stringify({js:js[0],wasm:wasm[0],version:pkg.version}));
