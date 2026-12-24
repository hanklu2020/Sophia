"use strict";
// Core 100: stable positions, not a claim that these are the 100 most frequent words.
// Distinct grammatical uses (when/that) retain their original positions.
const coreOrder = ["es","en","zh","ja","ko"];
const coreGroupNames = ["核心動詞","操作動詞","狀態與變化","行動動詞","日常動詞","人稱代名詞","時間","連接表達","位置與關係","疑問與指示"];
const coreRows = `get|得到|conseguir|手に入れる~てにいれる|얻다
take|拿取|tomar|取る~とる|집다
run|跑|correr|走る~はしる|달리다
hit|打擊|golpear|打つ~うつ|치다
make|製作|hacer|作る~つくる|만들다
do|做|hacer|する|하다
go|去|ir|行く~いく|가다
come|來|venir|来る~くる|오다
give|給予|dar|あげる|주다
keep|保留|mantener|保つ~たもつ|유지하다
put|放置|poner|置く~おく|놓다
set|設定|configurar|設定する~せっていする|설정하다
turn|轉動|girar|回す~まわす|돌리다
break|弄壞|romper|壊す~こわす|부수다
bring|帶來|traer|持ってくる~もってくる|가져오다
call|呼叫|llamar|呼ぶ~よぶ|부르다
carry|搬運|llevar|運ぶ~はこぶ|나르다
catch|抓住|atrapar|捕まえる~つかまえる|잡다
check|確認|comprobar|確認する~かくにんする|확인하다
cut|切割|cortar|切る~きる|자르다
draw|畫|dibujar|描く~えがく|그리다
drop|使掉落|dejar caer|落とす~おとす|떨어뜨리다
fall|掉落|caer|落ちる~おちる|떨어지다
feel|感覺|sentir|感じる~かんじる|느끼다
find|找到|encontrar|見つける~みつける|찾다
fix|修理|arreglar|直す~なおす|고치다
grow|成長|crecer|育つ~そだつ|자라다
hang|懸掛|colgar|掛ける~かける|걸다
have|擁有|tener|持つ~もつ|가지고 있다
hold|握住|sostener|握る~にぎる|쥐다
jump|跳|saltar|跳ぶ~とぶ|뛰다
kick|踢|patear|蹴る~ける|차다
kill|殺死|matar|殺す~ころす|죽이다
lay|平放|colocar|置く~おく|놓다
lead|帶領|guiar|導く~みちびく|이끌다
leave|離開|irse|去る~さる|떠나다
let|允許|permitir|許す~ゆるす|허락하다
look|看|mirar|見る~みる|보다
lose|失去|perder|失う~うしなう|잃다
move|移動|moverse|動く~うごく|움직이다
pass|通過|pasar|通る~とおる|지나가다
pay|付款|pagar|払う~はらう|지불하다
pick|挑選|elegir|選ぶ~えらぶ|고르다
play|玩耍|jugar|遊ぶ~あそぶ|놀다
pull|拉|tirar|引く~ひく|당기다
push|推|empujar|押す~おす|밀다
reach|抵達|alcanzar|達する~たっする|도달하다
see|看見|ver|見る~みる|보다
stand|站立|estar de pie|立つ~たつ|서다
work|工作|trabajar|働く~はたらく|일하다
I|我|yo|私~わたし|나
you|你|tú|あなた|너
he|他|él|彼~かれ|그
she|她|ella|彼女~かのじょ|그녀
it|它|ello|それ|그것
we|我們|nosotros|私たち~わたしたち|우리
they|他們|ellos|彼ら~かれら|그들
me|我（受詞）|me|私を~わたしを|나를
him|他（受詞）|lo|彼を~かれを|그를
them|他們（受詞）|los|彼らを~かれらを|그들을
today|今天|hoy|今日~きょう|오늘
yesterday|昨天|ayer|昨日~きのう|어제
tomorrow|明天|mañana|明日~あした|내일
now|現在|ahora|今~いま|지금
then|那時|entonces|その時~そのとき|그때
before|之前|antes|前に~まえに|전에
after|之後|después|後で~あとで|후에
already|已經|ya|もう|이미
still|仍然|todavía|まだ|아직
usually|通常|normalmente|普段~ふだん|보통
and|而且|y|そして|그리고
but|但是|pero|でも|하지만
because|因為|porque|～ので|～아서/어서
so|所以|así que|だから|그래서
if|如果|si|もし～なら|만약～면
when|當……時|cuando|～時~～とき|～때
although|雖然|aunque|～けれど|～지만
while|同時|mientras|～ながら|～면서
or|或者|o|または|또는
that|引導子句|que|～と|～다고
in|在……裡|dentro de|～の中に~～のなかに|～안에
on|在……上|sobre|～の上に~～のうえに|～위에
at|在某處|en|～に/で|～에/에서
to|到、向|a|～へ/に|～에/로
from|從|desde|～から|～에서
for|為了|para|～のために|～을 위해
with|和、與|con|～と|～와/과
about|關於|sobre|～について|～에 대해
between|在……之間|entre|～の間~～のあいだ|～사이에
under|在……下|debajo de|～の下~～のした|～아래에
what|什麼|qué|何~なに|뭐
where|哪裡|dónde|どこ|어디
when|何時|cuándo|いつ|언제
why|為什麼|por qué|なぜ|왜
how|如何|cómo|どう|어떻게
who|誰|quién|誰~だれ|누구
this|這個|esto|これ|이것
that|那個|eso|それ|그것
these|這些|estos|これら|이것들
those|那些|esos|それら|그것들`.split("\n");
const core100 = Object.freeze(coreRows.map((row,index) => {
    const [en,zh,es,jp,ko] = row.split("|");
    const [ja,kana] = jp.split("~").length > 2 ? [jp.slice(0,jp.lastIndexOf("~")),jp.slice(jp.lastIndexOf("~")+1)] : jp.split("~");
    return Object.freeze({id:"core-"+String(index+1).padStart(3,"0"),group:Math.floor(index/10),
        terms:Object.freeze({es,en,zh,ja,ko}),kana:kana || ""});
}));
const coreSets = Object.freeze([{id:"core-100", entries:core100}]);
const coreEN = `gets getting got gotten|takes taking took taken|runs running ran|hits hitting|makes making made|does doing did done|goes going went gone|comes coming came|gives giving gave given|keeps keeping kept
puts putting|sets setting|turns turning turned|breaks breaking broke broken|brings bringing brought|calls calling called|carries carrying carried|catches catching caught|checks checking checked|cuts cutting
draws drawing drew drawn|drops dropping dropped|falls falling fell fallen|feels feeling felt|finds finding found|fixes fixing fixed|grows growing grew grown|hangs hanging hung hanged|has having had|holds holding held
jumps jumping jumped|kicks kicking kicked|kills killing killed|lays laying laid|leads leading led|leaves leaving left|lets letting|looks looking looked|loses losing lost|moves moving moved
passes passing passed|pays paying paid|picks picking picked|plays playing played|pulls pulling pulled|pushes pushing pushed|reaches reaching reached|sees seeing saw seen|stands standing stood|works working worked`.replace(/\n/g,"|").split("|");
const coreKO = `얻어 얻어요 얻습니다 얻었다 얻었어요 얻고 얻으면 얻지 얻을|집어 집어요 집습니다 집었다 집었어요 집고 집으면 집지 집을|달려 달려요 달립니다 달렸다 달렸어요 달리고 달리면 달릴|쳐 쳐요 칩니다 쳤다 쳤어요 치고 치면 칠|만들어 만들어요 만듭니다 만들었다 만들었어요 만들고 만들면 만들|해 해요 합니다 했다 했어요 하고 하면 하세요 하지 할|가 가요 갑니다 갔다 갔어요 가고 가면 가세요 가지 갈|와 와요 옵니다 왔다 왔어요 오고 오면 오세요 오지 올|줘 줘요 줍니다 주었다 주었어요 줬어요 줬다 주고 주면 주세요 줄|유지해 유지해요 유지합니다 유지했다 유지했어요 유지하고 유지할
놓아 놓아요 놔 놔요 놓습니다 놓았다 놓았어요 놓고 놓으면 놓을|설정해 설정해요 설정합니다 설정했다 설정했어요 설정하고 설정할|돌려 돌려요 돌립니다 돌렸다 돌렸어요 돌리고 돌리면 돌릴|부숴 부숴요 부숩니다 부쉈다 부쉈어요 부수고 부수면 부술|가져와 가져와요 가져옵니다 가져왔다 가져왔어요 가져오고 가져오면 가져올|불러 불러요 부릅니다 불렀다 불렀어요 부르고 부르면 부를|날라 날라요 나릅니다 날랐다 날랐어요 나르고 나르면 나를|잡아 잡아요 잡습니다 잡았다 잡았어요 잡고 잡으면 잡을|확인해 확인해요 확인합니다 확인했다 확인했어요 확인하고 확인할|잘라 잘라요 자릅니다 잘랐다 잘랐어요 자르고 자르면 자를
그려 그려요 그립니다 그렸다 그렸어요 그리고 그리면 그릴|떨어뜨려 떨어뜨려요 떨어뜨립니다 떨어뜨렸다 떨어뜨렸어요 떨어뜨리고 떨어뜨릴|떨어져 떨어져요 떨어집니다 떨어졌다 떨어졌어요 떨어지고 떨어지면 떨어질|느껴 느껴요 느낍니다 느꼈다 느꼈어요 느끼고 느끼면 느낄|찾아 찾아요 찾습니다 찾았다 찾았어요 찾고 찾으면 찾을|고쳐 고쳐요 고칩니다 고쳤다 고쳤어요 고치고 고치면 고칠|자라 자라요 자랍니다 자랐다 자랐어요 자라고 자라면 자랄|걸어 걸어요 겁니다 걸었다 걸었어요 걸고 걸면 걸|가지고 있어;가지고 있어요;가지고 있습니다;가지고 있었다;가지고 있었어요;가지고 있고;가지고 있으면|쥐어 쥐어요 쥡니다 쥐었다 쥐었어요 쥐고 쥐면 쥘
뛰어 뛰어요 뜁니다 뛰었다 뛰었어요 뛰고 뛰면 뛸|차 차요 찹니다 찼다 찼어요 차고 차면 찰|죽여 죽여요 죽입니다 죽였다 죽였어요 죽이고 죽이면 죽일|놓아 놓아요 놔 놔요 놓습니다 놓았다 놓았어요 놓고 놓으면 놓을|이끌어 이끌어요 이끕니다 이끌었다 이끌었어요 이끌고 이끌면 이끌|떠나 떠나요 떠납니다 떠났다 떠났어요 떠나고 떠나면 떠날|허락해 허락해요 허락합니다 허락했다 허락했어요 허락하고 허락할|봐 봐요 봅니다 봤다 봤어요 보았다 보았어요 보고 보면 볼|잃어 잃어요 잃습니다 잃었다 잃었어요 잃고 잃으면 잃을|움직여 움직여요 움직입니다 움직였다 움직였어요 움직이고 움직일
지나가 지나가요 지나갑니다 지나갔다 지나갔어요 지나가고 지나가면 지나갈|지불해 지불해요 지불합니다 지불했다 지불했어요 지불하고 지불할|골라 골라요 고릅니다 골랐다 골랐어요 고르고 고르면 고를|놀아 놀아요 놉니다 놀았다 놀았어요 놀고 놀면 놀|당겨 당겨요 당깁니다 당겼다 당겼어요 당기고 당기면 당길|밀어 밀어요 밉니다 밀었다 밀었어요 밀고 밀면 밀|도달해 도달해요 도달합니다 도달했다 도달했어요 도달하고 도달할|봐 봐요 봅니다 봤다 봤어요 보았다 보았어요 보고 보면 볼|서 서요 섭니다 섰다 섰어요 서고 서면 설|일해 일해요 일합니다 일했다 일했어요 일하고 일할`.replace(/\n/g,"|").split("|");
const coreJAType = "1 g g g g s ik k 1 g g s g g k g g 1 s g g g 1 1 1 g g 1 g g g g g g g g g 1 g g g g g g g g s 1 g g".split(" ");
function coreJapaneseForms(word,type) {
    if (!type) return [];
    if (type === "s") return ["します","しました","して","した","しない","しなかった","している","しています","しません","しよう","すれば"].map(s=>word.slice(0,-2)+s);
    if (type === "k") {
        const kanji = word.endsWith("来る"), root = word.slice(0,-2);
        return (kanji ? ["来ます","来ました","来て","来た","来ない","来なかった","来ている","来ています","来ません","来よう","来れば"] :
            ["きます","きました","きて","きた","こない","こなかった","きている","きています","きません","こよう","くれば"]).map(s=>root+s);
    }
    const root = word.slice(0,-1);
    if (type==="1") return ["ます","ました","て","た","ない","なかった","ている","ています","ません","よう","れば","られる"].map(s=>root+s);
    const end=word.at(-1);
    const endings={う:["い","わ","え","お","って"],く:["き","か","け","こ","いて"],ぐ:["ぎ","が","げ","ご","いで"],す:["し","さ","せ","そ","して"],つ:["ち","た","て","と","って"],ぬ:["に","な","ね","の","んで"],ぶ:["び","ば","べ","ぼ","んで"],む:["み","ま","め","も","んで"],る:["り","ら","れ","ろ","って"]}[end];
    if (!endings) return [];
    const [i,a,e,o,t]=endings, te=type==="ik"?"って":t, past=te.slice(0,-1)+(te.endsWith("で")?"だ":"た");
    return [i+"ます",i+"ました",te,past,a+"ない",a+"なかった",te+"いる",te+"います",i+"ません",o+"う",e+"ば",e+"る"].map(s=>root+s);
}
// Common verb inflections. Irregular stems and reflexives are explicit; no guessing by stripping suffixes.
const coreSpanishIrregular = {
 conseguir:["consigo consigues consigue conseguimos conseguís consiguen","conseguí conseguiste consiguió conseguimos conseguisteis consiguieron","consiguiendo conseguido"],
 hacer:["hago haces hace hacemos hacéis hacen","hice hiciste hizo hicimos hicisteis hicieron","haciendo hecho","har"],
 ir:["voy vas va vamos vais van","fui fuiste fue fuimos fuisteis fueron","yendo ido","ir","iba ibas iba íbamos ibais iban"],
 venir:["vengo vienes viene venimos venís vienen","vine viniste vino vinimos vinisteis vinieron","viniendo venido","vendr"],
 dar:["doy das da damos dais dan","di diste dio dimos disteis dieron","dando dado"],
 mantener:["mantengo mantienes mantiene mantenemos mantenéis mantienen","mantuve mantuviste mantuvo mantuvimos mantuvisteis mantuvieron","manteniendo mantenido","mantendr"],
 poner:["pongo pones pone ponemos ponéis ponen","puse pusiste puso pusimos pusisteis pusieron","poniendo puesto","pondr"],
 romper:[null,null,"rompiendo roto"],
 traer:["traigo traes trae traemos traéis traen","traje trajiste trajo trajimos trajisteis trajeron","trayendo traído"],
 comprobar:["compruebo compruebas comprueba comprobamos comprobáis comprueban"],
 caer:["caigo caes cae caemos caéis caen","caí caíste cayó caímos caísteis cayeron","cayendo caído"],
 sentir:["siento sientes siente sentimos sentís sienten","sentí sentiste sintió sentimos sentisteis sintieron","sintiendo sentido"],
 encontrar:["encuentro encuentras encuentra encontramos encontráis encuentran"],
 crecer:["crezco creces crece crecemos crecéis crecen"],
 guiar:["guío guías guía guiamos guiáis guían"],
 colgar:["cuelgo cuelgas cuelga colgamos colgáis cuelgan","colgué colgaste colgó colgamos colgasteis colgaron"],
 tener:["tengo tienes tiene tenemos tenéis tienen","tuve tuviste tuvo tuvimos tuvisteis tuvieron","teniendo tenido","tendr"],
 sostener:["sostengo sostienes sostiene sostenemos sostenéis sostienen","sostuve sostuviste sostuvo sostuvimos sostuvisteis sostuvieron","sosteniendo sostenido","sostendr"],
 perder:["pierdo pierdes pierde perdemos perdéis pierden"],
 elegir:["elijo eliges elige elegimos elegís eligen","elegí elegiste eligió elegimos elegisteis eligieron","eligiendo elegido"],
 jugar:["juego juegas juega jugamos jugáis juegan","jugué jugaste jugó jugamos jugasteis jugaron"],
 ver:["veo ves ve vemos veis ven","vi viste vio vimos visteis vieron","viendo visto","ver","veía veías veía veíamos veíais veían"],
 estar:["estoy estás está estamos estáis están","estuve estuviste estuvo estuvimos estuvisteis estuvieron","estando estado"]
};
function coreSpanishForms(phrase) {
    if (phrase==="irse") return ["me voy","te vas","se va","nos vamos","os vais","se van","me fui","te fuiste","se fue","nos fuimos","os fuisteis","se fueron","me iba","se iba","me iré","se irá","yéndose","vete","váyase"];
    if (phrase==="moverse") return ["me muevo","te mueves","se mueve","nos movemos","os movéis","se mueven","me moví","se movió","se movieron","se movía","moviéndose","muévete","moverse"];
    const [verb,...rest]=phrase.split(" "), suffix=rest.length?" "+rest.join(" "):"";
    const end=verb.slice(-2), stem=verb.slice(0,-2), ar=end==="ar", er=end==="er";
    if (!["ar","er","ir"].includes(end)) return [];
    const join=es=>es.map(e=>stem+e).join(" ");
    const irregular=coreSpanishIrregular[verb]||[];
    const preStem=ar&&stem.endsWith("c")?stem.slice(0,-1)+"qu":ar&&stem.endsWith("g")?stem+"u":ar&&stem.endsWith("z")?stem.slice(0,-1)+"c":stem;
    const pre=ar?preStem+"é "+join(["aste","ó","amos","asteis","aron"]):join(["í","iste","ió","imos","isteis","ieron"]);
    const present=ar?join(["o","as","a","amos","áis","an"]):join(["o","es","e",er?"emos":"imos",er?"éis":"ís","en"]);
    const imperfect=ar?join(["aba","abas","aba","ábamos","abais","aban"]):join(["ía","ías","ía","íamos","íais","ían"]);
    const futureRoot=irregular[3]||verb;
    return [irregular[0]||present,irregular[1]||pre,irregular[2]||join(ar?["ando","ado"]:["iendo","ido"]),irregular[4]||imperfect,
        ["é","ás","á","emos","éis","án","ía","ías","íamos","íais","ían"].map(e=>futureRoot+e).join(" ")].join(" ").split(" ").map(v=>v+suffix);
}
const coreOther = {
    en:{52:["you"],54:["she"],55:["it"],71:["and"],76:["when"],80:["that"],93:["when"],98:["that"]},
    es:{51:["yo"],52:["usted","ustedes","vos","vosotros","vosotras"],54:["ella"],56:["nosotras"],57:["ellas"],59:["le"],60:["les","las"],71:["e"],72:["sino"],79:["u"],81:["en"],84:["hacia"],85:["de"],86:["por"],91:["qué"],96:["quiénes"],97:["este","esta"],98:["ese","esa","aquel","aquella","aquello"],99:["estas"],100:["esas","aquellos","aquellas"]},
    zh:{1:["取得","得到了","獲得"],2:["拿","拿了","拿起"],3:["跑步","跑了"],4:["打","打了"],5:["製作了","做成"],6:["做了","做過","正在做"],7:["去了","去過","去"],8:["來了","來過","來"],9:["給","給了"],10:["保留了","保存"],11:["放","放了","放下"],12:["設置"],14:["打破","破壞"],15:["帶來了","帶過來"],16:["叫","打電話"],20:["切","切開"],21:["畫了"],23:["落下","跌倒"],24:["覺得","感到"],25:["找到了"],26:["修好"],29:["有","擁有了"],30:["握"],35:["領導"],36:["走了","離開了"],37:["讓","准許"],38:["看了","看看"],40:["移動了"],41:["經過"],42:["付錢","支付"],43:["選","選擇"],44:["玩"],48:["看到了","看到"],49:["站","站著"],50:["上班","工作了"],52:["妳","您"],55:["牠"],57:["她們","它們"],58:["我"],59:["他"],60:["他們"],65:["那時候"],68:["已","已經"],69:["還","依然"],70:["平常"],71:["而且","並且"],72:["但","可是"],73:["因"],74:["因此"],75:["若"],76:["當","時候"],77:["儘管","即使"],78:["一邊"],79:["或"],81:["裡面","裡","內"],82:["上面","上"],83:["在"],84:["到","向"],85:["自"],86:["為"],87:["和","與","跟"],89:["之間","中間"],90:["下面","下"],91:["甚麼"],92:["哪兒"],93:["什麼時候","何時"],94:["為何"],95:["怎麼","怎樣"],97:["這"],98:["那"]},
    ja:{51:["僕","ぼく","俺","わたし"],52:["君","きみ"],55:["それ"],56:["われわれ","私達"],57:["彼達"],58:["私に","僕を","僕に"],59:["彼に"],60:["彼らに"],65:["そのとき"],66:["以前","まえに"],67:["あとで"],70:["ふだん"],71:["そして","と"],72:["しかし","けど"],73:["から","ので"],75:["もし","なら"],76:["とき","時"],77:["けれども","けれど"],78:["ながら"],80:["と"],81:["中に","中で","の中に"],82:["上に","の上に"],83:["に","で"],84:["へ","に"],85:["から"],86:["ために"],87:["と"],88:["について"],89:["間に","の間"],90:["下に","の下"],91:["なに","なん"],94:["どうして"],96:["だれ"],98:["あれ"],100:["あれら"]},
    ko:{51:["저","나는","내가","저는","제가"],52:["당신","너는","네가"],53:["그는","그가"],54:["그녀는","그녀가"],55:["그것은","그것이"],56:["우리는","우리가","저희"],57:["그들은","그들이"],58:["저를","나에게","저에게","나한테"],59:["그에게","그한테"],60:["그들에게"],64:["이제"],66:["이전에"],67:["나중에","이후에"],69:["여전히"],70:["대개"],71:["그리고"],72:["그러나","그런데"],73:["왜냐하면","아서","어서"],74:["그러므로"],75:["만약","면"],76:["때"],77:["지만"],78:["면서"],79:["혹은","아니면"],80:["다고"],81:["안에"],82:["위에"],83:["에","에서"],84:["에","로","으로"],85:["에서","부터"],86:["위해","을 위해","를 위해"],87:["와","과","함께","하고"],88:["대해","에 대해"],89:["사이에","사이"],90:["아래에","밑에"],91:["무엇","뭘","무슨"],92:["어디에","어디서"],96:["누가"],97:["이거","이것은","이것이"],98:["그거","저것","저거"],100:["저것들"]}
};
// Display labels containing grammatical placeholders are not literal surface words.
const coreSkip = {zh:new Set([58,59,60,76,80,81,82,83,84,87,89,90]),ja:new Set([73,75,76,77,78,80,81,82,83,84,85,86,87,88,89,90]),ko:new Set([73,75,76,77,78,80,81,82,83,84,85,86,87,88,89,90])};
const coreNorm = (lang,s) => s.toLocaleLowerCase(lang);
const coreForms = new Map(coreOrder.map(lang=>[lang,new Map()]));
const coreByInitial = new Map(coreOrder.map(lang=>[lang,new Map()]));
const coreSetForms = new Map(coreOrder.map(lang=>[lang,new Map()]));
for (const [index,entry] of core100.entries()) {
    for (const lang of coreOrder) {
        const base=entry.terms[lang], n=index+1, forms=new Set();
        if (!coreSkip[lang]?.has(n)) forms.add(base);
        if (lang==="en" && index<50) coreEN[index].split(" ").forEach(v=>forms.add(v));
        if (lang==="es" && index<50) coreSpanishForms(base).forEach(v=>forms.add(v));
        if (lang==="ja" && index<50) {
            coreJapaneseForms(base,coreJAType[index]).forEach(v=>forms.add(v));
            if (entry.kana) {
                forms.add(entry.kana);
                coreJapaneseForms(entry.kana,coreJAType[index]).forEach(v=>forms.add(v));
            }
        }
        if (lang==="ja" && entry.kana && !coreSkip.ja.has(n)) forms.add(entry.kana);
        if (lang==="ko" && index<50) {
            const listed=coreKO[index];
            for (const v of listed.includes(";")?listed.split(";"):listed.split(" ")) {
                forms.add(v);
                if (/[았었했갔왔됐줬봤췄셨렸꼈쥤랐렀았겼쳤쉈섰졌웠]다$/u.test(v)) {
                    const stem=v.slice(0,-1);
                    for (const ending of ["습니다","어","지만","고","는데"]) forms.add(stem+ending);
                }
            }
            const stem=base.slice(0,-1);
            for (const ending of ["지 않아요","지 않았어요","지 않습니다","지 않아","지 않다","지 마세요"]) forms.add(stem+ending);
        }
        (coreOther[lang]?.[n]||[]).forEach(v=>forms.add(v));
        const cleaned=[...forms].filter(v=>v && !/[～……（）/]/u.test(v));
        coreSetForms.get(lang).set(entry.id,Object.freeze(cleaned));
        for (const form of cleaned) {
            const key=coreNorm(lang,form);
            const map=coreForms.get(lang);
            if (!map.has(key)) map.set(key,[]);
            if (!map.get(key).includes(entry)) map.get(key).push(entry);
        }
    }
}
for (const lang of coreOrder) {
    const index=coreByInitial.get(lang);
    for (const [form,entries] of coreForms.get(lang)) {
        const first=form[0];
        if (!index.has(first)) index.set(first,[]);
        index.get(first).push({form,entries});
    }
    for (const candidates of index.values()) candidates.sort((a,b)=>b.form.length-a.form.length);
}
const coreSegmenters = new Map();
function coreBoundaries(text,lang) {
    if (!["ja","zh","ko"].includes(lang)) {
        const left=new Set(),right=new Set(),re=/[\p{L}\p{M}\p{N}]+/gu;
        for(const m of text.matchAll(re)) {left.add(m.index);right.add(m.index+m[0].length);}
        return [left,right];
    }
    if (typeof Intl.Segmenter!=="function") return [new Set(),new Set()];
    if (!coreSegmenters.has(lang)) coreSegmenters.set(lang,new Intl.Segmenter(lang,{granularity:"word"}));
    const left=new Set(),right=new Set();
    for(const s of coreSegmenters.get(lang).segment(text)) if(s.isWordLike) {
        left.add(s.index);right.add(s.index+s.segment.length);
        // ICU can group 我看, 我去 in Traditional Chinese. Split only known subject + known word.
        if(lang==="zh") {
            for(const subject of ["我們","他們","她們","你們","我","你","他","她","它","您"]) {
                if(s.segment.startsWith(subject)&&s.segment.length>subject.length&&coreForms.get("zh").has(s.segment.slice(subject.length))) {
                    left.add(s.index+subject.length);right.add(s.index+subject.length);break;
                }
            }
        }
        // Korean postpositions are written together with nouns; restrict extra boundaries to familiar nouns.
        if(lang==="ko") {
            const nouns=new Set(["학교","집","회사","직장","교회","공원","공항","식당","가게","방","책상","사무실","도시","서울","한국","일본","친구","가족","사람","사람들","시장","병원","역","어디","한국어","영어","우리","나","저","너","그","그녀","그것","이것","저것"]);
            for(const suffix of ["에서","으로","에게","한테","부터","에","로","와","과"]) {
                if(s.segment.endsWith(suffix)&&nouns.has(s.segment.slice(0,-suffix.length))) {
                    left.add(s.index+s.segment.length-suffix.length);right.add(s.index+s.segment.length-suffix.length);break;
                }
            }
            for(const suffix of ["면서","지만","다고","아서","어서","면"]) {
                if(!s.segment.endsWith(suffix))continue;
                const prefix=s.segment.slice(0,-suffix.length);
                if(!prefix||!/^[가-힣]+$/u.test(prefix))continue;
                if(suffix==="면"&&!/[았었했겠있없]$/u.test(prefix)&&!core100.slice(0,50).some(e=>e.terms.ko.slice(0,-1)===prefix))continue;
                left.add(s.index+prefix.length);right.add(s.index+prefix.length);break;
            }
        }
    }
    return [new Set([...left].sort((a,b)=>a-b)),right];
}
function coreResolve(lang,text,start,end,entries) {
    const ids=entries.map(e=>Number(e.id.slice(5)));
    const before=text.slice(0,start).toLocaleLowerCase(lang), after=text.slice(end).toLocaleLowerCase(lang);
    const word=text.slice(start,end).toLocaleLowerCase(lang);
    const has=(...values)=>values.every(n=>ids.includes(n));
    const choose=n=>entries.find(e=>Number(e.id.slice(5))===n);
    // Only resolve high-confidence cues. Ambiguous readings remain selectable.
    if (lang==="en" && has(76,93)) {
        if (/^\s*$/.test(before) && /^\s+(?:do|does|did|is|are|was|were|will|can|could|have|has)\b/.test(after)) return [choose(93)];
        if (/^\s*$/.test(before) && /^\s+(?:i|he|she|you|we|they)\b/.test(after) && /,/.test(after)) return [choose(76)];
    }
    if(lang==="en" && has(80,98)) {
        if (/\b(?:said|say|says|know|knew|think|thought|believe|believed|hope|hoped|heard)\s*$/.test(before)&&/^\s+(?:i|you|he|she|it|we|they)\b/.test(after)) return [choose(80)];
        if (/\b(?:is|was|this is|look at)\s*$/.test(before)&&/^\s*[.!?]?$/.test(after)) return [choose(98)];
    }
    if(lang==="es" && has(5,6)) {
        if(/^\s+(?:la tarea|los deberes|ejercicio)\b/.test(after)) return [choose(6)];
        if(/^\s+(?:una lista|un pastel|una mesa)\b/.test(after)) return [choose(5)];
    }
    if(lang==="zh"&&(has(51,58)||has(53,59)||has(57,60))){
        if(!before.trim()) return [entries[0]];
        if(/(?:給|讓|叫|看見|找|問|幫助|告訴|認識)$/.test(before))return [entries.at(-1)];
    }
    return entries;
}
const coreUncertain = {
    en:new Set("get take run hit make do keep set turn break call carry catch check cut draw drop fall fix grow hang have hold lay lead leave let look move pass pick play pull push reach see stand work saw left rose".split(" ")),
    es:new Set(["ir","hacer","sobre","en","a","lo","los","de","por","que","si","se"]),
    ja:new Set(["と","に","で","から","の","見る","それ","行く","くる"]),
    ko:new Set(["에","에서","로","으로","와","과","하고","그리고","보다","보고","볼","그","그것","때","나를","아서","어서","면","지만","면서","다고"]),
    zh:new Set(["上","下","到","向","有","來","去","和","與","在","為","自","當","時候","那","這"])
};
function coreFind(text,lang) {
    const index=coreByInitial.get(lang);
    if (!index || !text) return [];
    const hits=[], lower=coreNorm(lang,text), [left,right]=coreBoundaries(text,lang);
    if(lower.length!==text.length) return []; // never render mismatched UTF-16 offsets
    for(const start of left) {
        if(hits.at(-1)?.end>start) continue;
        const possible=index.get(lower[start])||[];
        for(const {form,entries} of possible) {
            const end=start+form.length;
            if(!right.has(end)||!lower.startsWith(form,start)) continue;
            const resolved=coreResolve(lang,text,start,end,entries);
            const candidates=resolved.map(entry=>entry.id);
            const uncertain=candidates.length>1 || (resolved.length===entries.length&&coreUncertain[lang]?.has(form)) ||
                (lang==="en" && resolved.some(e=>coreUncertain.en.has(e.terms.en))) ||
                (lang==="es" && /^(?:fui|fuiste|fue|fuimos|fuisteis|fueron)$/.test(form)) ||
                (lang==="es" && resolved.some(e=>["ir","hacer"].includes(e.terms.es)));
            hits.push({start,end,form:text.slice(start,end),candidates,uncertain:Boolean(uncertain)});
            break;
        }
    }
    return hits;
}
