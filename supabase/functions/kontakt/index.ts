// Arros – kontaktskjema på forsiden.
// Lagrer meldingen i kontakt_meldinger og sender den på e-post via Resend.
// Hemmeligheter (settes i Supabase → Edge Functions → Secrets, aldri i koden):
//   RESEND_API_KEY  – API-nøkkel fra resend.com
//   KONTAKT_EPOST   – adressen meldingene skal sendes til
//   KONTAKT_AVSENDER (valgfri) – f.eks. «Arros <kontakt@arros.events>» når domenet er verifisert i Resend.
//                    Uten denne brukes Resends testavsender, som bare kan sende til kontoeierens egen e-post.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const RESEND = Deno.env.get("RESEND_API_KEY");
const TIL = Deno.env.get("KONTAKT_EPOST");
const FRA = Deno.env.get("KONTAKT_AVSENDER") || "Arros <onboarding@resend.dev>";
const MAKS_PER_TIME = 5;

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
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const svar = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  try {
    if (req.method !== "POST") return svar(405, { error: "Bare POST." });
    const origin = req.headers.get("origin") ?? "";
    if (origin && !ALLOWED_ORIGINS.includes(origin) && !/^http:\/\/localhost(:\d+)?$/.test(origin)) return svar(403, { error: "Ikke tillatt." });

    const b = await req.json().catch(() => ({}));
    // Honningkrukke: feltet er skjult for mennesker. Fylt ut = robot. Svar «ok» uten å gjøre noe.
    if (str(b.nettsted, 200)) return svar(200, { ok: true });

    const navn = str(b.navn, 120), epost = str(b.epost, 200), melding = str(b.melding, 5000);
    if (!navn) return svar(400, { error: "Skriv navnet ditt." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(epost)) return svar(400, { error: "Sjekk e-postadressen." });
    if (melding.length < 5) return svar(400, { error: "Skriv en melding." });

    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    const ipHash = await sha256("arros-kontakt:" + ip);
    const siden = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await admin.from("kontakt_meldinger").select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash).gte("created_at", siden);
    if ((count ?? 0) >= MAKS_PER_TIME) return svar(429, { error: "Du har sendt mange meldinger. Prøv igjen om en time." });

    // Meldinger eldre enn 12 måneder slettes (se personvernerklæringen).
    const grense = new Date(Date.now() - 365 * 864e5).toISOString();
    await admin.from("kontakt_meldinger").delete().lt("created_at", grense);

    const { data: rad, error } = await admin.from("kontakt_meldinger")
      .insert({ navn, epost, melding, ip_hash: ipHash }).select("id").single();
    if (error) { console.error(error); return svar(500, { error: "Kunne ikke sende meldingen. Prøv igjen senere." }); }

    let sendt = false;
    if (RESEND && TIL) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FRA, to: [TIL], reply_to: epost,
          subject: `Ny melding fra arros.events: ${navn}`,
          text: `Navn: ${navn}\nE-post: ${epost}\n\n${melding}`,
          html: `<p><strong>Navn:</strong> ${esc(navn)}<br><strong>E-post:</strong> ${esc(epost)}</p><p style="white-space:pre-wrap">${esc(melding)}</p>`,
        }),
      });
      sendt = res.ok;
      if (!res.ok) console.error("Resend-feil", res.status, await res.text());
    } else console.warn("RESEND_API_KEY eller KONTAKT_EPOST mangler – meldingen er bare lagret.");
    if (sendt) await admin.from("kontakt_meldinger").update({ sendt: true }).eq("id", rad.id);

    return svar(200, { ok: true });
  } catch (e) {
    console.error(e);
    return svar(500, { error: "Uventet feil. Prøv igjen senere." });
  }
});
