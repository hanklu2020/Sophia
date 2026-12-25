import importlib.util, pathlib, tempfile, json, gzip
spec=importlib.util.spec_from_file_location("build","tools/build-multilingual-assets.py")
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
with tempfile.TemporaryDirectory() as tmp:
    root=pathlib.Path(tmp);es=root/"es.jsonl";ko=root/"ko.xml"
    # Synthetic unit-test fixtures only, never production assets.
    es.write_text("\n".join(json.dumps(x) for x in [
        {"lang_code":"es","word":"hablar","pos":"verb","senses":[{"glosses":["to speak"]}],"forms":[{"form":"hablábamos"}]},
        {"lang_code":"es","word":"fui","senses":[{"form_of":[{"word":"ser"},{"word":"ir"}]}]},
        {"lang_code":"en","word":"hello","senses":[{"glosses":["greeting"]}]},
        {"lang_code":"zh","word":"你好","senses":[{"glosses":["hello"]}]}
    ]))
    ko.write_text('<LexicalResource><Lexicon><LexicalEntry att="id" val="1"><feat att="partOfSpeech" val="동사"/><Lemma><feat att="writtenForm" val="먹다"/></Lemma><WordForm><feat att="writtenForm" val="먹어요"/></WordForm><Sense><Equivalent><feat att="language" val="영어"/><feat att="lemma" val="eat"/></Equivalent></Sense></LexicalEntry></Lexicon></LexicalResource>')
    for lang,path in [("es",es),("ko",ko)]:
        b.build(lang,[path],root/lang,minimum=1)
        data={}
        for f in (root/lang).glob("*.gz"):data.update(json.loads(gzip.decompress(f.read_bytes())))
        assert "hello" not in data and "你好" not in data
        if lang=="es":
            assert data["hablábamos"]==[{"lemma":"hablar"}]
            assert {x["lemma"] for x in data["fui"]}=={"ser","ir"}
        else:assert data["먹어요"]==[{"lemma":"먹다"}] and data["먹다"][0]["gloss"]==["eat"] and data["먹다"][0]["url"].endswith("ParaWordNo=1")
print("PASS source filtering, form index, official XML export shape, compressed shards")
