import asyncio, subprocess, time, json, sys, base64, io
from playwright.async_api import async_playwright
ROW=json.load(open("/tmp/an/row.json")); ROW.update(user_id="u1", status="ferdig", id="test"); ROW.setdefault("title","Julemarked")
ROW.pop("logo_id",None); ROW["result"].pop("engelsk",None); ROW["result"].pop("engelske",None)
LANG = len(sys.argv)>1 and sys.argv[1]=="lang"
from PIL import Image; b=io.BytesIO(); Image.new("RGB",(400,150),"navy").save(b,"PNG")
ROW["logo_data"]="data:image/png;base64,"+base64.b64encode(b.getvalue()).decode() if LANG else None
STUB="""window.supabase={createClient:()=>{const ROW=%s;const LANG=%s;window.__kall=[];
const w=(n,t)=>LANG?Array(n).fill('wordy').join(' '):t;
const user={id:'u1',email:'ola@x.no',app_metadata:{provider:'email'},user_metadata:{full_name:'Ola'}};
function q(t){const s={select(){return s},eq(){return s},order(){return s},limit(){return s},update(){return s},insert:async()=>({error:null}),delete(){return s},
maybeSingle:async()=>t==='ros_analyses'?{data:ROW,error:null}:{data:{full_name:'Ola',role:'user',color_mode:'light'},error:null},then(ok){return ok({data:[],error:null})}};return s}
const erRigg=(h)=>['Opprigg','Nedrigg'].includes(h.fase)||(h.kategori==='HMS under opprigg, avvikling og nedrigg'&&h.fase==='Hele arrangementet');
let lagret=[];
return{auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){},signOut:async()=>({})},from:(t)=>q(t),
functions:{invoke:async(n,{body})=>{window.__kall.push(body.action+':'+body.type);await new Promise(r=>setTimeout(r,300));
 if(body.action!=='engelsk')return{data:{}};
 if(lagret.length>=5)return{data:null,error:{context:{status:409,json:async()=>({error:'Maks 5'})}}};
 const ut=ROW.result.hendelser.filter(h=>body.type==='rigg'?erRigg(h):!erRigg(h));
 const topp=[...ut].sort((a,b)=>b.risiko_etter-a.risiko_etter||b.risiko-a.risiko||a.nr-b.nr).slice(0,5);
 const z=f=>({rod:ut.filter(h=>h[f]==='rød').length,gul:ut.filter(h=>h[f]==='gul').length,gronn:ut.filter(h=>h[f]==='grønn').length});
 const rigg=body.type==='rigg';
 lagret=[...lagret,{id:'e'+lagret.length,type:body.type,fp:'x',generert:new Date().toISOString(),
  event_summary:w(70,'A Christmas market at Stevneplassen with stalls in halls and an outdoor area. Rigging takes place in December with frost, darkness and vehicles on site.'),
  hendelser:topp.map(h=>({nr:h.nr,title:w(8,h.hendelse.slice(0,40)),explanation:w(35,'Short explanation of what may happen and how it is handled on site by the organiser and crew.'),s:h.s,k:h.k,s_etter:h.s_etter,k_etter:h.k_etter})),
  omfang:{antall:ut.length,kategorier:new Set(ut.map(h=>h.kategori)).size,for:z('sone'),etter:z('sone_etter')},
  medical_summary:rigg?'':w(45,'First aid cover follows the DSB calculation.'),security_organisation:rigg?'':w(45,'PSS Securitas with about 20 guards.'),
  site_safety:rigg?w(60,'A site safety lead is appointed. Helmets and hi-vis are required, vehicles move at walking pace with a banksman.'):'',
  emergency:rigg?w(30,'Nearest emergency department is Telemark Hospital in Skien, about 15 minutes by car.'):'',
  sanitet:rigg?null:{anbefalt:['1','4','0','2'],planlagt:['1','10','0','2'],antall:null,enhet:false,poeng:29,deltakere:null}}];
 return{data:{engelske:lagret,maks:5}} }}}}};""" % (json.dumps(ROW), "true" if LANG else "false")
async def main():
    srv=subprocess.Popen(["python3","-m","http.server","8793","-d","/home/claude/arros"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
    errs=[]; tag="lang" if LANG else "normal"
    async with async_playwright() as p:
        br=await p.chromium.launch(); ctx=await br.new_context(viewport={"width":1200,"height":1000},accept_downloads=True)
        async def route(r):
            u=r.request.url
            if "supabase-js" in u: await r.fulfill(body=STUB,content_type="application/javascript")
            elif "localhost" in u: await r.continue_()
            else: await r.fulfill(body="")
        await ctx.route("**/*",route)
        pg=await ctx.new_page(); pg.on("pageerror",lambda e: errs.append(str(e)))
        pg.on("console",lambda m: errs.append(m.text) if "Content Security" in m.text or m.type=="error" else None)
        await pg.add_init_script("window.print=()=>{window.__printet=(window.__printet||0)+1}")
        await pg.goto("http://localhost:8793/ros.html?id=test"); await pg.wait_for_timeout(800)
        await pg.click("#btn-engelsk"); await pg.wait_for_timeout(400)
        print("kall etter åpning:", await pg.evaluate("window.__kall"), "| teller:", await pg.inner_text("#en-teller"), "| rigg mulig:", not await pg.is_disabled("input[name=en-type][value=rigg]"))
        await pg.locator("#engelsk").screenshot(path=f"/tmp/en2_tom.png")
        await pg.click("#en-ok"); await pg.wait_for_timeout(900)
        await pg.check("input[name=en-type][value=rigg]"); await pg.click("#en-ok"); await pg.wait_for_timeout(900)
        print("etter to:", await pg.inner_text("#en-teller"), "| rader:", await pg.locator(".en-rad").count())
        await pg.click("#en-avbryt"); await pg.click("#btn-engelsk"); await pg.wait_for_timeout(300)
        print("etter lukk/åpne rader:", await pg.locator(".en-rad").count())
        await pg.locator("#engelsk").screenshot(path=f"/tmp/en2_liste.png")
        for idx,navn in [(0,"rigg"),(1,"avvikling")]:
            await pg.locator(".en-rad").nth(idx).locator("[data-en-pdf]").click(); await pg.wait_for_timeout(300)
            await pg.emulate_media(media="print"); await pg.pdf(path=f"/tmp/en2_{navn}_{tag}.pdf",format="A4",prefer_css_page_size=True)
            await pg.emulate_media(media="screen"); await pg.evaluate("window.dispatchEvent(new Event('afterprint'))")
            await pg.click("#btn-engelsk"); await pg.wait_for_timeout(200)
            async with pg.expect_download() as dl: await pg.locator(".en-rad").nth(idx).locator("[data-en-word]").click()
            d=await dl.value; await d.save_as(f"/tmp/en2_{navn}_{tag}.docx"); print("word:", d.suggested_filename)
        for i in range(1): await pg.click("#en-ok"); await pg.wait_for_timeout(800)
        print("etter 3:", await pg.inner_text("#en-teller"), "| lag-knapp deaktivert:", await pg.is_disabled("#en-ok"), "| melding:", await pg.inner_text("#en-feil"))
        print("printet:", await pg.evaluate("window.__printet"), "| kall:", await pg.evaluate("window.__kall"))
        print("feil:", errs); await br.close()
    srv.terminate()
asyncio.run(main())
