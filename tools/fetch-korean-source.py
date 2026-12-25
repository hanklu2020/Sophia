#!/usr/bin/env python3
"""Fetch current official KRDict full XML export via its public download popup.
No account, API key, email, third-party mirror or user material.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, urlencode, urljoin
import hashlib, re, shutil, subprocess, sys, tempfile, zipfile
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
def request(url,target,seconds):
    result=subprocess.run(["curl","--fail","--silent","--show-error","--location",
        "--proto","=https","--proto-redir","=https","--connect-timeout","20",
        "--max-time",str(seconds),"--retry","2","--retry-delay","2",
        "--user-agent","Sophia public dictionary validation","--referer",POPUP,
        "--output",str(target),"--write-out","%{url_effective}",url],
        check=True,text=True,capture_output=True)
    final=urlparse(result.stdout)
    if final.scheme!="https" or final.hostname!=HOST:
        target.unlink(missing_ok=True);raise ValueError("Unexpected KRDict redirect")
def main(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        archive=Path(tmp)/"krdict.zip"
        popup=Path(tmp)/"popup.html"
        try:
            request(POPUP,popup,45)
        except subprocess.CalledProcessError as e:
            # Last observed public official button, recorded by Actions 51755938972.
            # Do not guess new sequence IDs or access authenticated download links.
            print("Official popup temporarily unavailable:",e.stderr,"; trying previously observed public XML link",flush=True)
            seq="225"
        else:
            html=popup.read_text(encoding="utf-8")
            p=Buttons();p.feed(html)
            if len(p.xml)!=1 or not re.search(r"location\.href\s*=\s*['\"]/dicBatchDownload\?seq=['\"]\s*\+\s*seq",html):
                raise SystemExit("Official XML download controls changed; verify the public site.")
            seq=p.xml[0]
        url=urljoin(POPUP,"/dicBatchDownload?"+urlencode({"seq":seq}))
        print("Official public XML export:",url,flush=True)
        request(url,archive,180)
        with archive.open("rb") as f:print("Archive SHA256:",hashlib.file_digest(f,"sha256").hexdigest(),flush=True)
        if not zipfile.is_zipfile(archive):raise SystemExit("Official download did not return a ZIP")
        with zipfile.ZipFile(archive) as z:
            files=[f for f in z.infolist() if not f.is_dir() and f.filename.lower().endswith(".xml")]
            if not files or sum(f.file_size for f in files)>2_000_000_000:raise SystemExit("Unexpected official archive inventory")
            for i,f in enumerate(files):
                with z.open(f) as a,(out/f"{i:03}.xml").open("wb") as b:shutil.copyfileobj(a,b)
            print("Official XML files:",len(files),"; uncompressed bytes:",sum(f.file_size for f in files),flush=True)
if __name__=="__main__":main(Path(sys.argv[1] if len(sys.argv)>1 else "krdict-source"))
