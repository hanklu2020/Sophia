#!/usr/bin/env python3
"""Build only Spanish and Korean lookup assets, never English/Chinese headwords.
Inputs: Kaikki English-edition raw JSONL[.gz]; official KRDict XML exports
with English and/or Chinese equivalents (unzip into a local folder).
No network at runtime, no media or example sentences copied.
"""
import argparse, collections, gzip, hashlib, json, pathlib, sqlite3, tempfile, unicodedata, urllib.parse
import xml.etree.ElementTree as ET

CONFIG = {
    "es": ("English Wiktionary via Kaikki", "CC BY-SA 4.0", 30000),
    "ko": ("National Institute of Korean Language / Korean Basic Dictionary", "CC BY-SA 2.0 KR", 15000),
}
def norm(s):
    return unicodedata.normalize("NFC", s).lower().strip()
def packed(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
def keyhash(key):
    h = 0
    raw = key.encode("utf-16-le")
    for i in range(0, len(raw), 2):
        h = (h * 31 + int.from_bytes(raw[i:i+2], "little")) & 0xffffffff
    return h % 64
def add(db, word, entry):
    key = norm(word)
    if key and len(key) <= 200:
        db.execute("INSERT OR IGNORE INTO data VALUES(?,?,?)", (keyhash(key), key, packed(entry)))
def spanish(db, path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as source:
        for line in source:
            d = json.loads(line)
            if d.get("lang_code") != "es" or not d.get("word"):
                continue
            lemma = norm(d["word"])
            gloss = []
            for sense in d.get("senses", []):
                if sense.get("form_of"):
                    for f in sense["form_of"]:
                        if f.get("word"):
                            add(db, lemma, {"lemma":norm(f["word"])})
                elif "form-of" not in sense.get("tags", []):
                    gloss.extend(x for x in sense.get("glosses", []) if isinstance(x, str) and x.strip())
            if not gloss:
                continue
            add(db, lemma, {"lemma":lemma,"pos":d.get("pos",""),"gloss":list(dict.fromkeys(gloss)),
                "url":"https://en.wiktionary.org/wiki/"+urllib.parse.quote(d["word"],safe="")+"#Spanish"})
            for f in d.get("forms",[]):
                if f.get("form") and isinstance(f["form"],str) and not set(f.get("tags",[])) & {"romanization","table-tags","class"}:
                    if norm(f["form"]) != lemma:
                        add(db,f["form"],{"lemma":lemma})
def feats(parent):
    return {f.get("att"):f.get("val","") for f in parent.findall("feat")}
def korean(db, paths):
    for path in paths:
        for _, e in ET.iterparse(path, events=("end",)):
            if e.tag != "LexicalEntry":
                continue
            lemma_el=e.find("Lemma")
            if lemma_el is None:
                e.clear();continue
            lemma=norm(feats(lemma_el).get("writtenForm",""))
            ident=e.get("id") or (e.get("val","") if e.get("att")=="id" else "")
            gloss=[]
            for sense in e.findall("Sense"):
                for eq in sense.findall("Equivalent"):
                    f=feats(eq)
                    if f.get("language","").lower() not in {"영어","중국어","english","chinese","en","zh"}:
                        continue
                    parts=[f.get("lemma",""),f.get("definition","")]
                    text=" — ".join(x for x in parts if x)
                    if text:gloss.append(text)
            if lemma and gloss and ident.isdigit():
                add(db,lemma,{"lemma":lemma,"pos":feats(e).get("partOfSpeech",""),"gloss":list(dict.fromkeys(gloss)),
                              "url":"https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo="+ident})
                for form in e.findall("WordForm"):
                    for el in [form,*form.findall("FormRepresentation")]:
                        word=feats(el).get("writtenForm","")
                        if word and norm(word)!=lemma:
                            add(db,word,{"lemma":lemma})
            e.clear()
def build(lang,inputs,out,minimum=None):
    source,license,threshold=CONFIG[lang]
    with tempfile.TemporaryDirectory() as tmp:
        db=sqlite3.connect(pathlib.Path(tmp)/"index.db")
        db.execute("CREATE TABLE data(shard INTEGER,key TEXT,entry TEXT,PRIMARY KEY(shard,key,entry)) WITHOUT ROWID")
        if lang=="es":spanish(db,inputs[0])
        else:korean(db,inputs)
        db.commit()
        keys=db.execute("SELECT COUNT(*) FROM (SELECT DISTINCT key FROM data)").fetchone()[0]
        lemmas=db.execute("SELECT COUNT(*) FROM (SELECT DISTINCT key FROM data WHERE json_type(entry,'$.gloss')='array')").fetchone()[0]
        if keys<(minimum if minimum is not None else threshold) or lemmas<(minimum if minimum is not None else threshold)//2:
            raise SystemExit(f"{lang}: only {keys} keys/{lemmas} headwords; refuse incomplete dictionary")
        out.mkdir(parents=True,exist_ok=True)
        files=[]
        for n in range(64):
            entries=collections.defaultdict(list)
            for key,entry in db.execute("SELECT key,entry FROM data WHERE shard=? ORDER BY key,entry",(n,)):
                entries[key].append(json.loads(entry))
            blob=gzip.compress(packed(entries).encode(),mtime=0)
            if len(blob)>8000000:raise SystemExit("Shard exceeds client limit")
            name=f"{n:02}.json.gz";(out/name).write_bytes(blob)
            files.append({"name":name,"bytes":len(blob),"sha256":hashlib.sha256(blob).hexdigest()})
        hashes=[]
        for path in inputs:
            with path.open("rb") as f: hashes.append({"file":path.name,"sha256":hashlib.file_digest(f,"sha256").hexdigest()})
        manifest={"lang":lang,"source":source,"license":license,"keys":keys,"headwords":lemmas,"inputs":hashes,"files":files}
        (out/"manifest.json").write_text(packed(manifest),encoding="utf-8")
        (out/"NOTICE.txt").write_text(
            ("Wiktionary contributors, extracted by Wiktextract/Kaikki. https://en.wiktionary.org/wiki/Wiktionary:Copyrights\n"
             "https://kaikki.org/dictionary/Spanish/\nCC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/\n"
             if lang=="es" else
             "National Institute of Korean Language, Korean Basic Dictionary. https://krdict.korean.go.kr/\n"
             "CC BY-SA 2.0 KR: https://creativecommons.org/licenses/by-sa/2.0/kr/\n")
            +"Modified: extracted headwords, meanings, forms and source links; indexed and compressed. Original sources are linked per entry. No multimedia.\n",encoding="utf-8")
        print(lang,keys,"lookup keys,",lemmas,"headwords,",sum(f["bytes"] for f in files),"compressed bytes")
        db.close()
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("lang",choices=CONFIG);p.add_argument("inputs",nargs="+",type=pathlib.Path)
    p.add_argument("--output",type=pathlib.Path,default=pathlib.Path("language-assets"))
    a=p.parse_args();build(a.lang,a.inputs,a.output/a.lang)
