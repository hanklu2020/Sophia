#!/usr/bin/env python3
"""Download only the Spanish-language dictionary, not the all-language dump.
Fail closed if the upstream per-language export is withdrawn; use a locally
filtered Spanish-only raw JSONL source instead, then verify before releasing.
"""
from html.parser import HTMLParser
from urllib.parse import urljoin,urlparse
from urllib.request import urlopen,Request
from pathlib import Path
import shutil,sys
PAGE="https://kaikki.org/dictionary/Spanish/index.html"
class Links(HTMLParser):
    def __init__(self):
        super().__init__();self.links=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            href=dict(attrs).get("href","")
            u=urljoin(PAGE,href);p=urlparse(u)
            if p.scheme=="https" and p.netloc=="kaikki.org" and p.path.startswith("/dictionary/Spanish/") and p.path.endswith((".jsonl",".jsonl.gz")):
                self.links.append(u)
p=Links()
with urlopen(Request(PAGE,headers={"User-Agent":"Sophia public dictionary build"}),timeout=60) as response:p.feed(response.read().decode())
if not p.links:raise SystemExit("Spanish-only export no longer listed; supply a verified Spanish-only raw JSONL source.")
url=next((u for u in p.links if u.endswith(".gz")),p.links[0])
file=Path(sys.argv[1]) if len(sys.argv)>1 else Path("spanish-source"+(".jsonl.gz" if url.endswith(".gz") else ".jsonl"))
if file.suffix==".gz" and not url.endswith(".gz") or file.suffix!=".gz" and url.endswith(".gz"):raise SystemExit("Output extension does not match compression")
with urlopen(Request(url,headers={"User-Agent":"Sophia public dictionary build"}),timeout=120) as response,file.open("wb") as f:
    if urlparse(response.url).netloc!="kaikki.org":raise SystemExit("Unexpected redirected source")
    shutil.copyfileobj(response,f)
print(file)
