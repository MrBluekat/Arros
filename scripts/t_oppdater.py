import asyncio, subprocess, time, json
from playwright.async_api import async_playwright
ROW=json.load(open("/home/claude/eksempel/row.json")); ROW.update(user_id="u1", status="ferdig", eksempel=False, questions=[], answers={})
ROW["event"]["dato_fra"]="2027-06-20"; ROW["event"]["dato_til"]="2027-06-21"
print("artister:", ROW["event"].get("artister"))
STUB="""window.supabase={createClient:()=>{const ROW=%s; let POTT=0; window.__kall=[]; window.__feil2=1;
const user={id:'u1',email:'ola@x.no',app_metadata:{provider:'email'},user_metadata:{full_name:'Ola'}};
function q(t){const s={select(){return s},eq(){return s},order(){return s},limit(){return s},update(){return s},insert:async()=>({error:null}),delete(){return s},
maybeSingle:async()=>t==='ros_analyses'?{data:ROW,error:null}:{data:{full_name:'Ola',role:'user',color_mode:'light',oppdatering_kreditt:POTT},error:null},then(ok){return ok({data:[],error:null})}};return s}
return{auth:{getSession:async()=>({data:{session:{user,access_token:'t'}}}),onAuthStateChange(){},signOut:async()=>({})},from:(t)=>q(t),
functions:{invoke:async(n,{body})=>{window.__kall.push(body.action+(body.artister?':'+body.artister.join('|'):''));await new Promise(r=>setTimeout(r,200));
 if(body.action==='oppdater_research'){ if(ROW.result.oppdatering_pagaar) return {data:{pagaar:ROW.result.oppdatering_pagaar}};
   const pg={id:'p1',tidspunkt:new Date().toISOString(),fra_pott:false,dager_til:176,funn:{tekst:'- Det er meldt sporarbeid med buss for tog på strekningen 20.–21. juni.\\n- Nasjonalt trusselnivå er moderat.',kilder:[{url:'https://www.banenor.no',title:'Bane NOR'}]},
     artister:body.artister?{liste:body.artister,lagt_til:['Ny Artist'],fjernet:[],tekst:'- Ny Artist trekker et ungt publikum.',kilder:[]}:null,varsel:''};
   ROW.result.oppdatering_pagaar=pg; return {data:{pagaar:pg,oppdatering_kreditt:0}}; }
 if(body.action==='oppdater_hendelser'){ if(window.__feil2-- > 0) return {data:null,error:{context:{status:502,json:async()=>({error:'AI-tjenesten svarte ikke.'})}}};
   const pg=ROW.result.oppdatering_pagaar; const hs=ROW.result.hendelser.map(h=>h.nr===3?{...h,s:4,risiko:4*h.k}:h);
   hs.push({...ROW.result.hendelser[0],nr:hs.length+1,hendelse:'Forsinket hjemreise på grunn av buss for tog',kilde:'oppdatering'});
   const o={id:pg.id,tidspunkt:pg.tidspunkt,fullfort:new Date().toISOString(),dager_til:176,oppsummering:'Det er meldt buss for tog i perioden, som gir mer trafikk ved tømming. Trusselnivået er uendret.',funn:pg.funn,varsel:'',artister:pg.artister?{lagt_til:pg.artister.lagt_til,fjernet:[],tekst:pg.artister.tekst,kilder:[]}:null,endret:[3],hvorfor:{3:'Buss for tog gir mer trafikk ved tømming.'},lagt_til:[hs.length],risiko:{3:{f:[2,4,1,4],n:[4,4,2,4]}}};
   const {oppdatering_pagaar,...rest}=ROW.result; ROW.result={...rest,hendelser:hs,oppdateringer:[...(rest.oppdateringer||[]),o]};
   if(pg.artister) ROW.event={...ROW.event,artister:pg.artister.liste};
   return {data:{result:ROW.result,event:ROW.event,profiler:ROW.profiler,oppdatering:o}}; }
 return{data:{}} }}}}};""" % json.dumps(ROW)
async def main():
    srv=subprocess.Popen(["python3","-m","http.server","8807","-d","/home/claude/arros"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
    errs=[]
    async with async_playwright() as p:
        br=await p.chromium.launch(); ctx=await br.new_context(viewport={"width":1200,"height":1000})
        await ctx.add_init_script("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective));")
        async def route(r):
            u=r.request.url
            if "supabase-js" in u: await r.fulfill(body=STUB,content_type="application/javascript")
            elif "localhost" in u: await r.continue_()
            else: await r.fulfill(body="")
        await ctx.route("**/*",route)
        pg=await ctx.new_page(); pg.on("pageerror",lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:8807/ros.html?id=test"); await pg.wait_for_timeout(800)
        print("knapp finnes:", await pg.locator("#btn-oppdater").count())
        await pg.click("#btn-oppdater"); await pg.wait_for_timeout(300)
        print("teller:", await pg.inner_text("#op-teller"), "| tips:", (await pg.inner_text("#op-tips"))[:70], "| artister synlig:", await pg.is_visible("#op-artister"), "| kjøp:", await pg.is_visible("#op-kjop"))
        await pg.fill("#op-ny-artist","Ny Artist"); await pg.press("#op-ny-artist","Enter")
        await pg.locator("#oppdater").screenshot(path="/tmp/op1.png")
        await pg.click("#op-ok"); await pg.wait_for_timeout(200)
        await pg.check("#sb-ok"); await pg.click("#sb-send"); await pg.wait_for_timeout(1200)
        print("etter feil i steg 2: feil:", await pg.inner_text("#op-feil"), "| knapp:", await pg.inner_text("#op-ok"), "| artister skjult:", await pg.is_hidden("#op-artister"))
        await pg.click("#op-ok"); await pg.wait_for_timeout(1200)
        print("dialog åpen:", await pg.evaluate("document.getElementById('oppdater').open"), "| resultatvindu åpent:", await pg.evaluate("document.getElementById('op-resultat').open"))
        print("resultat:", (await pg.inner_text("#opr-innhold")).replace("\n"," / ")[:400])
        await pg.locator("#op-resultat").screenshot(path="/tmp/opr.png")
        await pg.locator("[data-vis-nr]").first.click(); await pg.wait_for_timeout(500)
        print("etter Vis: resultat lukket:", not await pg.evaluate("document.getElementById('op-resultat').open"), "| rad fremhevet:", await pg.evaluate("document.getElementById('tiltak-3').classList.contains('fremhev')"), "| merker:", await pg.locator(".op-merke").all_inner_texts())
        print("oppdateringer-seksjon:", await pg.locator(".panel.oppdatering").count(), "|", (await pg.locator(".panel.oppdatering").inner_text())[:300].replace("\n"," / "))
        await pg.locator(".panel.oppdatering").screenshot(path="/tmp/op2.png")
        await pg.click("#btn-oppdater"); await pg.wait_for_timeout(300)
        print("andre gang: teller:", await pg.inner_text("#op-teller"), "| kjøp synlig:", await pg.is_visible("#op-kjop"), "| knapp deaktivert:", await pg.is_disabled("#op-ok"), "| tidligere:", await pg.inner_text("#op-tidligere"))
        await pg.locator("#oppdater").screenshot(path="/tmp/op3.png")
        print("kall:", await pg.evaluate("window.__kall"), "| feil:", errs, "| csp:", await pg.evaluate("window.__csp"))
        await br.close()
    srv.terminate()
asyncio.run(main())
