// Arros – brukeren sletter sin egen konto fra kontrollpanelet.
// Sletter brukeren i Supabase Auth. Profil, ROS-analyser og bekreftelser slettes
// automatisk med (fremmednøkler med on delete cascade).
// Admin-kontoer kan ikke slettes her, så ingen låser seg ute ved et uhell.
// NB: Når betaling kommer, må kjøpsopplysninger som bokføringsloven krever, lagres
// et sted som ikke slettes med kontoen (5 år).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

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

Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const svar = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  try {
    if (req.method !== "POST") return svar(405, { error: "Bare POST." });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return svar(401, { error: "Du må være innlogget." });

    const b = await req.json().catch(() => ({}));
    if (String(b?.bekreft ?? "").trim().toUpperCase() !== "SLETT") return svar(400, { error: "Skriv SLETT for å bekrefte." });

    const { data: prof } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (prof?.role === "admin") return svar(403, { error: "Admin-kontoer kan ikke slettes her." });

    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) { console.error("Sletting feilet", error); return svar(500, { error: "Kunne ikke slette kontoen. Prøv igjen, eller ta kontakt." }); }
    console.log("Konto slettet", user.id);
    return svar(200, { ok: true });
  } catch (e) {
    console.error(e);
    return svar(500, { error: "Uventet feil. Prøv igjen senere." });
  }
});
