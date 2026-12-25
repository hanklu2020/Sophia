"""Build licensed, same-origin offline assets from pinned Kuromoji and official JMdict_e."""
import gzip, hashlib, json, shutil, sys, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'japanese-assets'
KURO=ASSETS/'kuromoji-0.1.2'
JMD=ASSETS/'jmdict'
SOURCE='https://www.edrdg.org/pub/Nihongo/JMdict_e.gz'
SHARDS=64

def hash_key(key):
    h=0
    # JS hashes UTF-16 code units (including rare supplementary-plane kanji).
    units=key.encode('utf-16-le')
    for i in range(0,len(units),2):
        h=(h*31+int.from_bytes(units[i:i+2],'little')) & 0xffffffff
    return h % SHARDS

def build(source):
    KURO.mkdir(parents=True,exist_ok=True)
    package=ROOT/'node_modules/kuromoji'
    assert json.loads((package/'package.json').read_text())['version']=='0.1.2'
    shutil.copyfile(package/'build/kuromoji.js',KURO/'kuromoji.js')
    shutil.copytree(package/'dict',KURO/'dict',dirs_exist_ok=True)
    for p in ('LICENSE-2.0.txt','NOTICE.md'):
        shutil.copyfile(package/p,KURO/p)
    JMD.mkdir(parents=True,exist_ok=True)
    shards=[{} for _ in range(SHARDS)]
    with gzip.open(source,'rb') as f:
        for _,e in ET.iterparse(f,events=('end',)):
            if e.tag!='entry': continue
            kanji=[k.findtext('keb') for k in e.findall('k_ele')]
            reading=[(r.findtext('reb'),[x.text for x in r.findall('re_restr')],r.find('re_nokanji') is not None) for r in e.findall('r_ele')]
            senses=[]; pos=[]
            for s in e.findall('sense'):
                p=[x.text for x in s.findall('pos')]
                if p: pos=p
                gloss=[g.text for g in s.findall('gloss') if g.text and g.get('{http://www.w3.org/XML/1998/namespace}lang','eng')=='eng']
                if gloss: senses.append([pos,gloss,[x.text for x in s.findall('stagk')],[x.text for x in s.findall('stagr')]])
            for key in set(kanji+[r[0] for r in reading]):
                if not key: continue
                reads=[r[0] for r in reading if key==r[0] or (key in kanji and not r[2] and (not r[1] or key in r[1]))]
                if not reads: continue
                rows=[]
                for p,g,sk,sr in senses:
                    if sk and key in kanji and key not in sk: continue
                    allowed=[r for r in reads if not sr or r in sr]
                    if allowed: rows.append([p,g,allowed])
                if rows: shards[hash_key(key)].setdefault(key,[]).append([e.findtext('ent_seq'),reads,rows,kanji])
            e.clear()
    files=[]
    for i,shard in enumerate(shards):
        name=f'{i:02d}.json.gz'
        payload=json.dumps(shard,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()
        packed=gzip.compress(payload,compresslevel=6,mtime=0)
        (JMD/name).write_bytes(packed)
        files.append({'name':name,'sha256':hashlib.sha256(packed).hexdigest(),'bytes':len(packed)})
    digest=hashlib.sha256(source.read_bytes()).hexdigest()
    meta={'source':SOURCE,'sha256':digest,'license':'CC BY-SA 4.0','keys':sum(len(x) for x in shards),'files':files}
    (JMD/'manifest.json').write_text(json.dumps(meta,indent=2)+'\n')
    (JMD/'NOTICE.txt').write_text('JMdict Japanese/English dictionary, EDRDG and Jim Breen, CC BY-SA 4.0. Modified: indexed by written form and reading, restricted senses retained.\n'+SOURCE+'\nhttps://www.edrdg.org/edrdg/licence.html\nhttps://creativecommons.org/licenses/by-sa/4.0/\nSource SHA256: '+digest+'\n')
    print('JMdict keys:',meta['keys'],'compressed bytes:',sum(x['bytes'] for x in files))
if __name__=='__main__':
    if len(sys.argv)>1: source=Path(sys.argv[1])
    else:
        source=ROOT/'JMdict_e.gz'
        urllib.request.urlretrieve(SOURCE,source)
    build(source)
    if len(sys.argv)==1: source.unlink()
