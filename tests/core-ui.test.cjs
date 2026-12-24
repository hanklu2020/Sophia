"use strict";
// Run against a locally served complete Sophia checkout; no networked personal data.
const {chromium}=require("playwright"), assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:3});
  const page=await ctx.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  try {
    await page.goto(process.env.SOPHIA_URL||"http://127.0.0.1:8765/");
    await page.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    let geometry=await page.evaluate(()=>{
      document.documentElement.style.setProperty("--safe-top","47px");
      document.documentElement.style.setProperty("--safe-bottom","34px");
      return document.querySelector(".core-launch").getBoundingClientRect().width;
    });
    assert.ok(geometry>=44);
    const launch=()=>page.getByRole("button",{name:"核心詞彙 100",exact:true}).click();
    const close=()=>page.locator(".core-sheet").getByRole("button",{name:"關閉",exact:true}).click();
    await launch();
    assert.equal(await page.locator(".core-overview-group").count(),10);
    assert.equal(await page.locator(".core-overview .core-cell").count(),100);
    async function inspectGeometry() {
      const g=await page.evaluate(()=>{
        const grid=document.querySelector(".core-overview-grid"), cells=[...grid.querySelectorAll(".core-cell")];
        const g=grid.getBoundingClientRect();
        return {visible:cells.every(c=>{const r=c.getBoundingClientRect();return r.top>=g.top-1&&r.bottom<=g.bottom+1&&r.width>0&&r.height>0&&c.querySelector(".core-term").getClientRects().length>0}),scroll: grid.scrollHeight-grid.clientHeight,
          clipped:cells.filter(c=>[...c.children].filter(t=>t.getClientRects().length>0).some(t=>{const r=t.getBoundingClientRect(),b=c.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1})).map(c=>c.innerText)};
      });
      assert.ok(g.visible,JSON.stringify(g));assert.ok(g.scroll<=2,JSON.stringify(g));assert.deepEqual(g.clipped,[]);
    }
    for(const label of ["Español","English","中文","日本語","한국어"]) {
      await page.locator(".core-language-tabs").getByRole("button",{name:label,exact:true}).click();
      await inspectGeometry();
    }
    await page.setViewportSize({width:375,height:667});
    for(const label of ["Español","English","中文","日本語","한국어"]) {
      await page.locator(".core-language-tabs").getByRole("button",{name:label,exact:true}).click();
      await inspectGeometry();
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator(".core-language-tabs").getByRole("button",{name:"Español",exact:true}).click();
    // Real touch events exercise swipe; verify then back.
    await page.locator(".core-overview-grid").evaluate(el=>{
      const init=(x)=>new Touch({identifier:1,target:el,clientX:x,clientY:340});
      el.dispatchEvent(new TouchEvent("touchstart",{touches:[init(290)],bubbles:true}));
      el.dispatchEvent(new TouchEvent("touchend",{changedTouches:[init(70)],bubbles:true}));
    });
    assert.equal(await page.locator(".core-nav strong").textContent(),"English");
    await page.waitForTimeout(300);
    await page.locator(".core-overview-group").first().click();
    assert.equal(await page.locator(".core-compare-group").count(),5);
    assert.equal(await page.locator(".core-compare-word").count(),50);
    assert.deepEqual(await page.locator(".core-compare-group h3").allTextContents(),["Español","English","中文","日本語","한국어"]);
    assert.equal(await page.locator(".core-compare-group").nth(1).locator(".core-compare-word").nth(6).innerText(),"go");
    await page.locator(".core-compare-group").nth(1).locator(".core-compare-word").nth(6).click();
    assert.equal(await page.locator(".core-card-row").count(),5);
    assert.ok(await page.locator(".core-forms").first().getAttribute("open")!==null);
    assert.match(await page.locator(".core-forms").first().innerText(),/went/);
    await page.getByRole("button",{name:"展開完整字卡",exact:true}).click();
    assert.equal(await page.locator(".core-expanded").count(),1);
    await page.getByRole("button",{name:"返回",exact:true}).click();
    assert.equal(await page.locator(".core-compare-word").count(),50);
    await page.getByRole("button",{name:"返回",exact:true}).click();
    assert.equal(await page.locator(".core-nav strong").textContent(),"English");
    await close();
    console.log("PASS all 100 terms visible across five languages at 390x844 and 375x667; group, swipe, card, expand, back");
    // Seed isolated test content using existing state format.
    await page.evaluate(async()=>{
      const card={id:"lexicon-test",context:"Synthetic regression fixture",favorite:false,versions:[
        makeVersion("en","I went to work yesterday. Hice is not English."),
        makeVersion("es","Hice algo."),
        makeVersion("zh","我昨天去了學校。"),
        makeVersion("ja","昨日は学校に行きました。",{ruby:[{start:0,end:2,reading:"きのう"},{start:6,end:7,reading:"い"}]}),
        makeVersion("ko","어제 학교에 갔어요.")
      ]};
      state.cards.unshift(card);state.layout.unshift(card.id);
      state.homeView="library";language="en";state.active="en";render(); await save();
    });
    const readBefore=await page.locator(".language-list .row-main").first().innerText();
    await page.locator(".language-list .row-main").first().getByRole("button",{name:"核心詞彙：went",exact:true}).click();
    assert.equal(await page.locator(".core-occurrence").textContent(),"went → go");
    assert.equal(await page.locator(".detail-scroll").count(),0);
    await close();
    assert.equal(await page.locator(".language-list .row-main").first().innerText(),readBefore);
    await page.locator(".language-list .row-main").first().evaluate(el=>el.click());
    assert.ok(await page.locator(".detail-scroll").count());
    await page.locator(".detail-scroll").getByRole("button",{name:"核心詞彙：Hice",exact:true}).click();
    assert.equal(await page.locator(".core-sheet").getByText("製作 · hacer",{exact:true}).count(),1);
    assert.equal(await page.locator(".core-sheet").getByText("做 · hacer",{exact:true}).count(),1);
    await page.locator(".core-sheet").getByText("做 · hacer",{exact:true}).click();
    assert.equal(await page.locator(".core-occurrence").textContent(),"Hice → hacer");
    await close();
    // Mark preference changes without a re-render or altering text.
    const detailBefore=await page.locator(".detail-scroll").innerText();
    await launch();
    await page.getByRole("button",{name:"閱讀詞彙標記：開啟",exact:true}).click();
    await close();
    assert.equal(await page.locator("#app.core-marks-off").count(),1);
    assert.equal(await page.locator(".detail-scroll").innerText(),detailBefore);
    assert.equal(await page.locator(".core-word-link").first().getAttribute("tabindex"),"-1");
    await page.evaluate(()=>saveQueue);
    const snapshot=await page.evaluate(()=>JSON.stringify(makeFullBackup(state)));
    await page.reload();
    await page.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
    assert.equal(await page.evaluate(()=>JSON.stringify(makeFullBackup(state))),snapshot);
    assert.equal(await page.evaluate(()=>state.coreWordMarks),false);
    await launch();await page.getByRole("button",{name:"閱讀詞彙標記：關閉",exact:true}).click();await close();
    // Actual scene UI with source data.
    await page.getByRole("button",{name:"情境",exact:true}).click();
    await page.locator(".scene-row").first().click();
    await page.getByRole("button",{name:"開始練習",exact:true}).click();
    await page.waitForSelector(".conversation-scroll");
    assert.ok(await page.locator(".conversation-scroll .core-word-link").count()>0);
    const beforePractice=await page.evaluate(()=>JSON.stringify(state.practice));
    await page.locator(".conversation-scroll .core-word-link").first().click();
    assert.ok(await page.locator(".core-sheet").count());
    await close();
    assert.equal(await page.evaluate(()=>JSON.stringify(state.practice)),beforePractice);
    console.log("PASS sentence library, ambiguous meanings, persisted global setting, scene reading and state");
    // Synthetic scripture snapshot through production reader renderer; no source text fetched/edited.
    await page.evaluate(()=>{
      practiceOpen=false;practiceSetup=null;cardID=null;state.homeView="scriptures";
      const path="/scriptures/bofm/1-ne/3",span="p7",id=scriptureKey({path,span,lang:"eng"});
      state.scriptureShelf={entries:[{id,path,origin:"eng",variants:{eng:{span,verified:true,snapshot:{text:"I will go and do.",ruby:[]}}}}],visible:["eng"]};
      scriptureOpenId=id;scriptureReading=false;render();
    });
    assert.equal(await page.locator(".scripture-excerpt").innerText(),"I will go and do.");
    await page.locator(".scripture-excerpt").getByRole("button",{name:"核心詞彙：go",exact:true}).click();
    assert.equal(await page.locator(".core-occurrence").innerText(),"go → go");
    await close();
    assert.equal(await page.locator(".scripture-excerpt").innerText(),"I will go and do.");
    assert.equal(await page.evaluate(()=>validateScriptureShelf(state.scriptureShelf)),true);
    await page.evaluate(()=>save());
    // Verify offline re-open through the installed shell.
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForFunction(()=>typeof state!=="undefined"&&state!=null);
    await launch();
    assert.equal(await page.locator(".core-overview .core-cell").count(),100);
    assert.deepEqual(errors,[]);
    console.log("PASS scripture rendering/unchanged text, offline shell, no runtime errors");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
