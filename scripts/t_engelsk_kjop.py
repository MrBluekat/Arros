import asyncio, subprocess, time, json
from playwright.async_api import async_playwright
ROW=json.load(open("/tmp/an/row.json")); ROW.update(user_id="u1", status="ferdig", id="test", engelsk_ekstra=0); ROW.setdefault("title","Julemarked")
ROW.pop("logo_id",None); ROW["logo_data"]=None
hs=ROW["result"]["hendelser"][:5]
ROW["result"]["engelske"]=[{"id":f"e{i}","type":"avvikling","fp":"x","generert":"2026-12-19T06:00:00Z","event_summary":"x","hendelser":[],"omfang":None} for i in range(5)]
STUB="""window.supabase={createClient:()=>{const ROW=%s; if(location.search.includes('betalt=')) ROW.engelsk_ekstra=10;
const user={id:'u1',email:'ola@x.no',app_metadata:{provider:'email'},user_metadata:{full_name:'Ola'}};
function q(t){const s={select(){return s},eq(){return s},order(){return s},limit(){return s},update(){return s},insert:async()=>({error:null}),delete(){return s},
maybeSingle:async()=>t==='ros_analyses'?{data:ROW,error:null}:{data:{full_name:'Ola',role:'user',color_mode:'light'},error:null},then(ok){return ok({data:[],error:null})}};return s}
return{auth:{getSession:async()=>({data:{session:{user,access_token:'t'}}}),onAuthStateChange(){},signOut:async()=>({})},from:(t)=>q(t),
functions:{invoke:async()=>({data:{}})}}}};""" % json.dumps(ROW)
kall=[]
async def main():
    srv=subprocess.Popen(["python3","-m","http.server","8796","-d","/home/claude/arros"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
    errs=[]
    async with async_playwright() as p:
        br=await p.chromium.launch(); ctx=await br.new_context(viewport={"width":1200,"height":1000})
        async def route(r):
            u=r.request.url
            if "supabase-js" in u: await r.fulfill(body=STUB,content_type="application/javascript")
            elif "functions/v1/betaling" in u:
                if r.request.method=="OPTIONS": return await r.fulfill(status=200,headers={"access-control-allow-origin":"*","access-control-allow-headers":"*"})
                b=json.loads(r.request.post_data or "{}"); kall.append(b)
                out={"url":"http://localhost:8796/ros.html?id=test&betalt=k1","kjop_id":"k1"} if b.get("action")=="kjop_engelsk" else {"status":"betalt","produkt":"engelsk"}
                await r.fulfill(body=json.dumps(out),content_type="application/json",headers={"access-control-allow-origin":"*"})
            elif "localhost" in u: await r.continue_()
            else: await r.fulfill(body="")
        await ctx.route("**/*",route)
        pg=await ctx.new_page(); pg.on("pageerror",lambda e: errs.append(str(e)))
        pg.on("console",lambda m: errs.append(m.text) if "Content Security" in m.text else None)
        await pg.goto("http://localhost:8796/ros.html?id=test"); await pg.wait_for_timeout(800)
        await pg.click("#btn-engelsk"); await pg.wait_for_timeout(300)
        print("teller:", await pg.inner_text("#en-teller"), "| kjøpsboks:", await pg.is_visible("#en-kjop"), "| lag deaktivert:", await pg.is_disabled("#en-ok"))
        await pg.locator("#engelsk").screenshot(path="/tmp/en_kjop1.png")
        await pg.click("#en-kjop-knapp"); await pg.wait_for_url("**betalt=k1**"); await pg.wait_for_timeout(1500)
        print("etter retur: url", pg.url, "| åpent:", await pg.evaluate("document.getElementById('engelsk').open"))
        print("teller:", await pg.inner_text("#en-teller"), "| kjøpsboks:", await pg.is_visible("#en-kjop"), "| lag aktiv:", not await pg.is_disabled("#en-ok"), "| melding:", await pg.inner_text("#en-melding"))
        await pg.locator("#engelsk").screenshot(path="/tmp/en_kjop2.png")
        await pg.goto("http://localhost:8796/ros.html?id=test&avbrutt=k2"); await pg.wait_for_timeout(1000)
        print("avbrutt:", await pg.inner_text("#en-melding"))
        print("betaling-kall:", [k.get("action") for k in kall], kall[0]); print("feil:", errs); await br.close()
    srv.terminate()
asyncio.run(main())
