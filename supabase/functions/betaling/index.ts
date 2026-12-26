// Arros – betaling, rabattkoder og admin for pris og koder.
// Handlinger (POST { action, ... }):
//   pris            -> gjeldende pris (alle innloggede)
//   sjekk_kode      -> pris med rabattkode
//   kjop            -> gratis: gir analyse med en gang. Ellers: lager Stripe Checkout og returnerer url
//   kjop_engelsk    -> tillegg: 10 engelske sammendrag på kontoen, til bruk på alle analyser (fast pris, ingen rabattkoder)
//   kjop_oppdatering -> tillegg: 1 oppdatering av en ferdig analyse på kontoen (49 kr, ingen rabattkoder)
//   status          -> status for et kjøp (etter retur fra Stripe)
//   admin_*         -> bare for admin: oversikt, pris, nye og endrede koder, aktiv/inaktiv, slett ubrukt kode
// Hemmeligheter (Supabase → Edge Functions → Secrets): STRIPE_SECRET_KEY
// Vipps kobles på senere (leverandor: "vipps").
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const STRIPE_MIN_ORE = 300; // Stripes minstebeløp i NOK

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const ok = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown) => { const n = Math.round(Number(v)); return isFinite(n) ? n : NaN; };

async function innstillinger() {
  const { data, error } = await admin.from("innstillinger").select("*").eq("id", true).single();
  if (error || !data) throw new HttpError(500, "Fant ikke prisen.");
  return data as { pris_ore_eks_mva: number; mva_prosent: number };
}

const MAKS_ANTALL = 50;
// Tillegg med fast pris inkl. mva. De legges på kontoen og kan brukes på alle analysene.
//   engelsk:     10 engelske sammendrag for 59 kr
//   oppdatering: 1 oppdatering av en ferdig analyse (ny research før arrangementet) for 49 kr
const TILLEGG: Record<string, { total_ore: number; navn: string; beskrivelse: string; retur: string }> = {
  engelsk: { total_ore: 5900, navn: "10 engelske sammendrag – Arros", beskrivelse: "10 engelske sammendrag som kan brukes på alle analysene dine.", retur: "" },
  oppdatering: { total_ore: 4900, navn: "Oppdatering av ROS-analyse – Arros", beskrivelse: "Én oppdatering av en ferdig analyse med ny research før arrangementet. Kan brukes på alle analysene dine.", retur: "&oppdatering=1" },
};
const antallFra = (v: unknown) => Math.min(MAKS_ANTALL, Math.max(1, int(v) || 1));

// Pris for antall analyser. Prosent gjelder hele kjøpet, kronebeløp trekkes én gang, og gratis gir én analyse gratis.
function beregn(pris: number, mvaProsent: number, kode: any | null, antall = 1) {
  const sum = pris * antall;
  let rabatt = 0;
  if (kode?.type === "gratis") rabatt = pris;
  else if (kode?.type === "prosent") rabatt = Math.round(sum * Math.min(100, kode.verdi) / 100);
  else if (kode?.type === "belop") rabatt = Math.min(sum, kode.verdi);
  const netto = sum - rabatt;
  const mva = Math.round(netto * mvaProsent / 100);
  return { antall, enhetspris_ore: pris, pris_ore_eks_mva: sum, rabatt_ore: rabatt, netto_ore: netto, mva_ore: mva, total_ore: netto + mva, mva_prosent: mvaProsent };
}

function beskrivKode(k: any) {
  if (k.type === "gratis") return "én gratis analyse";
  if (k.type === "prosent") return `${k.verdi} % rabatt`;
  return `${(k.verdi / 100).toLocaleString("nb-NO")} kr rabatt`;
}

// Felles kontroll av feltene for ny og endret rabattkode.
function kodeFelt(b: any) {
  const kode = str(b.kode, 40).toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9ÆØÅ_-]{3,40}$/.test(kode)) throw new HttpError(400, "Koden må ha 3–40 tegn: bokstaver, tall, - eller _.");
  const type = ["prosent", "belop", "gratis"].includes(b.type) ? b.type : "";
  if (!type) throw new HttpError(400, "Velg type rabatt.");
  let verdi = 0;
  if (type === "prosent") { verdi = int(b.verdi); if (!(verdi >= 1 && verdi <= 100)) throw new HttpError(400, "Prosent må være 1–100."); }
  if (type === "belop") { verdi = int(b.verdi); if (!(verdi >= 100)) throw new HttpError(400, "Oppgi rabatt i kroner."); }
  const maks = b.maks_bruk === "" || b.maks_bruk == null ? null : int(b.maks_bruk);
  if (maks !== null && !(maks > 0)) throw new HttpError(400, "Maks antall bruk må være et positivt tall.");
  const perBruker = int(b.maks_per_bruker ?? 1);
  if (!(perBruker > 0)) throw new HttpError(400, "Antall per bruker må være minst 1.");
  const gyldig = str(b.gyldig_til, 10);
  if (gyldig && !/^\d{4}-\d{2}-\d{2}$/.test(gyldig)) throw new HttpError(400, "Ugyldig dato.");
  return {
    kode, type, verdi, maks_bruk: maks, maks_per_bruker: perBruker,
    gyldig_til: gyldig ? `${gyldig}T23:59:59+01:00` : null, notat: str(b.notat, 300) || null,
  };
}

// Finner og sjekker en rabattkode for denne brukeren. Kaster feil med forklaring hvis den ikke kan brukes.
async function hentKode(raw: unknown, userId: string) {
  const kode = str(raw, 40).toUpperCase().replace(/\s+/g, "");
  if (!kode) return null;
  const { data: k } = await admin.from("rabattkoder").select("*").eq("kode", kode).maybeSingle();
  if (!k || !k.aktiv) throw new HttpError(400, "Rabattkoden finnes ikke eller er ikke aktiv.");
  if (k.gyldig_til && Date.parse(k.gyldig_til) < Date.now()) throw new HttpError(400, "Rabattkoden har gått ut.");
  if (k.maks_bruk !== null && k.brukt >= k.maks_bruk) throw new HttpError(400, "Rabattkoden er brukt opp.");
  const { count } = await admin.from("kjop").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("rabattkode", kode).eq("status", "betalt");
  if ((count ?? 0) >= k.maks_per_bruker) throw new HttpError(400, "Du har allerede brukt denne rabattkoden.");
  return k;
}

async function stripe(path: string, params: Record<string, string>) {
  if (!STRIPE_KEY) throw new HttpError(503, "Kortbetaling er ikke satt opp ennå.");
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const j = await res.json();
  if (!res.ok) { console.error("Stripe-feil", res.status, JSON.stringify(j)); throw new HttpError(502, "Betalingen kunne ikke startes. Prøv igjen."); }
  return j;
}

// ---------------------------------------------------------------------------
async function handle(req: Request, user: any, b: any) {
  const { data: prof } = await admin.from("profiles").select("role, full_name, organization, ros_credits").eq("id", user.id).maybeSingle();
  const erAdmin = prof?.role === "admin";
  const inn = await innstillinger();

  switch (b.action) {
    case "pris":
      return { ...beregn(inn.pris_ore_eks_mva, inn.mva_prosent, null, antallFra(b.antall)), stripe: !!STRIPE_KEY, ros_credits: prof?.ros_credits ?? 0 };

    case "sjekk_kode": {
      const k = await hentKode(b.kode, user.id);
      if (!k) throw new HttpError(400, "Skriv inn en rabattkode.");
      return { ...beregn(inn.pris_ore_eks_mva, inn.mva_prosent, k, antallFra(b.antall)), kode: k.kode, beskrivelse: beskrivKode(k) };
    }

    case "kjop": {
      const k = await hentKode(b.kode, user.id);
      const p = beregn(inn.pris_ore_eks_mva, inn.mva_prosent, k, antallFra(b.antall));
      const leverandor = p.total_ore === 0 ? "gratis" : b.leverandor === "vipps" ? "vipps" : "stripe";
      if (leverandor === "vipps") throw new HttpError(400, "Vipps kommer snart. Bruk kort inntil videre.");
      if (leverandor === "stripe" && p.total_ore < STRIPE_MIN_ORE) throw new HttpError(400, "Beløpet etter rabatt er for lavt for kortbetaling.");
      const { data: kjop, error } = await admin.from("kjop").insert({
        user_id: user.id, epost: user.email, navn: prof?.full_name ?? null, organisasjon: prof?.organization ?? null,
        antall: p.antall, pris_ore_eks_mva: p.pris_ore_eks_mva, rabatt_ore: p.rabatt_ore, mva_ore: p.mva_ore, total_ore: p.total_ore,
        rabattkode: k?.kode ?? null, leverandor,
      }).select("id").single();
      if (error) { console.error(error); throw new HttpError(500, "Kunne ikke registrere kjøpet."); }

      if (leverandor === "gratis") {
        const { error: e2 } = await admin.rpc("fullfor_kjop", { p_kjop: kjop.id, p_ref: null });
        if (e2) { console.error(e2); throw new HttpError(500, "Kunne ikke gi deg analysen. Ta kontakt."); }
        return { gratis: true, kjop_id: kjop.id, antall: p.antall };
      }

      const origin = req.headers.get("origin") ?? "";
      const base = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin) ? origin : ALLOWED_ORIGINS[0];
      const sti = str(b.sti, 100).replace(/[^a-zA-Z0-9/_.-]/g, "") || "/panel.html";
      const navn = p.antall === 1 ? "ROS-analyse – Arros" : `${p.antall} ROS-analyser – Arros`;
      const beskrivelse = `${p.antall === 1 ? "Én ROS-analyse" : p.antall + " ROS-analyser"}. ${(p.netto_ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: 2 })} kr + ${p.mva_prosent} % mva` +
        (k ? `. Rabattkode ${k.kode}: ${beskrivKode(k)}` : "");
      const s = await stripe("checkout/sessions", {
        mode: "payment",
        locale: "nb",
        customer_email: user.email,
        client_reference_id: kjop.id,
        "metadata[kjop_id]": kjop.id,
        "payment_intent_data[metadata][kjop_id]": kjop.id,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "nok",
        "line_items[0][price_data][unit_amount]": String(p.total_ore),
        "line_items[0][price_data][product_data][name]": navn,
        "line_items[0][price_data][product_data][description]": beskrivelse,
        success_url: `${base}${sti}?betalt=${kjop.id}${b.start ? "&start=1" : ""}`,
        cancel_url: `${base}${sti}?avbrutt=${kjop.id}`,
      });
      await admin.from("kjop").update({ ekstern_id: s.id }).eq("id", kjop.id);
      return { url: s.url, kjop_id: kjop.id };
    }

    case "kjop_engelsk":
    case "kjop_oppdatering": {
      const produkt = b.action === "kjop_engelsk" ? "engelsk" : "oppdatering";
      const t = TILLEGG[produkt];
      const analyseId = str(b.analyse_id, 60);
      const { data: a } = await admin.from("ros_analyses").select("id, title, status, eksempel").eq("id", analyseId).eq("user_id", user.id).maybeSingle();
      if (!a || a.eksempel) throw new HttpError(404, "Fant ikke analysen.");
      if (a.status !== "ferdig") throw new HttpError(409, "Analysen må være ferdig før du kan kjøpe dette.");
      const mva = Math.round(t.total_ore * inn.mva_prosent / (100 + inn.mva_prosent));
      const netto = t.total_ore - mva;
      const { data: kjop, error } = await admin.from("kjop").insert({
        user_id: user.id, epost: user.email, navn: prof?.full_name ?? null, organisasjon: prof?.organization ?? null,
        antall: 1, pris_ore_eks_mva: netto, rabatt_ore: 0, mva_ore: mva, total_ore: t.total_ore,
        leverandor: "stripe", produkt, analyse_id: a.id,
      }).select("id").single();
      if (error) { console.error(error); throw new HttpError(500, "Kunne ikke registrere kjøpet."); }
      const origin = req.headers.get("origin") ?? "";
      const base = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin) ? origin : ALLOWED_ORIGINS[0];
      const tilbake = `${base}/ros.html?id=${encodeURIComponent(a.id)}${t.retur}`;
      const s = await stripe("checkout/sessions", {
        mode: "payment",
        locale: "nb",
        customer_email: user.email,
        client_reference_id: kjop.id,
        "metadata[kjop_id]": kjop.id,
        "payment_intent_data[metadata][kjop_id]": kjop.id,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "nok",
        "line_items[0][price_data][unit_amount]": String(t.total_ore),
        "line_items[0][price_data][product_data][name]": t.navn,
        "line_items[0][price_data][product_data][description]": `${t.beskrivelse} ` +
          `${(netto / 100).toLocaleString("nb-NO", { minimumFractionDigits: 2 })} kr + ${inn.mva_prosent} % mva`,
        success_url: `${tilbake}&betalt=${kjop.id}`,
        cancel_url: `${tilbake}&avbrutt=${kjop.id}`,
      });
      await admin.from("kjop").update({ ekstern_id: s.id }).eq("id", kjop.id);
      return { url: s.url, kjop_id: kjop.id };
    }

    case "status": {
      const { data } = await admin.from("kjop").select("status, antall, produkt, analyse_id").eq("id", str(b.kjop_id, 60)).eq("user_id", user.id).maybeSingle();
      const { data: p2 } = await admin.from("profiles").select("ros_credits").eq("id", user.id).maybeSingle();
      return { status: data?.status ?? "ukjent", antall: data?.antall ?? 1, produkt: data?.produkt ?? "analyse", ros_credits: p2?.ros_credits ?? 0 };
    }
  }

  // ----- Admin -----
  if (!String(b.action).startsWith("admin_")) throw new HttpError(400, "Ukjent handling.");
  if (!erAdmin) throw new HttpError(403, "Bare for administrator.");

  switch (b.action) {
    case "admin_oversikt": {
      const [{ data: koder }, { data: kjop }] = await Promise.all([
        admin.from("rabattkoder").select("*").order("created_at", { ascending: false }),
        admin.from("kjop").select("id, created_at, betalt_at, epost, navn, organisasjon, antall, produkt, pris_ore_eks_mva, total_ore, mva_ore, rabatt_ore, rabattkode, leverandor, status, betaling_ref, refundert_ore, refundert_at, analyser_trukket")
          .order("created_at", { ascending: false }).limit(5000),
      ]);
      return { innstillinger: inn, koder: koder ?? [], kjop: kjop ?? [], stripe: !!STRIPE_KEY };
    }
    case "admin_brukere": {
      // Alle brukere fra innloggingssystemet, med profil og antall analyser.
      const brukere: any[] = [];
      for (let side = 1; side <= 20; side++) {
        const { data, error } = await admin.auth.admin.listUsers({ page: side, perPage: 1000 });
        if (error) { console.error(error); throw new HttpError(500, "Kunne ikke hente brukerne."); }
        brukere.push(...data.users);
        if (data.users.length < 1000) break;
      }
      const [{ data: profiler }, { data: analyser }] = await Promise.all([
        admin.from("profiles").select("id, full_name, organization, role, ros_credits"),
        admin.from("ros_analyses").select("user_id").eq("eksempel", false),
      ]);
      const prof = new Map((profiler ?? []).map((p: any) => [p.id, p]));
      const antall = new Map<string, number>();
      for (const a of analyser ?? []) antall.set(a.user_id, (antall.get(a.user_id) ?? 0) + 1);
      return {
        brukere: brukere.map((u) => {
          const p: any = prof.get(u.id) ?? {};
          return {
            id: u.id, epost: u.email ?? "", navn: p.full_name ?? "", organisasjon: p.organization ?? "",
            admin: p.role === "admin", til_gode: p.ros_credits ?? 0, analyser: antall.get(u.id) ?? 0,
            opprettet: u.created_at, sist_innlogget: u.last_sign_in_at ?? null, bekreftet: !!u.email_confirmed_at,
            innlogging: (u.app_metadata?.providers ?? [u.app_metadata?.provider]).filter(Boolean),
          };
        }).sort((a, b) => String(b.sist_innlogget ?? "").localeCompare(String(a.sist_innlogget ?? ""))),
      };
    }
    case "admin_trafikk": {
      const dager = [1, 7, 30, 90, 365].includes(int(b.dager)) ? int(b.dager) : 30;
      // 1 = siste 24 timer (rullerende, søyler per time); ellers kalenderdager.
      const { data, error } = dager === 1
        ? await admin.rpc("trafikk_siste_24t")
        : await admin.rpc("trafikk_statistikk", { p_dager: dager });
      if (error) { console.error(error); throw new HttpError(500, "Kunne ikke hente trafikktall."); }
      return { dager, ...(data ?? {}) };
    }
    case "admin_pris": {
      const pris = int(b.pris_ore_eks_mva);
      if (!(pris >= 0 && pris <= 10_000_000)) throw new HttpError(400, "Ugyldig pris.");
      const { error } = await admin.from("innstillinger").update({ pris_ore_eks_mva: pris, updated_at: new Date().toISOString() }).eq("id", true);
      if (error) throw new HttpError(500, "Kunne ikke lagre prisen.");
      return { ok: true };
    }
    case "admin_ny_kode": {
      const felt = kodeFelt(b);
      const { error } = await admin.from("rabattkoder").insert(felt);
      if (error) throw new HttpError(400, error.code === "23505" ? "Koden finnes allerede." : "Kunne ikke lagre koden.");
      return { ok: true };
    }
    case "admin_endre_kode": {
      const id = str(b.id, 60);
      const { data: gml } = await admin.from("rabattkoder").select("kode, brukt").eq("id", id).maybeSingle();
      if (!gml) throw new HttpError(404, "Fant ikke koden.");
      const felt: any = kodeFelt(b);
      // Navnet på en kode som er brukt, kan ikke endres: kjøpene viser til koden med navn.
      if (gml.brukt > 0 && felt.kode !== gml.kode) throw new HttpError(400, "Koden er brukt og kan ikke få nytt navn. Lag heller en ny kode.");
      const { error } = await admin.from("rabattkoder").update(felt).eq("id", id);
      if (error) throw new HttpError(400, error.code === "23505" ? "Koden finnes allerede." : "Kunne ikke lagre endringene.");
      return { ok: true };
    }
    case "admin_kode_aktiv": {
      const { error } = await admin.from("rabattkoder").update({ aktiv: !!b.aktiv }).eq("id", str(b.id, 60));
      if (error) throw new HttpError(500, "Kunne ikke oppdatere koden.");
      return { ok: true };
    }
    case "admin_slett_kode": {
      const { data: k } = await admin.from("rabattkoder").select("brukt").eq("id", str(b.id, 60)).maybeSingle();
      if (!k) throw new HttpError(404, "Fant ikke koden.");
      if (k.brukt > 0) throw new HttpError(400, "Koden er brukt og kan bare deaktiveres.");
      await admin.from("rabattkoder").delete().eq("id", str(b.id, 60));
      return { ok: true };
    }
  }
  throw new HttpError(400, "Ukjent handling.");
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  try {
    if (req.method !== "POST") throw new HttpError(405, "Bare POST.");
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) throw new HttpError(401, "Du må være innlogget.");
    const b = await req.json().catch(() => ({}));
    return new Response(JSON.stringify(await handle(req, user, b)), { headers });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    return new Response(JSON.stringify({ error: e instanceof HttpError ? e.message : "Uventet feil." }), { status, headers });
  }
});
