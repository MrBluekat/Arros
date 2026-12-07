// Arros – AI-motor for ROS-analyser.
// Steg (kalles ett om gangen fra nettsiden, slik at hvert kall holder seg godt under tidsgrensen):
//   opprett    -> sjekker bekreftelse + kreditt, lagrer arrangementet, lager oppfølgingsspørsmål
//   analyser   -> lagrer svar, finner uønskede hendelser UTEN tiltak
//   tiltak     -> risikoreduserende og konsekvensreduserende tiltak + restrisiko (parallelle bolker)
//   oppsummer  -> sammendrag, akseptert risikonivå, beredskap
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  SYSTEM, TEMPLATE_VERSION, TOOL_SPORSMAL, TOOL_HENDELSER, TOOL_TILTAK, TOOL_OPPSUMMERING, sone,
} from "./mal.ts";

const MODEL = "claude-sonnet-5-5";
// USD per million tokens (Sonnet 5.5): input, output, 5-min cache-skriving, cache-treff
const PRICE = { in: 2, out: 10, cw: 2.5, cr: 0.1 };
const DISCLAIMER_VERSION = "2026-12-07.2";
const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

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

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// ---------------------------------------------------------------------------
// Claude
// ---------------------------------------------------------------------------
type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };

async function claude(opts: { context: string; prompt: string; tool: any; maxTokens: number }) {
  if (!ANTHROPIC_KEY) throw new HttpError(503, "AI er ikke satt opp ennå (mangler API-nøkkel).");
  const body = {
    model: MODEL,
    max_tokens: opts.maxTokens,
    // Fast instruks først, så arrangementet – begge caches, så gjentatte steg blir billigere.
    system: [
      { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
      { type: "text", text: opts.context, cache_control: { type: "ephemeral" } },
    ],
    tools: [opts.tool],
    tool_choice: { type: "tool", name: opts.tool.name },
    messages: [{ role: "user", content: opts.prompt }],
  };
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      const block = data.content?.find((c: any) => c.type === "tool_use");
      if (!block) throw new HttpError(502, "AI-svaret manglet strukturert innhold.");
      if (data.stop_reason === "max_tokens") throw new HttpError(502, "AI-svaret ble for langt. Prøv igjen.");
      return { input: block.input, usage: data.usage as Usage };
    }
    lastErr = `${res.status} ${await res.text()}`;
    // Prøv igjen ved overbelastning / rate limit
    if (![429, 500, 502, 503, 529].includes(res.status)) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  console.error("Claude-feil", lastErr);
  throw new HttpError(502, "AI-tjenesten svarte ikke som forventet. Prøv igjen om litt.");
}

function addUsage(prev: any, u: Usage) {
  const p = {
    input_tokens: (prev?.input_tokens ?? 0) + (u.input_tokens ?? 0),
    output_tokens: (prev?.output_tokens ?? 0) + (u.output_tokens ?? 0),
    cache_write_tokens: (prev?.cache_write_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    cache_read_tokens: (prev?.cache_read_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    calls: (prev?.calls ?? 0) + 1,
  };
  const usd = (p.input_tokens * PRICE.in + p.output_tokens * PRICE.out +
    p.cache_write_tokens * PRICE.cw + p.cache_read_tokens * PRICE.cr) / 1e6;
  return { ...p, cost_usd: Math.round(usd * 10000) / 10000 };
}

// ---------------------------------------------------------------------------
// Hjelpere
// ---------------------------------------------------------------------------
const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : Number(v) || 0);
const clamp15 = (v: unknown) => Math.min(5, Math.max(1, Math.round(num(v)) || 1));

function cleanEvent(e: any) {
  if (!e || typeof e !== "object") throw new HttpError(400, "Mangler arrangementsinformasjon.");
  const out = {
    navn: str(e.navn, 150),
    type: str(e.type, 80),
    dato_fra: str(e.dato_fra, 20),
    dato_til: str(e.dato_til, 20),
    tidspunkt: str(e.tidspunkt, 120),
    sted: str(e.sted, 200),
    miljo: str(e.miljo, 30),
    publikum: Math.max(0, Math.round(num(e.publikum))),
    malgruppe: str(e.malgruppe, 200),
    alkohol: str(e.alkohol, 60),
    elementer: Array.isArray(e.elementer) ? e.elementer.map((x: unknown) => str(x, 60)).filter(Boolean).slice(0, 20) : [],
    befaring: str(e.befaring, 60),
    erfaring: str(e.erfaring, 60),
    organisasjon: str(e.organisasjon, 1000),
    beskrivelse: str(e.beskrivelse, 4000),
  };
  for (const f of ["navn", "type", "sted", "miljo", "beskrivelse"] as const) {
    if (!out[f]) throw new HttpError(400, `Feltet «${f}» må fylles ut.`);
  }
  if (out.publikum < 1) throw new HttpError(400, "Oppgi forventet antall publikum.");
  return out;
}

function eventContext(row: any) {
  const e = row.event;
  const lines = [
    "## Arrangementet som skal analyseres",
    `Navn: ${e.navn}`,
    `Type: ${e.type}`,
    `Dato: ${e.dato_fra}${e.dato_til && e.dato_til !== e.dato_fra ? " – " + e.dato_til : ""}`,
    e.tidspunkt && `Tidspunkt / åpningstider: ${e.tidspunkt}`,
    `Sted: ${e.sted}`,
    `Innendørs/utendørs: ${e.miljo}`,
    `Forventet publikum (maks samtidig): ${e.publikum}`,
    e.malgruppe && `Målgruppe / alder: ${e.malgruppe}`,
    e.alkohol && `Alkohol: ${e.alkohol}`,
    e.elementer?.length && `Elementer på arrangementet: ${e.elementer.join(", ")}`,
    e.befaring && `Befaring av stedet: ${e.befaring}`,
    e.erfaring && `Gjennomført tidligere: ${e.erfaring}`,
    e.organisasjon && `Sikkerhetsorganisasjon (oppgitt av arrangør): ${e.organisasjon}`,
    "",
    "Beskrivelse fra arrangøren:",
    e.beskrivelse,
  ].filter((l) => l !== false && l !== undefined && l !== "");
  const qs = row.questions ?? [];
  const as = row.answers ?? {};
  if (qs.length) {
    lines.push("", "## Svar på oppfølgingsspørsmål");
    for (const q of qs) lines.push(`- ${q.tekst}\n  Svar: ${str(as[q.id], 1000) || "(ikke besvart)"}`);
  }
  return lines.join("\n");
}

async function getRow(id: string, userId: string) {
  const { data, error } = await admin.from("ros_analyses").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new HttpError(500, "Kunne ikke hente analysen.");
  if (!data) throw new HttpError(404, "Fant ikke analysen.");
  return data;
}

async function save(id: string, patch: Record<string, unknown>) {
  const { error } = await admin.from("ros_analyses").update(patch).eq("id", id);
  if (error) { console.error(error); throw new HttpError(500, "Kunne ikke lagre analysen."); }
}

function expectStatus(row: any, ...ok: string[]) {
  if (!ok.includes(row.status)) throw new HttpError(409, `Analysen er i steget «${row.status}» og kan ikke gjøre dette nå.`);
}

// ---------------------------------------------------------------------------
// Steg
// ---------------------------------------------------------------------------
async function opprett(userId: string, body: any) {
  const event = cleanEvent(body.event);

  // Bekreftelsen («Jeg forstår») må være gitt for gjeldende tekst i løpet av siste time.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: acc } = await admin.from("disclaimer_acceptances").select("id")
    .eq("user_id", userId).eq("version", DISCLAIMER_VERSION).gte("accepted_at", since).limit(1);
  if (!acc?.length) throw new HttpError(403, "Du må bekrefte ansvarsfraskrivelsen før du starter en ny analyse.");

  const { data: ok, error: credErr } = await admin.rpc("use_ros_credit", { p_user: userId });
  if (credErr) { console.error(credErr); throw new HttpError(500, "Kunne ikke sjekke tilgang."); }
  if (!ok) throw new HttpError(402, "Du må kjøpe en ROS-analyse før du kan starte.");

  const { data: row, error } = await admin.from("ros_analyses").insert({
    user_id: userId, title: event.navn, status: "sporsmal", event,
    model: MODEL, template_version: TEMPLATE_VERSION, disclaimer_version: DISCLAIMER_VERSION,
  }).select("*").single();
  if (error) { console.error(error); throw new HttpError(500, "Kunne ikke opprette analysen."); }

  try {
    const { input, usage } = await claude({
      context: eventContext(row),
      prompt: "Still 6–10 oppfølgingsspørsmål som du trenger svar på for å lage en god ROS-analyse for dette arrangementet. " +
        "Spør bare om det som faktisk påvirker risikoen og som ikke allerede er oppgitt. Prioriter det viktigste. " +
        "Bruk ja_nei eller valg der det passer, så det går raskt å svare.",
      tool: TOOL_SPORSMAL,
      maxTokens: 3000,
    });
    const questions = (input.sporsmal ?? []).slice(0, 12).map((q: any, i: number) => ({
      id: str(q.id, 20) || `q${i + 1}`,
      tekst: str(q.tekst, 400),
      hvorfor: str(q.hvorfor, 300),
      type: ["ja_nei", "valg", "tekst", "tall"].includes(q.type) ? q.type : "tekst",
      alternativer: Array.isArray(q.alternativer) ? q.alternativer.map((a: unknown) => str(a, 120)).slice(0, 8) : [],
    }));
    await save(row.id, { questions, usage: addUsage({}, usage) });
    return { id: row.id, questions };
  } catch (e) {
    // Analysen er opprettet og kreditten brukt – den kan fortsette senere.
    await save(row.id, { error: (e as Error).message });
    throw e;
  }
}

async function analyser(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "sporsmal", "analyserer");
  const answers: Record<string, string> = {};
  for (const q of row.questions ?? []) answers[q.id] = str(body.answers?.[q.id], 1000);
  row.answers = answers;
  await save(row.id, { answers, status: "analyserer", error: null });

  const { input, usage } = await claude({
    context: eventContext(row),
    prompt: "Steg 1 av 3: Svartmal og identifiser de uønskede hendelsene for dette arrangementet (DSB 2.1.5–2.1.7). " +
      "Del arrangementet inn i områder, og vurder hver hendelse UTEN tiltak. Dekk alle relevante kategorier, " +
      "men ta bare med hendelser som er relevante for nettopp dette arrangementet. 15–25 hendelser er passende. " +
      "Nummerer fra 1, og sorter etter kategori.",
    tool: TOOL_HENDELSER,
    maxTokens: 9000,
  });
  const hendelser = (input.hendelser ?? []).map((h: any, i: number) => {
    const s = clamp15(h.s), k = clamp15(h.k);
    return {
      nr: i + 1, kategori: str(h.kategori, 80), hendelse: str(h.hendelse, 200), arsak: str(h.arsak, 600),
      fase: str(h.fase, 40), omrade: str(h.omrade, 100), s, k, risiko: s * k, sone: sone(s, k),
      begrunnelse: str(h.begrunnelse, 600),
    };
  });
  if (hendelser.length < 5) throw new HttpError(502, "AI-en fant for få hendelser. Prøv igjen.");
  const result = { omrader: (input.omrader ?? []).map((o: unknown) => str(o, 100)), hendelser };
  await save(row.id, { result, status: "tiltak", usage: addUsage(row.usage, usage) });
  return { status: "tiltak", antall: hendelser.length };
}

async function tiltak(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "tiltak");
  const hendelser = row.result.hendelser as any[];
  const liste = (hs: any[]) => hs.map((h) =>
    `${h.nr}. [${h.kategori}] ${h.hendelse} – fase: ${h.fase}, område: ${h.omrade}. Årsak: ${h.arsak}. Uten tiltak: S=${h.s}, K=${h.k}.`).join("\n");

  // Bolker på 7 kjøres parallelt for å holde hvert kall kort.
  const bolker: any[][] = [];
  for (let i = 0; i < hendelser.length; i += 7) bolker.push(hendelser.slice(i, i + 7));
  const alle = `Alle hendelsene i analysen (for helhet):\n${liste(hendelser)}`;

  const svar = await Promise.all(bolker.map((b) => claude({
    context: eventContext(row) + "\n\n" + alle,
    prompt: "Steg 2 av 3: Foreslå tiltak og vurder restrisiko for disse hendelsene:\n\n" + liste(b) + "\n\n" +
      "For hver hendelse: 2–4 risikoreduserende tiltak (forebyggende, senker sannsynlighet) og 2–4 konsekvensreduserende " +
      "tiltak (skadebegrensende og beredskap, senker konsekvens). Vis til DSB-kapittel der det passer. " +
      "Sett så S og K etter tiltak. S etter kan aldri være høyere enn S før, og K etter aldri høyere enn K før. " +
      "Vær realistisk: tiltak fjerner sjelden risiko helt. Røde hendelser skal ned til gul eller grønn hvis det er praktisk mulig.",
    tool: TOOL_TILTAK,
    maxTokens: 7000,
  })));

  let usage = row.usage;
  const map = new Map<number, any>();
  for (const s of svar) {
    usage = addUsage(usage, s.usage);
    for (const v of s.input.vurderinger ?? []) map.set(Math.round(num(v.nr)), v);
  }
  const rens = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) }))
    .filter((t: any) => t.tiltak).slice(0, 6);
  const mangler: number[] = [];
  const oppdatert = hendelser.map((h) => {
    const v = map.get(h.nr);
    if (!v) { mangler.push(h.nr); return h; }
    const rr = rens(v.risikoreduserende), kr = rens(v.konsekvensreduserende);
    // Metoderegel: risikoreduserende senker bare S, konsekvensreduserende senker bare K.
    const s2 = rr.length ? Math.min(h.s, clamp15(v.s_etter)) : h.s;
    const k2 = kr.length ? Math.min(h.k, clamp15(v.k_etter)) : h.k;
    return { ...h, risikoreduserende: rr, konsekvensreduserende: kr, s_etter: s2, k_etter: k2,
      risiko_etter: s2 * k2, sone_etter: sone(s2, k2), kommentar: str(v.kommentar, 600) };
  });
  if (mangler.length) {
    await save(row.id, { usage });
    throw new HttpError(502, `AI-en ga ikke tiltak for hendelse ${mangler.join(", ")}. Prøv igjen.`);
  }
  await save(row.id, { result: { ...row.result, hendelser: oppdatert }, status: "oppsummerer", usage });
  return { status: "oppsummerer" };
}

async function oppsummer(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "oppsummerer");
  const hs = row.result.hendelser as any[];
  const tabell = hs.map((h) =>
    `${h.nr}. [${h.kategori}] ${h.hendelse}: før S${h.s}×K${h.k}=${h.risiko} (${h.sone}), etter S${h.s_etter}×K${h.k_etter}=${h.risiko_etter} (${h.sone_etter}). ` +
    `Risikoreduserende: ${h.risikoreduserende.map((t: any) => t.tiltak).join("; ")}. ` +
    `Konsekvensreduserende: ${h.konsekvensreduserende.map((t: any) => t.tiltak).join("; ")}.`).join("\n");

  const { input, usage } = await claude({
    context: eventContext(row),
    prompt: "Steg 3 av 3: Her er den ferdige analysen:\n\n" + tabell + "\n\n" +
      "Skriv sammendrag, forslag til akseptert risikonivå (DSB 2.1.2), de største risikoene, forutsetninger og avgrensninger, " +
      "og en beredskapsdel etter DSB kap. 20: roller, varsling (110 brann, 112 politi, 113 ambulanse/AMK; meldingen skal si hva " +
      "som har skjedd, omfang, tiltak og kontaktinfo), evakuering, brann, sanitet og kommunikasjon (talemeldinger, media, pårørende). " +
      "Ta med under forutsetninger hvis stedet ikke er befart, og anbefal befaring. Avslutt med konkrete neste steg for arrangøren.",
    tool: TOOL_OPPSUMMERING,
    maxTokens: 5000,
  });
  const arr = (xs: any, max = 400) => (Array.isArray(xs) ? xs : []).map((x: unknown) => str(x, max)).filter(Boolean).slice(0, 15);
  const b = input.beredskap ?? {};
  const oppsummering = {
    sammendrag: str(input.sammendrag, 3000),
    akseptert_risikoniva: str(input.akseptert_risikoniva, 1000),
    storste_risikoer: (input.storste_risikoer ?? []).map((n: unknown) => Math.round(num(n))).filter((n: number) => hs.some((h) => h.nr === n)).slice(0, 8),
    forutsetninger: arr(input.forutsetninger),
    avgrensninger: arr(input.avgrensninger),
    beredskap: {
      roller: (Array.isArray(b.roller) ? b.roller : []).map((r: any) => ({ rolle: str(r?.rolle, 100), oppgave: str(r?.oppgave, 400) })).filter((r: any) => r.rolle).slice(0, 12),
      varsling: arr(b.varsling), evakuering: arr(b.evakuering), brann: arr(b.brann),
      sanitet: arr(b.sanitet), kommunikasjon: arr(b.kommunikasjon),
    },
    neste_steg: arr(input.neste_steg),
    generert: new Date().toISOString(),
  };
  await save(row.id, { result: { ...row.result, ...oppsummering }, status: "ferdig", usage: addUsage(row.usage, usage) });
  return { status: "ferdig" };
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  try {
    if (req.method !== "POST") throw new HttpError(405, "Bare POST.");
    const auth = req.headers.get("Authorization") ?? "";
    const { data: { user } } = await admin.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) throw new HttpError(401, "Du må være innlogget.");

    const body = await req.json().catch(() => ({}));
    const steg: Record<string, (u: string, b: any) => Promise<unknown>> = { opprett, analyser, tiltak, oppsummer };
    const fn = steg[body.action];
    if (!fn) throw new HttpError(400, "Ukjent handling.");
    const out = await fn(user.id, body);
    return new Response(JSON.stringify(out), { headers });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    const msg = e instanceof HttpError ? e.message : "Uventet feil på serveren.";
    return new Response(JSON.stringify({ error: msg }), { status, headers });
  }
});
