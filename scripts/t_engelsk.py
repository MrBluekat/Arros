import asyncio, subprocess, time, json, sys, base64, io
from playwright.async_api import async_playwright
ROW=json.load(open("/tmp/an/row.json")); ROW.update(user_id="u1", status="ferdig", id="test"); ROW.setdefault("title","Julemarked")
ROW.pop("logo_id",None)
LANG = len(sys.argv)>1 and sys.argv[1]=="lang"
from PIL import Image; b=io.BytesIO(); Image.new("RGB",(400,150),"navy").save(b,"PNG"); ROW["logo_data"]="data:image/png;base64,"+base64.b64encode(b.getvalue()).decode() if LANG else None
w=lambda n: " ".join(["wordy"]*n)
hs=sorted(ROW["result"]["hendelser"],key=lambda h:(-h["risiko_etter"],-h["risiko"],h["nr"]))[:5]
EN={"fp":"x","event_summary": w(70) if LANG else "A Christmas market at Stevneplassen in Porsgrunn with stalls, food and a small stage. About 3,000 visitors are expected at peak, including families with children. Gas appliances are used in some food stalls, and the area is lit by temporary lighting after dark.",
 "hendelser":[{"nr":h["nr"],"title": w(8) if LANG else "Crowd crush near the stage","explanation": w(35) if LANG else "Dense crowds in front of the stage during the main show. Stewards monitor density, barriers and clear exit routes reduce the risk."} for h in hs],
 "medical_summary": w(45) if LANG else "The organiser plans more first aiders than recommended because the market is open for many hours. Nearest emergency department is about 15 minutes away.",
 "security_organisation": w(45) if LANG else "Security is provided by PSS Securitas with up to about 20 guards, plus hosts and volunteers."}
STUB="""window.supabase={createClient:()=>{const ROW=%s;const EN=%s;
const user={id:'u1',email:'ola@x.no',app_metadata:{provider:'email'},user_metadata:{full_name:'Ola'}};
function q(t){const s={select(){return s},eq(){return s},order(){return s},limit(){return s},update(){return s},insert:async()=>({error:null}),delete(){return s},
maybeSingle:async()=>t==='ros_analyses'?{data:ROW,error:null}:{data:{full_name:'Ola',role:'user',color_mode:'light'},error:null},then(ok){return ok({data:[],error:null})}};return s}
return{auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){},signOut:async()=>({})},from:(t)=>q(t),
functions:{invoke:async(n,{body})=>{await new Promise(r=>setTimeout(r,300));return body.action==='engelsk'?{data:{engelsk:EN}}:{data:{}}}}}}};""" % (json.dumps(ROW),json.dumps(EN))
async def main():
    srv=subprocess.Popen(["python3","-m","http.server","8792","-d","/home/claude/arros"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
    errs=[]
    async with async_playwright() as p:
        br=await p.chromium.launch(); ctx=await br.new_context(viewport={"width":1200,"height":900},accept_downloads=True)
        async def route(r):
            u=r.request.url
            if "supabase-js" in u: await r.fulfill(body=STUB,content_type="application/javascript")
            elif "localhost" in u: await r.continue_()
            else: await r.fulfill(body="")
        await ctx.route("**/*",route)
        pg=await ctx.new_page(); pg.on("pageerror",lambda e: errs.append(str(e)))
        pg.on("console",lambda m: errs.append(m.text) if "Content Security" in m.text or m.type=="error" else None)
        await pg.add_init_script("window.print=()=>{window.__printet=true}")
        await pg.goto("http://localhost:8792/ros.html?id=test"); await pg.wait_for_timeout(800)
        await pg.locator(".report-head").screenshot(path="/tmp/en_knapp.png")
        await pg.click("#btn-engelsk"); await pg.wait_for_timeout(200)
        await pg.click("#en-ok"); await pg.wait_for_timeout(100)
        await pg.locator("#engelsk").screenshot(path="/tmp/en_dialog.png")
        await pg.wait_for_timeout(600)
        print("printet:", await pg.evaluate("window.__printet"), "tittel:", await pg.title())
        await pg.emulate_media(media="print")
        pdf=f"/tmp/en_{'lang' if LANG else 'normal'}.pdf"
        await pg.pdf(path=pdf, format="A4", prefer_css_page_size=True)
        # Word
        await pg.emulate_media(media="screen")
        await pg.evaluate("window.dispatchEvent(new Event('afterprint'))")
        print("ark fjernet:", await pg.locator(".en-utskrift").count()==0)
        await pg.click("#btn-engelsk"); await pg.check("input[name=en-format][value=word]")
        async with pg.expect_download() as dl: await pg.click("#en-ok")
        d=await dl.value; docx=f"/tmp/en_{'lang' if LANG else 'normal'}.docx"; await d.save_as(docx); print("word:", d.suggested_filename)
        print("feil:", errs); await br.close()
    srv.terminate()
asyncio.run(main())
