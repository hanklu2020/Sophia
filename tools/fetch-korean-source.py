#!/usr/bin/env python3
"""Fetch current official KRDict full XML export via its public download popup.
No account, API key, email, third-party mirror or user material.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, urlencode, urljoin
from urllib.request import Request, urlopen
import re, shutil, sys, tempfile, zipfile
POPUP="https://krdict.korean.go.kr/download/downloadPopup"
HOST="krdict.korean.go.kr"
class Buttons(HTMLParser):
    def __init__(self):
        super().__init__();self.active=None;self.xml=[]
    def handle_starttag(self,tag,attrs):
        if tag=="button":
            self.active=[dict(attrs).get("onclick",""),""]
    def handle_data(self,data):
        if self.active:self.active[1]+=data
    def handle_endtag(self,tag):
        if tag=="button" and self.active:
            call,label=self.active;self.active=None
            match=re.fullmatch(r"batchDownload\(['\"](\d+)['\"]\)\s*;?",call.strip())
            if match and "XML" in label and "내려받기" in label:self.xml.append(match[1])
def request(url):
    response=urlopen(Request(url,headers={"User-Agent":"Sophia public dictionary validation","Referer":POPUP}),timeout=120)
    if urlparse(response.url).scheme!="https" or urlparse(response.url).hostname!=HOST:
        response.close();raise ValueError("Unexpected KRDict redirect")
    return response
def main(out):
    out.mkdir(parents=True,exist_ok=True)
    with request(POPUP) as r:html=r.read().decode("utf-8")
    p=Buttons();p.feed(html)
    if len(p.xml)!=1 or not re.search(r"location\.href\s*=\s*['\"]/dicBatchDownload\?seq=['\"]\s*\+\s*seq",html):
        raise SystemExit("Official XML download controls changed; verify the public site.")
    url=urljoin(POPUP,"/dicBatchDownload?"+urlencode({"seq":p.xml[0]}))
    print("Official public XML export:",url,flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        archive=Path(tmp)/"krdict.zip"
        with request(url) as response,archive.open("wb") as target:
            print("Content-Type:",response.headers.get("Content-Type"),flush=True)
            shutil.copyfileobj(response,target)
        if not zipfile.is_zipfile(archive):raise SystemExit("Official download did not return a ZIP")
        with zipfile.ZipFile(archive) as z:
            files=[f for f in z.infolist() if not f.is_dir() and f.filename.lower().endswith(".xml")]
            if not files or sum(f.file_size for f in files)>2_000_000_000:raise SystemExit("Unexpected official archive inventory")
            for i,f in enumerate(files):
                with z.open(f) as a,(out/f"{i:03}.xml").open("wb") as b:shutil.copyfileobj(a,b)
            print("Official XML files:",len(files),"; uncompressed bytes:",sum(f.file_size for f in files),flush=True)
if __name__=="__main__":main(Path(sys.argv[1] if len(sys.argv)>1 else "krdict-source"))
