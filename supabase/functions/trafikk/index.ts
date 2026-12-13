// Arros – anonym trafikkstatistikk uten informasjonskapsler.
// POST { t: "v", id, sti, ref, w }  -> registrerer en sidevisning
// POST { t: "s", id, s }             -> oppdaterer tiden på siden (sekunder) for en visning
// Besøkende kjennes igjen bare innenfor ett døgn: hash av døgnsalt + IP + nettleser. IP lagres aldri.
// Kalles med navigator.sendBeacon, derfor uten innlogging (verify_jwt = false).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];
const EGNE_VERTER = ["arros.events", "www.arros.events", "mrbluekat.github.io"];
const SECRET = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, SECRET, { auth: { persistSession: false } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|monitor|curl|wget|python|axios|node-fetch/i;
const MAKS_PER_DOGN = 300; // sidevisninger per besøkende per døgn som telles

function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const osloDag = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });

function enhet(ua: string, bredde: number) {
  if (/ipad|tablet/i.test(ua) || (bredde >= 600 && bredde < 1024 && /android|mobile/i.test(ua))) return "Nettbrett";
  if (/mobi|iphone|android/i.test(ua) || (bredde > 0 && bredde < 600)) return "Mobil";
  return "Datamaskin";
}

function rensSti(v: unknown) {
  let s = typeof v === "string" ? v.split("?")[0].split("#")[0] : "/";
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/index\.html$/, "/").replace(/^\/Arros\//i, "/");
  return /^[\w\/.\-]{1,80}$/.test(s) ? s : "/annet";
}

function rensRef(v: unknown) {
  if (typeof v !== "string" || !v) return null;
  try {
    const h = new URL(v).hostname.replace(/^www\./, "").toLowerCase();
    if (!h || EGNE_VERTER.includes(h) || EGNE_VERTER.includes("www." + h)) return null;
    if (/(^|\.)google\./.test(h)) return "Google";
    if (/(^|\.)bing\.com$/.test(h)) return "Bing";
    if (/(^|\.)duckduckgo\.com$/.test(h)) return "DuckDuckGo";
    if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(h) || h === "l.facebook.com" || h === "m.facebook.com") return "Facebook";
    if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(h)) return "LinkedIn";
    if (/(^|\.)instagram\.com$/.test(h)) return "Instagram";
    return h.slice(0, 80);
  } catch { return null; }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const ok = () => new Response("{}", { headers });
  try {
    if (req.method !== "POST") return ok();
    const origin = req.headers.get("origin") ?? "";
    if (!ALLOWED_ORIGINS.includes(origin)) return ok();
    const ua = req.headers.get("user-agent") ?? "";
    if (!ua || BOT.test(ua)) return ok();
    const b = JSON.parse((await req.text()).slice(0, 2000) || "{}");
    const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : "";
    if (!id) return ok();

    if (b.t === "s") {
      const s = Math.max(0, Math.min(7200, Math.round(Number(b.s) || 0)));
      // Bare økning, og bare for visninger fra de siste 6 timene.
      await admin.from("besok").update({ sekunder: s }).eq("id", id).lt("sekunder", s)
        .gte("created_at", new Date(Date.now() - 6 * 3600_000).toISOString());
      return ok();
    }
    if (b.t !== "v") return ok();

    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "";
    const dag = osloDag();
    const besokende = (await sha256(`${SECRET}|${dag}|${ip}|${ua}`)).slice(0, 32);
    const { count } = await admin.from("besok").select("id", { count: "exact", head: true }).eq("besokende", besokende).eq("dag", dag);
    if ((count ?? 0) >= MAKS_PER_DOGN) return ok();
    await admin.from("besok").insert({
      id, dag, besokende, sti: rensSti(b.sti), henvisning: rensRef(b.ref), enhet: enhet(ua, Number(b.w) || 0),
    });
    // Rydding: rådata eldre enn 13 måneder slettes (sjelden, for å spare kall).
    if (Math.random() < 0.01) {
      await admin.from("besok").delete().lt("created_at", new Date(Date.now() - 400 * 864e5).toISOString());
    }
    return ok();
  } catch (e) {
    console.warn("trafikk", e instanceof Error ? e.message : e);
    return ok();
  }
});
