// Arros – AI-motor for ROS-analyser.
// Steg (kalles ett om gangen fra nettsiden, slik at hvert kall holder seg godt under tidsgrensen):
//   opprett    -> sjekker bekreftelse + kreditt, lagrer grunnlaget (type, artister, sted, dato)
//   research   -> nettsøk om artister/arrangementstype, stedet og datoen (parallelt)
//   detaljer   -> lagrer detaljer om arrangementet og lager oppfølgingsspørsmål
//   analyser   -> lagrer svar, finner uønskede hendelser UTEN tiltak
//   tiltak     -> risikoreduserende og konsekvensreduserende tiltak + restrisiko (parallelle bolker)
//   oppsummer  -> sammendrag, akseptert risikonivå, beredskap
//   kontroll   -> leser hele analysen opp mot arrangørens opplysninger og retter motsigelser før levering
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  SYSTEM, TEMPLATE_VERSION, TOOL_SPORSMAL, TOOL_HENDELSER, TOOL_TILTAK, TOOL_OPPSUMMERING, TOOL_DUPLIKATER, sone,
  KATEGORIER, FASER as FASER_LISTE, FASER_LOP, sorterRestrisiko, STORSTE_ANTALL,
} from "./mal.ts";
import { beregn, omregn, medBemanning, profilVerktoy, DELTAKERSANITET, TOOL_PROFILER } from "./sanitet.ts";
import { NIVAER, undertype, idrettKontekst } from "./idrett.ts";
import * as Lop from "./lop.ts";
import * as Bmm from "./bmm.ts";
const { LOP_TYPE } = Lop;
const { BMM_TYPE } = Bmm;
const faserFor = (e: any) => (e?.arrtype === LOP_TYPE ? FASER_LOP : FASER_LISTE);

// Hendelser lages i tre parallelle grupper, så hvert svar holder seg kort.
const KATEGORI_GRUPPER_STANDARD: string[][] = [
  ["Brann og eksplosjon"],
  ["HMS under opprigg, avvikling og nedrigg"],
  ["Publikum og folkemengde", "Innganger, utganger og kø", "Scene og artister", "Barn og sårbare grupper"],
  ["Midlertidige konstruksjoner", "Infrastruktur, strøm og samband", "Lyd og spesialeffekter", "Vær og klima"],
  ["Helse, rus og sanitet", "Kriminalitet, vold og overgrep", "Terror og tilsiktede handlinger", "Trafikk, adkomst og transport",
    "Mat, drikke og hygiene", "Overnatting og camping", "Personell og frivillige", "Andre hendelser"],
];
// Idrett: egen gruppe for utøvere (og supportere der det passer), scene flyttes til publikumsgruppen.
function kategoriGrupper(e: any): string[][] {
  // Løp, ritt og renn: egen gruppe for deltakere og løype; trafikk flyttes til publikumsgruppen fordi traseen går på vei.
  if (e?.arrtype === LOP_TYPE) return [
    ["Brann og eksplosjon"],
    ["HMS under opprigg, avvikling og nedrigg"],
    ["Deltakere og løype"],
    ["Trafikk, adkomst og transport", "Publikum og folkemengde", "Innganger, utganger og kø", "Barn og sårbare grupper", "Scene og artister"],
    KATEGORI_GRUPPER_STANDARD[3],
    KATEGORI_GRUPPER_STANDARD[4].filter((k) => k !== "Trafikk, adkomst og transport"),
  ];
  if (e?.arrtype !== "Idrettsarrangement") return KATEGORI_GRUPPER_STANDARD;
  const u = undertype(e.idrett?.undertype);
  return [
    ["Brann og eksplosjon"],
    ["HMS under opprigg, avvikling og nedrigg"],
    u?.supportere ? ["Utøvere og konkurranse", "Supportere og rivalisering"] : ["Utøvere og konkurranse"],
    ["Publikum og folkemengde", "Innganger, utganger og kø", "Barn og sårbare grupper", "Scene og artister"],
    KATEGORI_GRUPPER_STANDARD[3],
    KATEGORI_GRUPPER_STANDARD[4],
  ];
}

const MODEL = "claude-sonnet-5-5";
// USD per million tokens (Sonnet 5.5): input, output, 5-min cache-skriving, cache-treff. Nettsøk: per søk.
const PRICE = { in: 2, out: 10, cw: 2.5, cr: 0.1, search: 0.01 };
const DISCLAIMER_VERSION = "2026-12-07.2";
const ALLOWED_ORIGINS = ["https://arros.events", "https://www.arros.events", "https://mrbluekat.github.io"];
const MILJO = ["Innendørs", "Utendørs", "Under tak / midlertidig konstruksjon"];
// Byfest, messe og marked kan krysse av for flere, f.eks. «Innendørs og utendørs». Gyldige kombinasjoner skrives i fast rekkefølge.
const MILJO_GYLDIG = new Set(
  [1, 2, 3, 4, 5, 6, 7].map((m) => MILJO.filter((_, i) => m & (1 << i)))
    .map((v) => v.map((x, i) => (i ? x.toLowerCase() : x)).join(v.length > 2 ? ", " : " og ").replace(/, ([^,]*)$/, " og $1")),
);
const flereMiljo = (m: string) => !MILJO.includes(m);
// Stedsprofil fra «Mine steder» (js/steder.js). Kopieres inn i analysen når den opprettes.
const STED_FELT: [string, string][] = [
  ["omrader", "Områder på stedet"], ["kapasitet", "Godkjent kapasitet per oppsett"], ["innganger", "Innganger, utganger og rømningsveier"],
  ["nodetater", "Adkomst for nødetatene"], ["tekniske", "Brannanlegg og tekniske anlegg"], ["ordninger", "Faste ordninger på stedet"],
  ["utfordringer", "Kjente utfordringer og tidligere hendelser"], ["annet", "Annet om stedet"],
];
function cleanStedProfil(p: any) {
  if (!p || typeof p !== "object") return undefined;
  const navn = str(p.navn, 150);
  if (!navn) return undefined;
  const inn = p.felter && typeof p.felter === "object" ? p.felter : {};
  const felter = Object.fromEntries(STED_FELT.map(([id]) => [id, str(inn[id], 2000)]).filter(([, v]) => v));
  return { id: str(p.id, 60), navn, omrade: str(p.omrade, 200), miljo: str(p.miljo, 80), oppdatert: str(p.oppdatert, 40), felter };
}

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
type Usage = {
  input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number;
  server_tool_use?: { web_search_requests?: number };
};

async function anthropic(body: unknown) {
  if (!ANTHROPIC_KEY) throw new HttpError(503, "AI er ikke satt opp ennå (mangler API-nøkkel).");
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return await res.json();
    lastErr = `${res.status} ${await res.text()}`;
    if (![429, 500, 502, 503, 529].includes(res.status)) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  console.error("Claude-feil", lastErr);
  throw new HttpError(502, "AI-tjenesten svarte ikke som forventet. Prøv igjen om litt.");
}

// Fast instruks først, så arrangementet. Caching lønner seg bare når flere kall deler nøyaktig samme
// start (samme svarformat, instruks og kontekst). Svarformatet er en del av starten, så kall med eget
// svarformat som bare kjøres én gang, sendes uten cache (skriving til cache koster 1,25 × vanlig input).
const systemBlocks = (context: string, cache = true) => cache ? [
  { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
  { type: "text", text: context, cache_control: { type: "ephemeral" } },
] : [{ type: "text", text: SYSTEM }, { type: "text", text: context }];

// JSON-skjema for strukturerte svar: alle objekter lukkes, og tallgrenser fjernes
// (de håndheves i koden etterpå med clamp15 o.l.).
function toSchema(node: any): any {
  if (Array.isArray(node)) return node.map(toSchema);
  if (!node || typeof node !== "object") return node;
  const out: any = {};
  for (const [k, v] of Object.entries(node)) {
    if (["minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength"].includes(k)) continue;
    out[k] = toSchema(v);
  }
  if (out.type === "object") {
    out.additionalProperties = false;
    // Alle felt påkrevd – valgfrie felt (f.eks. alternativer, dsb) kommer da som tom liste / tom tekst.
    if (out.properties) out.required = Object.keys(out.properties);
  }
  return out;
}

// Strukturert svar via output_config.format (json_schema).
// Blir svaret for langt, prøves det én gang til med beskjed om å korte ned.
async function claude(opts: { context: string; prompt: string; tool: any; maxTokens: number; cache?: boolean }) {
  let prompt = opts.prompt;
  const usages: Usage[] = [];
  for (let forsok = 0; forsok < 2; forsok++) {
    const data = await anthropic({
      model: MODEL,
      max_tokens: opts.maxTokens,
      system: systemBlocks(opts.context, opts.cache !== false),
      output_config: { format: { type: "json_schema", schema: toSchema(opts.tool.input_schema) } },
      messages: [{ role: "user", content: prompt }],
    });
    usages.push(data.usage);
    if (data.stop_reason === "max_tokens") {
      console.warn("max_tokens nådd, prøver kortere", opts.tool.name);
      prompt = opts.prompt + "\n\nVIKTIG: Forrige svar ble for langt. Skriv vesentlig kortere: korte setninger, færre punkter, ingen gjentakelser.";
      continue;
    }
    if (data.stop_reason === "refusal") throw new HttpError(502, "AI-en ville ikke svare på denne forespørselen.");
    const text = (data.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
    try {
      return { input: JSON.parse(text), usage: sumUsage(usages) };
    } catch {
      console.error("Ugyldig JSON fra AI", text.slice(0, 500));
    }
  }
  // Forbruket fra mislykkede forsøk følger med feilen, så det kan telles med.
  const feil: any = new HttpError(502, "AI-en klarte ikke å fullføre dette steget. Trykk «Prøv igjen».");
  feil.usages = usages;
  throw feil;
}

// Parallelle kall med samme start kan ikke bruke hverandres cache før ett av svarene har startet.
// Et lite forvarmingskall (1 token svar) skriver cachen én gang, så resten av bolken leser den til 5 % av prisen.
// Selve kallene er uendret, så kvaliteten påvirkes ikke. Feiler forvarmingen, går bolken som før.
async function forvarm(context: string, tool: any): Promise<Usage | null> {
  try {
    const data = await anthropic({
      model: MODEL, max_tokens: 1, system: systemBlocks(context),
      output_config: { format: { type: "json_schema", schema: toSchema(tool.input_schema) } },
      messages: [{ role: "user", content: "Klargjør." }],
    });
    return data.usage ?? null;
  } catch (e) {
    console.warn("Forvarming av cache feilet, fortsetter uten", e instanceof Error ? e.message : e);
    return null;
  }
}

function sumUsage(us: Usage[]): Usage {
  return us.reduce((a, u) => ({
    input_tokens: a.input_tokens + (u?.input_tokens ?? 0),
    output_tokens: a.output_tokens + (u?.output_tokens ?? 0),
    cache_creation_input_tokens: (a.cache_creation_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0),
    cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0),
    server_tool_use: { web_search_requests: (a.server_tool_use?.web_search_requests ?? 0) + (u?.server_tool_use?.web_search_requests ?? 0) },
  }), { input_tokens: 0, output_tokens: 0 } as Usage);
}

// Redaksjonell gjennomgang av researchteksten (uten nettsøk): fjerner løsrevne sitater,
// egne formuleringer i førsteperson og markdown. Feiler den, brukes originalteksten.
const TOOL_VASK = {
  name: "research_vasket",
  input_schema: { type: "object", properties: { tekst: { type: "string" } }, required: ["tekst"] },
};
// Tegn på at teksten trenger redigering. Er teksten kort og uten slike tegn, hoppes vasken over.
const SKITTEN = /\b(jeg|vi|meg|oss|vår|våre)\b|\*\*|^#|\bArros\b|\bAI\b|kunstig intelligens|ikke (annonsert|omtalt|bekreftet)|https?:\/\//im;
async function vask(context: string, tema: string, tekst: string) {
  if (tekst.length <= 1500 && !SKITTEN.test(tekst)) return { tekst, usage: null };
  try {
    const { input, usage } = await claude({
      context,
      prompt: `Her er en research-tekst om ${tema} til en ROS-rapport:\n\n${tekst}\n\n` +
        "Rediger teksten slik at den kan stå i rapporten:\n" +
        "- Fjern setninger som er løsrevet fra sammenhengen eller ikke sier noe konkret om dette arrangementet " +
        "(f.eks. historiske rekorder, langsiktige trender eller statistikk uten forklaring). Tidligere hendelser, avbrudd, " +
        "evakueringer og avlysninger ved arrangementer på stedet skal alltid beholdes.\n" +
        "- Skriv upersonlig: aldri «jeg» eller «vi», og ikke nevn AI eller Arros.\n" +
        "- Fjern kommentarer om at arrangementet ikke er annonsert, omtalt eller bekreftet.\n" +
        "- Fjern egne vurderinger som ikke bygger på kilder (behold demografianslag merket «Anslag»).\n" +
        "- Ingen markdown. Bruk linjer som starter med «- ». Ikke legg til nye fakta.",
      tool: TOOL_VASK,
      maxTokens: 3000,
    });
    const ny = str(input.tekst, 6000);
    return { tekst: ny.length > 40 ? ny : tekst, usage };
  } catch (e) {
    console.warn("Vask av research feilet, bruker original", e instanceof Error ? e.message : e);
    const u = (e as any)?.usages;
    return { tekst, usage: u?.length ? sumUsage(u) : null };
  }
}

// Et svar som stoppet midt i et søk kan slutte med et søk uten resultat. Det kan ikke sendes tilbake, så det fjernes.
function utenAapneSok(content: any[]) {
  const ferdige = new Set((content ?? []).filter((c: any) => c.type === "web_search_tool_result").map((c: any) => c.tool_use_id));
  return (content ?? []).filter((c: any) => c.type !== "server_tool_use" || ferdige.has(c.id));
}

// Research med nettsøk. Returnerer tekst + kilder.
async function research(opts: { context: string; prompt: string; maxSearches: number }) {
  const messages: any[] = [{ role: "user", content: opts.prompt }];
  const usages: Usage[] = [];
  const texts: string[] = [];
  const kilder = new Map<string, string>();
  let siste: any = null;
  // Verktøylisten må være helt lik i alle kall i samme samtale, ellers avvises fortsettelsen (tenkeblokkene er knyttet til den).
  const verktoy = [{ type: "web_search_20250305", name: "web_search", max_uses: opts.maxSearches, user_location: { type: "approximate", country: "NO", timezone: "Europe/Oslo" } }];
  for (let round = 0; round < 4; round++) {
    const data = await anthropic({
      model: MODEL,
      max_tokens: 6000,
      system: systemBlocks(opts.context),
      tools: verktoy,
      messages,
    });
    usages.push(data.usage);
    siste = data;
    for (const c of data.content ?? []) {
      if (c.type === "text" && c.text) {
        texts.push(c.text);
        for (const cit of c.citations ?? []) if (cit.url) kilder.set(cit.url, cit.title || cit.url);
      }
    }
    // Lang søkerunde kan bli satt på pause – send svaret tilbake uendret for å fortsette.
    if (data.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: data.content }); continue; }
    break;
  }
  // Kom det ingen tekst (f.eks. fordi svaret stoppet midt i søkene), bes AI-en skrive oppsummeringen ut fra søkene den har gjort.
  if (!texts.join("").trim() && siste && siste.stop_reason !== "refusal") {
    console.warn("Nettsøk uten tekst, ber om oppsummering", JSON.stringify({ stop_reason: siste.stop_reason }));
    const data = await anthropic({
      model: MODEL,
      max_tokens: 4000,
      system: systemBlocks(opts.context),
      tools: verktoy,
      messages: [...messages, { role: "assistant", content: utenAapneSok(siste.content) },
        { role: "user", content: "Skriv nå oppsummeringen ut fra det du allerede har funnet. Ikke søk mer." }],
    }).catch((e: any) => { e.usages = usages; throw e; });
    usages.push(data.usage);
    siste = data;
    for (const c of data.content ?? []) {
      if (c.type === "text" && c.text) {
        texts.push(c.text);
        for (const cit of c.citations ?? []) if (cit.url) kilder.set(cit.url, cit.title || cit.url);
      }
    }
  }
  const tekst = texts.join("").trim();
  if (!tekst) {
    console.error("Tomt svar fra nettsøk", JSON.stringify({
      stop_reason: siste?.stop_reason,
      blokker: (siste?.content ?? []).map((c: any) => c.type + (c.content?.error_code ? ":" + c.content.error_code : "")),
    }));
    const e: any = new HttpError(502, "Nettsøket ga ikke noe svar. Prøv igjen.");
    e.usages = usages;
    throw e;
  }
  return {
    tekst: tekst.slice(0, 6000),
    kilder: [...kilder].slice(0, 12).map(([url, title]) => ({ url, title: String(title).slice(0, 200) })),
    usages,
  };
}

// Summerer forbruket for hele analysen, og per steg i usage.steg (så det går an å se hvor kostnaden ligger).
function addUsage(prev: any, u: Usage & { _steg?: string }, steg?: string) {
  const navn = u?._steg ?? steg;
  const st = { ...(prev?.steg ?? {}) };
  if (navn) {
    const g = st[navn] ?? { kall: 0, inn: 0, ut: 0, cache_skriv: 0, cache_les: 0, sok: 0, usd: 0 };
    const d = { inn: u.input_tokens ?? 0, ut: u.output_tokens ?? 0, cache_skriv: u.cache_creation_input_tokens ?? 0,
      cache_les: u.cache_read_input_tokens ?? 0, sok: u.server_tool_use?.web_search_requests ?? 0 };
    const usd = (d.inn * PRICE.in + d.ut * PRICE.out + d.cache_skriv * PRICE.cw + d.cache_les * PRICE.cr) / 1e6 + d.sok * PRICE.search;
    st[navn] = { kall: g.kall + 1, inn: g.inn + d.inn, ut: g.ut + d.ut, cache_skriv: g.cache_skriv + d.cache_skriv,
      cache_les: g.cache_les + d.cache_les, sok: g.sok + d.sok, usd: Math.round((g.usd + usd) * 10000) / 10000 };
  }
  const p = {
    input_tokens: (prev?.input_tokens ?? 0) + (u.input_tokens ?? 0),
    output_tokens: (prev?.output_tokens ?? 0) + (u.output_tokens ?? 0),
    cache_write_tokens: (prev?.cache_write_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    cache_read_tokens: (prev?.cache_read_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    web_searches: (prev?.web_searches ?? 0) + (u.server_tool_use?.web_search_requests ?? 0),
    calls: (prev?.calls ?? 0) + 1,
  };
  const usd = (p.input_tokens * PRICE.in + p.output_tokens * PRICE.out +
    p.cache_write_tokens * PRICE.cw + p.cache_read_tokens * PRICE.cr) / 1e6 + p.web_searches * PRICE.search;
  return { ...p, cost_usd: Math.round(usd * 10000) / 10000, ...(Object.keys(st).length ? { steg: st } : {}) };
}

// Dollarkurs fra Norges Bank (siste offisielle dagskurs), mellomlagret i 6 timer.
// Faller tilbake til siste kjente kurs, eller 11 kr hvis Norges Bank ikke svarer.
const RESERVEKURS = 11;
let kursCache: { kurs: number; hentet: number; dato: string } | null = null;
async function usdNok(): Promise<{ kurs: number; dato: string }> {
  if (kursCache && Date.now() - kursCache.hentet < 6 * 3600_000) return kursCache;
  try {
    const res = await fetch("https://data.norges-bank.no/api/data/EXR/B.USD.NOK.SP?lastNObservations=1&format=sdmx-json",
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const ds = j?.data?.dataSets?.[0] ?? j?.dataSets?.[0];
    const serie: any = Object.values(ds?.series ?? {})[0];
    const obs = serie?.observations ?? {};
    const sisteNokkel = Object.keys(obs).sort((a, b) => Number(a) - Number(b)).pop();
    const kurs = Number(sisteNokkel !== undefined ? obs[sisteNokkel]?.[0] : NaN);
    const tidVerdier = (j?.data?.structure ?? j?.structure)?.dimensions?.observation?.[0]?.values ?? [];
    const dato = String(tidVerdier[Number(sisteNokkel)]?.id ?? tidVerdier[tidVerdier.length - 1]?.id ?? "");
    if (!(kurs > 5 && kurs < 30)) throw new Error(`Ugyldig kurs ${kurs}`);
    kursCache = { kurs, hentet: Date.now(), dato };
    return kursCache;
  } catch (e) {
    console.warn("Fant ikke dollarkurs hos Norges Bank, bruker reserve", e instanceof Error ? e.message : e);
    return kursCache ?? { kurs: RESERVEKURS, dato: "" };
  }
}
function kostnadOre(us: Usage[], kurs: number) {
  let usd = 0;
  for (const u of us) {
    usd += ((u?.input_tokens ?? 0) * PRICE.in + (u?.output_tokens ?? 0) * PRICE.out +
      (u?.cache_creation_input_tokens ?? 0) * PRICE.cw + (u?.cache_read_input_tokens ?? 0) * PRICE.cr) / 1e6 +
      (u?.server_tool_use?.web_search_requests ?? 0) * PRICE.search;
  }
  return Math.ceil(usd * kurs * 100);
}

// ---------------------------------------------------------------------------
// Hjelpere
// ---------------------------------------------------------------------------
const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : Number(v) || 0);
const clamp15 = (v: unknown) => Math.min(5, Math.max(1, Math.round(num(v)) || 1));
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const ukedag = (s: string) => new Date(s + "T12:00:00Z").toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Oslo" });

// AI-en skriver kommentaren før koden regner ut sonen, og kan ta feil av grensene (f.eks. kalle risiko 5 grønn).
// Setninger som nevner en annen sone enn den som faktisk gjelder før eller etter tiltak, byttes ut med riktig sone.
const SONE_RE = /(^|[^\p{L}])(grønn|grønt|grønne|gul|gult|gule|rød|rødt|røde)\s+(sone|risiko)/iu;
function rettSone(tekst: string, soneFor: string, soneEtter: string) {
  if (!tekst) return tekst;
  const base = (f: string) => f.toLowerCase().startsWith("grø") ? "grønn" : f.toLowerCase().startsWith("gu") ? "gul" : "rød";
  let byttet = false;
  const setninger = tekst.split(/(?<=[.!?])\s+/).filter((s) => {
    const m = s.match(new RegExp(SONE_RE.source, "giu"));
    if (!m) return true;
    const feil = m.some((x) => { const f = base(x.replace(/^[^\p{L}]/u, "")); return f !== soneFor && f !== soneEtter; });
    if (feil) byttet = true;
    return !feil;
  });
  if (byttet) setninger.push(`Restrisikoen havner i ${soneEtter} sone.`);
  return setninger.join(" ");
}

function cleanIdrett(i: any) {
  const u = undertype(str(i?.undertype, 30));
  if (!u) throw new HttpError(400, "Velg hva slags idrettsarrangement det er.");
  const gren = str(i.gren, 100);
  if (!gren) throw new HttpError(400, "Skriv hvilken idrett eller gren det er.");
  const utovere = Math.max(0, Math.round(num(i.utovere)));
  if (utovere < 1) throw new HttpError(400, "Oppgi antall utøvere eller deltakere.");
  const niva = NIVAER.includes(i.niva) ? i.niva : "";
  if (!niva) throw new HttpError(400, "Velg nivå.");
  const inn = i.ekstra && typeof i.ekstra === "object" ? i.ekstra : {};
  // Ekstra felter lagres med navn, så rapporten kan vise dem uten å kjenne undertypen.
  const ekstra = u.felter.map((f) => ({ id: f.id, navn: f.navn, verdi: str(inn[f.id], 200) })).filter((f) => f.verdi);
  return { undertype: u.id, undertype_navn: u.navn, gren, utovere, niva, program: str(i.program, 200), ekstra };
}

// Løp, ritt og renn: samme form som idrett (utovere = antall deltakere). Felles felter + undertypens felter i «ekstra».
function cleanLop(i: any) {
  const u = Lop.undertype(str(i?.undertype, 30));
  if (!u) throw new HttpError(400, "Velg hva slags løp, ritt eller renn det er.");
  const gren = str(i.gren, 100);
  if (!gren) throw new HttpError(400, "Spesifiser løpet, rittet eller rennet.");
  const utovere = Math.max(0, Math.round(num(i.utovere)));
  if (utovere < 1) throw new HttpError(400, "Oppgi antall deltakere.");
  const niva = Lop.NIVAER.includes(i.niva) ? i.niva : "";
  if (!niva) throw new HttpError(400, "Velg nivå.");
  const inn = i.ekstra && typeof i.ekstra === "object" ? i.ekstra : {};
  const ekstra = Lop.alleFelter(u).map((f) => ({ id: f.id, navn: f.navn, verdi: str(inn[f.id], 200) })).filter((f) => f.verdi);
  // Steder med koordinater (start, mål, høyeste punkt) fra stedsøket. Brukes til vær og søk langs traseen.
  const tillatt = new Map(Lop.alleFelter(u).map((f) => [f.id, f.navn]));
  const punkter = (Array.isArray(i.punkter) ? i.punkter : []).map((x: any) => ({
    id: str(x?.id, 30), navn: tillatt.get(str(x?.id, 30)) ?? "", tekst: str(x?.tekst, 200), kommune: str(x?.kommune, 100), lat: num(x?.lat), lon: num(x?.lon),
  })).filter((x: any) => x.navn && x.tekst && x.lat > 57 && x.lat < 72 && x.lon > 3 && x.lon < 32).slice(0, 5);
  return { undertype: u.id, undertype_navn: u.navn, gren, utovere, niva, program: str(i.program, 200), ekstra, punkter };
}

// Byfest, messe og marked: samme form som idrett (utovere = boder, stands eller utstillere; niva = inngang).
function cleanBmm(i: any) {
  const u = Bmm.undertype(str(i?.undertype, 30));
  if (!u) throw new HttpError(400, "Velg om det er byfest, messe, marked eller annet.");
  const gren = str(i.gren, 100);
  if (!gren) throw new HttpError(400, "Spesifiser arrangementet.");
  const utovere = Math.max(0, Math.round(num(i.utovere)));
  const niva = Bmm.INNGANG.includes(i.niva) ? i.niva : "";
  if (!niva) throw new HttpError(400, "Velg inngang.");
  const inn = i.ekstra && typeof i.ekstra === "object" ? i.ekstra : {};
  const ekstra = u.felter.map((f) => ({ id: f.id, navn: f.navn, verdi: str(inn[f.id], 200) })).filter((f) => f.verdi);
  return { undertype: u.id, undertype_navn: u.navn, gren, utovere, niva, program: str(i.program, 200), ekstra };
}

// Arrangørens valg for deltakersanitet i steg 3 (som for DSB-beregningen: anbefalt, færre eller flere).
const DS_TALL = ["forstehjelpere", "sykepleiere", "leger", "ambulanser"] as const;
function cleanDeltakerValg(v: any) {
  if (!v || typeof v !== "object") return undefined;
  const valg = ["anbefalt", "faerre", "flere"].includes(v.valg) ? v.valg : "anbefalt";
  const ut: any = { valg };
  if (valg === "anbefalt") return ut;
  for (const k of DS_TALL) {
    if (v[k] === "" || v[k] === null || v[k] === undefined || !isFinite(Number(v[k])))
      throw new HttpError(400, "Oppgi planlagt antall for alt sanitetspersonell for deltakerne (0 hvis ingen).");
    ut[k] = Math.max(0, Math.min(500, Math.round(num(v[k]))));
  }
  ut.begrunnelse = str(v.begrunnelse, 1000);
  if (!ut.begrunnelse) throw new HttpError(400, "Begrunn hvorfor sanitetsbemanningen for deltakerne avviker fra anbefalingen.");
  return ut;
}

function rensDeltakersanitet(d: any) {
  if (!d || typeof d !== "object") return undefined;
  const n = (x: unknown) => Math.max(0, Math.min(500, Math.round(num(x))));
  return {
    grunnlag: str(d.grunnlag, 600),
    poster: (Array.isArray(d.poster) ? d.poster : []).slice(0, 20).map((x: any) => ({ sted: str(x?.sted, 120), bemanning: str(x?.bemanning, 200), utstyr: str(x?.utstyr, 200) }))
      .filter((x: any) => x.sted),
    forstehjelpere: n(d.forstehjelpere), sykepleiere: n(d.sykepleiere), leger: n(d.leger), ambulanser: n(d.ambulanser),
    begrunnelse: str(d.begrunnelse, 1000),
  };
}

function cleanGrunnlag(g: any) {
  if (!g || typeof g !== "object") throw new HttpError(400, "Mangler informasjon om arrangementet.");
  const arrtype = ["Musikkarrangement", "Idrettsarrangement", LOP_TYPE, BMM_TYPE].includes(g.arrtype) ? g.arrtype : "Annet";
  const a = g.adresse ?? {};
  const out = {
    navn: str(g.navn, 150),
    ansvarlig_selskap: str(g.ansvarlig_selskap, 150),
    ansvarlig_person: str(g.ansvarlig_person, 150),
    arrtype,
    annen_type: arrtype === "Annet" ? str(g.annen_type, 150) : "",
    artister: arrtype === "Musikkarrangement" && Array.isArray(g.artister)
      ? [...new Set(g.artister.map((x: unknown) => str(x, 100)).filter(Boolean))].slice(0, 40) : [],
    adresse: {
      tekst: str(a.tekst, 200), kommune: str(a.kommune, 100), fylke: str(a.fylke, 100),
      lat: num(a.lat), lon: num(a.lon), kilde: str(a.kilde, 40),
    },
    omrade: str(g.omrade, 200),
    miljo: MILJO.includes(g.miljo) || (g.arrtype === BMM_TYPE && MILJO_GYLDIG.has(g.miljo)) ? g.miljo : "",
    dato_fra: str(g.dato_fra, 10),
    dato_til: str(g.dato_til, 10) || str(g.dato_fra, 10),
    tidspunkt: str(g.tidspunkt, 120),
    idrett: arrtype === "Idrettsarrangement" ? cleanIdrett(g.idrett) : undefined,
    lop: arrtype === LOP_TYPE ? cleanLop(g.lop) : undefined,
    bmm: arrtype === BMM_TYPE ? cleanBmm(g.bmm) : undefined,
    sted_profil: cleanStedProfil(g.sted_profil),
  };
  if (!out.navn) throw new HttpError(400, "Gi arrangementet et navn.");
  if (arrtype === "Annet" && !out.annen_type) throw new HttpError(400, "Beskriv hva slags arrangement det er.");
  if (arrtype === "Musikkarrangement" && !out.artister.length) throw new HttpError(400, "Legg inn minst én artist.");
  if (!out.adresse.tekst || !out.adresse.lat || !out.adresse.lon) throw new HttpError(400, "Velg en gjenkjent adresse eller et sted fra listen.");
  if (!out.miljo) throw new HttpError(400, "Velg om arrangementet er innendørs, utendørs eller under tak.");
  if (!isDate(out.dato_fra) || !isDate(out.dato_til) || out.dato_til < out.dato_fra) throw new HttpError(400, "Sjekk datoene.");
  return out;
}

function cleanDetaljer(d: any) {
  if (!d || typeof d !== "object") throw new HttpError(400, "Mangler detaljer.");
  const out = {
    publikum: Math.max(0, Math.round(num(d.publikum))),
    malgruppe: str(d.malgruppe, 200),
    alkohol: str(d.alkohol, 60),
    aldersgrense: str(d.aldersgrense, 60),
    elementer: Array.isArray(d.elementer) ? d.elementer.map((x: unknown) => str(x, 80)).filter(Boolean).slice(0, 50) : [],
    befaring: str(d.befaring, 60),
    erfaring: str(d.erfaring, 60),
    organisasjon: str(d.organisasjon, 1000),
    beskrivelse: str(d.beskrivelse, 4000),
  };
  if (out.publikum < 1) throw new HttpError(400, "Oppgi forventet antall publikum.");
  if (out.beskrivelse.length < 20) throw new HttpError(400, "Beskriv arrangementet litt mer.");
  return out;
}

function eventContext(row: any) {
  const e = row.event;
  const type = e.arrtype === "Musikkarrangement" ? "Musikkarrangement"
    : e.arrtype === "Idrettsarrangement" ? `Idrettsarrangement: ${e.idrett?.undertype_navn} (${e.idrett?.gren})`
    : e.arrtype === LOP_TYPE ? `${LOP_TYPE}: ${e.lop?.undertype_navn} (${e.lop?.gren})`
    : e.arrtype === BMM_TYPE ? `${BMM_TYPE}: ${e.bmm?.undertype_navn} (${e.bmm?.gren})` : `Annet: ${e.annen_type}`;
  const lines: (string | false | undefined)[] = [
    "## Arrangementet som skal analyseres",
    `Navn: ${e.navn}`,
    `Type: ${type}`,
    e.artister?.length && `Artister: ${e.artister.join(", ")}`,
    `Sted: ${e.adresse.tekst}${e.adresse.kommune ? ", " + e.adresse.kommune + " kommune" : ""} (lat ${e.adresse.lat.toFixed(4)}, lon ${e.adresse.lon.toFixed(4)})`,
    e.omrade && `Område på stedet (oppgitt av arrangøren): ${e.omrade}. Adressen over er nærmeste adresse; selve arrangementet foregår i dette området.`,
    `Innendørs/utendørs: ${e.miljo}`,
    flereMiljo(e.miljo) && `Arrangementet foregår flere steder (${e.miljo.toLowerCase()}). Vurder hendelser for hver del, og publikumsflyten mellom dem ` +
      "(innganger og utganger mellom hall og uteområde, kø, rømning ut i et uteområde med mye folk, og vær som driver publikum inn).",
    `Dato: ${ukedag(e.dato_fra)}${e.dato_til !== e.dato_fra ? " – " + ukedag(e.dato_til) : ""}`,
    e.tidspunkt && `Tidspunkt / åpningstider: ${e.tidspunkt}`,
    e.publikum && `Forventet publikum totalt (maks samtidig, alle grupper): ${e.publikum}`,
    e.malgruppe && `Målgruppe / alder: ${e.malgruppe}`,
    e.aldersgrense && `Aldersgrense: ${e.aldersgrense}`,
    e.alkohol && `Alkoholservering: ${e.alkohol}${/^Ingen/i.test(e.alkohol) ? " (valget gjelder skjenking; arrangøren har ikke sagt noe om publikum som tar med egen alkohol)" : ""}`,
    e.elementer?.length && `Elementer på arrangementet: ${e.elementer.join(", ")}`,
    e.befaring && `Befaring av stedet: ${e.befaring}`,
    e.erfaring && `Gjennomført tidligere: ${e.erfaring}`,
    e.organisasjon && `Sikkerhetsorganisasjon (oppgitt av arrangør): ${e.organisasjon}`,
    e.beskrivelse && "\nBeskrivelse fra arrangøren:\n" + e.beskrivelse,
  ];
  const out = lines.filter(Boolean) as string[];
  if (e.arrtype === "Idrettsarrangement") out.push(...idrettKontekst(e.idrett));
  if (e.arrtype === LOP_TYPE) out.push(...Lop.lopKontekst(e.lop));
  if (e.arrtype === BMM_TYPE) out.push(...Bmm.bmmKontekst(e.bmm));
  const sp = e.sted_profil;
  if (sp) {
    out.push("", `## Stedsprofil fra arrangøren: ${sp.navn}`,
      "Arrangøren har lagret en grundig beskrivelse av stedet som brukes ved flere arrangementer. Den regnes som opplysninger fra arrangøren og går foran researchen. " +
      "Strider researchen mot stedsprofilen (f.eks. kapasitet eller antall nødutganger), skal avviket stå under forutsetninger. Kapasitet for andre oppsett enn dette arrangementet " +
      "skal ikke overføres. Det arrangøren har skrevet for dette arrangementet, går foran stedsprofilen.");
    if (sp.miljo) out.push(`Vanligvis: ${sp.miljo}`);
    for (const [id, navn] of STED_FELT) if (sp.felter?.[id]) out.push(`${navn}: ${sp.felter[id]}`);
  }
  const r = row.research ?? {};
  const deler: [string, string][] = [["arrangement", e.arrtype === "Musikkarrangement" ? "Artister og publikum" : e.arrtype === "Idrettsarrangement" ? "Idretten og deltakerne" : e.arrtype === LOP_TYPE ? "Løpet og deltakerne" : e.arrtype === BMM_TYPE ? "Arrangementet og publikum" : "Arrangementstypen"], ["lokasjon", "Stedet"], ["dato", "Dato, årstid og vær"], ["samtidig", "Samtidige hendelser"]];
  if (deler.some(([k]) => r[k]?.tekst)) {
    out.push("", "## Research fra nettsøk (bruk dette i vurderingene, men vær kritisk til kildene)",
      "Researchen ble laget før arrangøren fylte ut detaljene. Der anslag i researchen (f.eks. demografi, alkohol og rusbruk) strider mot det arrangøren har oppgitt over, gjelder arrangørens opplysninger.");
    for (const [k, t] of deler) if (r[k]?.tekst) out.push(`### ${t}`, r[k].tekst);
  }
  const mangler = deler.filter(([k]) => r.mangler?.includes(k)).map(([, t]) => t.toLowerCase());
  if (mangler.length) out.push("", `Researchen om ${mangler.join(", ")} kunne ikke fullføres. Det skal stå under forutsetninger at dette ikke er undersøkt på nettet ` +
    "og bør sjekkes av arrangøren. Ikke fyll hullet med antakelser.");
  const pp = row.profiler?.publikumsprofil;
  if (pp) {
    out.push("", "## Publikumsprofil (DSB vedlegg 3)");
    for (const [k, v] of Object.entries(pp)) if (v) out.push(`- ${k.replace(/_/g, " ")}: ${v}`);
  }
  for (const a of row.profiler?.artistprofiler ?? []) {
    out.push("", `## Artistprofil: ${a.artist} (DSB vedlegg 4)`);
    for (const [k, v] of Object.entries(a)) if (k !== "artist" && v) out.push(`- ${k.replace(/_/g, " ")}: ${v}`);
  }
  for (const [nokkel, tittel] of [["lagprofiler", "Lag- og supporterprofil"], ["deltakerprofiler", "Deltakerprofil"]]) {
    for (const a of row.profiler?.[nokkel] ?? []) {
      out.push("", `## ${tittel}: ${a.navn}`);
      for (const [k, v] of Object.entries(a)) if (k !== "navn" && v) out.push(`- ${k.replace(/_/g, " ")}: ${v}`);
    }
  }
  const san = row.sanitet;
  if (san?.total !== undefined) {
    const an = san.anbefaling;
    out.push("", `## Sanitetsberedskap (DSB vedlegg 2, bilag B)`,
      `Totalpoeng ${san.total}. Anbefalt: ${an.ambulanser} ambulanser, ${an.forstehjelpere} førstehjelpere, ${an.leger} leger, ${an.sykepleiere} sykepleiere` +
        `${an.egen_enhet ? ", egen enhet for sanitetsberedskap og ekstra utstyr" : ""}.`, ...(san.merknader ?? []).map((m: string) => `- ${m}`));
    // Avstand og type akuttmottak fra beregningen, så resten av analysen bruker samme kjøretid og samme sykehus.
    for (const l of (san.linjer ?? []).filter((x: any) => x.faktor === "I" || x.faktor === "J")) {
      out.push(`Faktor ${l.faktor} (${l.navn}): ${l.valg}${l.begrunnelse ? `. ${l.begrunnelse}` : ""}`);
    }
    out.push("Når analysen omtaler avstand eller kjøretid til akuttmottak, skal den stemme med faktor I og J over. Bygger faktor I på et anslag, skal det omtales som et anslag, ikke som ukjent eller ikke funnet.");
    const kv = san.kundevalg;
    if (kv) out.push(kv.valg === "anbefalt" ? "Arrangøren legger anbefalingen til grunn."
      : `Arrangøren planlegger ${kv.valg === "faerre" ? "FÆRRE" : "FLERE"} enn anbefalt: ` + (kv.ambulanser !== undefined
        ? `${kv.ambulanser} ambulanser, ${kv.forstehjelpere} førstehjelpere, ${kv.leger} leger og ${kv.sykepleiere} sykepleiere.`
        : `${kv.antall} sanitetspersonell.`) + ` Begrunnelse: ${kv.begrunnelse}`);
  }
  const ds = row.profiler?.deltakersanitet;
  if (ds) {
    out.push("", "## Sanitet for deltakerne (egen vurdering, i tillegg til sanitet for publikum)",
      `Anbefalt: ${ds.leger} leger, ${ds.sykepleiere} sykepleiere, ${ds.forstehjelpere} førstehjelpere og ${ds.ambulanser} ambulanser. ` +
        "Hjertestartere og mobile enheter står ved postene under.",
      ...(ds.poster ?? []).map((x: any) => `- ${x.sted}: ${x.bemanning}${x.utstyr ? ` (${x.utstyr})` : ""}`),
      `Begrunnelse: ${ds.begrunnelse}`);
    const kv = ds.kundevalg;
    if (kv) out.push(kv.valg === "anbefalt" ? "Arrangøren legger anbefalingen for deltakerne til grunn."
      : `Arrangøren planlegger ${kv.valg === "faerre" ? "FÆRRE" : "FLERE"} enn anbefalt for deltakerne: ${kv.leger} leger, ${kv.sykepleiere} sykepleiere, ` +
        `${kv.forstehjelpere} førstehjelpere og ${kv.ambulanser} ambulanser. Begrunnelse: ${kv.begrunnelse}`);
  }
  const qs = row.questions ?? [];
  const as = row.answers ?? {};
  if (qs.length && row.answers) {
    out.push("", "## Svar på oppfølgingsspørsmål");
    for (const q of qs) out.push(`- ${q.tekst}\n  Svar: ${str(as[q.id], 1000) || "(ikke besvart)"}`);
  }
  return out.join("\n");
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

// Værvarsel fra MET Norway hvis arrangementet er innen 9 dager. For løp hentes varsel også for start, mål og høyeste punkt.
async function varsel(e: any): Promise<string> {
  const dager = (Date.parse(e.dato_fra) - Date.now()) / 864e5;
  if (dager > 9 || Date.parse(e.dato_til) < Date.now() - 864e5) return "";
  const steder: { navn: string; lat: number; lon: number }[] = [{ navn: "Arrangementsstedet", lat: e.adresse.lat, lon: e.adresse.lon }];
  for (const p of e.lop?.punkter ?? []) {
    // Hopp over punkter som ligger nærmere enn ca. 2 km fra et punkt som allerede er med.
    if (steder.some((x) => Math.abs(x.lat - p.lat) < 0.02 && Math.abs(x.lon - p.lon) < 0.04)) continue;
    steder.push({ navn: `${p.navn} (${p.tekst})`, lat: p.lat, lon: p.lon });
  }
  const deler = (await Promise.all(steder.map((st) => varselPunkt(e, st.lat, st.lon).then((t) => t ? `${st.navn}:\n${t}` : "")))).filter(Boolean);
  return deler.length ? "Værvarsel fra MET Norway (yr):\n" + deler.join("\n") : "";
}
async function varselPunkt(e: any, lat: number, lon: number): Promise<string> {
  try {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Arros/1.0 https://arros.events" } });
    if (!res.ok) return "";
    const ts = (await res.json()).properties?.timeseries ?? [];
    const perDag = new Map<string, { min: number; max: number; vind: number; nedbor: number }>();
    for (const t of ts) {
      const dag = new Date(t.time).toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
      if (dag < e.dato_fra || dag > e.dato_til) continue;
      const d = t.data?.instant?.details ?? {};
      const p = t.data?.next_1_hours?.details?.precipitation_amount ?? 0;
      const v = perDag.get(dag) ?? { min: 99, max: -99, vind: 0, nedbor: 0 };
      v.min = Math.min(v.min, d.air_temperature ?? 99); v.max = Math.max(v.max, d.air_temperature ?? -99);
      v.vind = Math.max(v.vind, d.wind_speed ?? 0); v.nedbor += p;
      perDag.set(dag, v);
    }
    if (!perDag.size) return "";
    return [...perDag].map(([d, v]) =>
      `${d}: ${v.min.toFixed(0)} til ${v.max.toFixed(0)} °C, maks vind ${v.vind.toFixed(0)} m/s, nedbør ca. ${v.nedbor.toFixed(1)} mm`).join("\n");
  } catch { return ""; }
}

// ---------------------------------------------------------------------------
// Steg
// ---------------------------------------------------------------------------
async function opprett(userId: string, body: any) {
  const grunnlag = cleanGrunnlag(body.grunnlag);

  // Bekreftelsen («Jeg forstår») må være gitt for gjeldende tekst i løpet av siste time.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: acc } = await admin.from("disclaimer_acceptances").select("id")
    .eq("user_id", userId).eq("version", DISCLAIMER_VERSION).gte("accepted_at", since).limit(1);
  if (!acc?.length) throw new HttpError(403, "Du må bekrefte ansvarsfraskrivelsen før du starter en ny analyse.");

  const { data: ok, error: credErr } = await admin.rpc("use_ros_credit", { p_user: userId });
  if (credErr) { console.error(credErr); throw new HttpError(500, "Kunne ikke sjekke tilgang."); }
  if (!ok) throw new HttpError(402, "Du må kjøpe en ROS-analyse før du kan starte.");

  const { data: row, error } = await admin.from("ros_analyses").insert({
    user_id: userId, title: grunnlag.navn, status: "research", event: grunnlag,
    model: MODEL, template_version: TEMPLATE_VERSION, disclaimer_version: DISCLAIMER_VERSION,
  }).select("id").single();
  if (error) { console.error(error); throw new HttpError(500, "Kunne ikke opprette analysen."); }
  return { id: row.id };
}

async function researchSteg(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  // Deler som manglet etter to forsøk, kan kjøres én gang til med et enklere søk (body.mangler), så lenge kunden er i steg 2.
  const bareMangler = body.mangler === true && row.status === "detaljer" && Array.isArray(row.research?.mangler) && row.research.mangler.length > 0;
  if (row.status !== "research" && !bareMangler) return { status: row.status, research: row.research };
  const e = row.event;
  const ctx = eventContext(row);
  const idag = new Date().toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Oslo" });
  const felles = `Dagens dato er ${idag}. Søk på nettet og skriv en kort, saklig oppsummering på norsk (maks ca. 250 ord) som ` +
    `kan brukes i en ROS-analyse. Bruk korte avsnitt eller linjer som starter med «- ». Ingen overskrifter eller markdown. ` +
    `Ta bare med det du finner støtte for i kildene, og si tydelig fra hvis du ikke fant noe. Ikke legg inn egne vurderinger, ` +
    `antakelser eller gjetninger om risiko (unntak: det merkede demografianslaget). Risikomomentene du avslutter med skal bygge på det som ` +
    `faktisk ble funnet; ble det ikke funnet noe som tyder på en risiko, skal den ikke listes. Ikke ta med personopplysninger ` +
    `om privatpersoner, og ikke rykter om artisters privatliv som er uten betydning for sikkerheten. ` +
    `Arrangementet er ofte ikke annonsert ennå. Ikke let etter det, og ikke skriv at det ikke er annonsert, ikke er omtalt ` +
    `eller ikke er bekreftet. Ta det arrangøren oppgir som gitt. ` +
    `Skriv upersonlig, som i en fagrapport: aldri «jeg» eller «vi», og ikke nevn AI eller Arros. Skriv f.eks. «Det er hentet inn» og ` +
    `«Det ble ikke funnet dokumentasjon på …». Skriv med egne ord, ikke kopier setninger fra kildene. Hvert punkt skal gi mening for en ` +
    `leser som ikke har sett kilden, og det skal gå fram hva det betyr for arrangementet. Ikke ta med løsrevne statistikker, ` +
    `historiske rekorder eller langsiktige trender som ikke sier noe konkret om forholdene på arrangementsdagen.`;

  const prompts: Record<string, string> = {
    arrangement: e.arrtype === LOP_TYPE
      ? `Arrangementet er ${LOP_TYPE.toLowerCase()}: ${e.lop.undertype_navn}, ${e.lop.gren}, nivå ${e.lop.niva.toLowerCase()}, ` +
        `${e.lop.utovere} deltakere.${e.lop.ekstra.length ? " " + e.lop.ekstra.map((f: any) => `${f.navn}: ${f.verdi}`).join(". ") + "." : ""} ` +
        `${Lop.undertype(e.lop.undertype)?.research ?? ""} Søk også etter kjente risikoer ved denne typen løp, ritt eller renn generelt, gjerne norske ` +
        `eller nordiske erfaringer (f.eks. antall deltakere som får behandling per tusen, hjertestans og heteslag). Ta med det som finnes om traseen. ` +
        `Avslutt med de viktigste risikomomentene samlet. Lag også et begrunnet ANSLAG på publikumsdemografi (alder, kjønnsfordeling, typisk publikum, ` +
        `forventet rusbruk) for publikum langs løypa og i start og mål, merket «Anslag». Ikke skriv at demografi ikke er dokumentert. ${felles}`
      : e.arrtype === BMM_TYPE
      ? `Arrangementet er ${Bmm.undertype(e.bmm.undertype)?.navn.toLowerCase() ?? "byfest, messe eller marked"}: ${e.bmm.gren}, inngang: ${e.bmm.niva.toLowerCase()}` +
        `${e.bmm.utovere ? `, ca. ${e.bmm.utovere} boder, stands eller utstillere` : ""}.${e.bmm.ekstra.length ? " " + e.bmm.ekstra.map((f: any) => `${f.navn}: ${f.verdi}`).join(". ") + "." : ""} ` +
        `${Bmm.undertype(e.bmm.undertype)?.research ?? ""} Søk også etter kjente risikoer og hendelser ved denne typen arrangement generelt, gjerne norske eller nordiske. ` +
        `Avslutt med de viktigste risikomomentene samlet. Lag også et begrunnet ANSLAG på publikumsdemografi (alder, kjønnsfordeling, typisk publikum, ` +
        `forventet rusbruk og når på døgnet det er flest), merket «Anslag». Ikke skriv at demografi ikke er dokumentert. ${felles}`
      : e.arrtype === "Idrettsarrangement"
      ? `Arrangementet er et idrettsarrangement: ${e.idrett.undertype_navn}, ${e.idrett.gren}, nivå ${e.idrett.niva.toLowerCase()}, ` +
        `${e.idrett.utovere} utøvere eller deltakere.${e.idrett.ekstra.length ? " " + e.idrett.ekstra.map((f: any) => `${f.navn}: ${f.verdi}`).join(". ") + "." : ""} ` +
        `${undertype(e.idrett.undertype)?.research ?? ""} Søk også etter kjente risikoer og hendelser ved denne idretten generelt, gjerne norske eller nordiske. ` +
        `Avslutt med de viktigste risikomomentene samlet. Lag også et begrunnet ANSLAG på publikumsdemografi (alder, kjønnsfordeling, typisk publikum, ` +
        `forventet rusbruk) for dette arrangementet, merket «Anslag». Ikke skriv at demografi ikke er dokumentert. ${felles}`
      : e.arrtype === "Musikkarrangement"
      ? `Vurder risiko knyttet til artistene som skal opptre: ${e.artister.join(", ")}. For hver artist: sjanger og publikumsdemografi ` +
        `(alder, typisk publikum), typisk publikumsatferd (moshpit, crowdsurfing, trengsel foran scenen, rus), popularitet og forventet ` +
        `pågang, kjente hendelser ved artistens konserter (skader, trengsel, avbrudd, vold, trusler), og forhold ved showet som påvirker ` +
        `sikkerheten (pyro, oppfordring til stage diving, sene/uforutsigbare oppmøter). Avslutt med de viktigste risikomomentene samlet. ` +
        `PUBLIKUMSDEMOGRAFI: Dokumentert demografi for et kommende publikum finnes aldri, så ikke skriv at den mangler. Lag i stedet alltid ` +
        `et begrunnet ANSLAG per artist og samlet: aldersspenn og tyngdepunkt, kjønnsfordeling, typisk publikum (f.eks. familier, ` +
        `vennegjenger, par), og forventet rusbruk. Bygg anslaget på sjanger, karrierelengde, fanbase, publikum på artistens tidligere ` +
        `konserter, lignende artister og det arrangøren har oppgitt om målgruppe. Merk det tydelig som «Anslag». ${felles}`
      : `Arrangementstypen er: «${e.annen_type}». Finn kjente risikoer og typiske uønskede hendelser ved denne typen arrangement, ` +
        `gjerne fra norske eller nordiske erfaringer, veiledere og hendelser. Avslutt med de viktigste risikomomentene. ` +
        `Lag også et begrunnet ANSLAG på publikumsdemografi (alder, kjønnsfordeling, typisk publikum) for denne typen arrangement, ` +
        `merket «Anslag». Ikke skriv at demografi ikke er dokumentert. ${felles}`,
    lokasjon: `Undersøk stedet: ${e.adresse.tekst}${e.adresse.kommune ? ", " + e.adresse.kommune + " kommune" : ""} (lat ${e.adresse.lat.toFixed(4)}, ` +
      `lon ${e.adresse.lon.toFixed(4)})${e.omrade ? `. Selve arrangementsområdet er: «${e.omrade}». Bruk dette navnet i søkene` : ""}. ` +
      `Arrangementet er ${e.miljo.toLowerCase()}. Adressen er ofte bare den nærmeste adressen og kan høre til et bygg ved siden av arrangementsområdet. ` +
      (e.miljo === "Utendørs" ? "Forhold inne i bygninger på adressen (f.eks. vannlekkasje i en hall) er bare relevante hvis de sier noe om området ute. " : "") +
      `Tidligere arrangementer på stedet er viktigst, og skal søkes i to steg: 1) Finn ut hvilke festivaler, konserter og andre ` +
      `arrangementer som har vært holdt på stedet eller i området (søk f.eks. på områdets navn og stedsnavnet sammen med «festival» og ` +
      `«konsert»). 2) Søk deretter på HVERT arrangementsnavn du finner, sammen med stedsnavnet og ord som «evakuert», «avbrutt», ` +
      `«stanset», «avlyst», «uvær», «torden», «storm» og «trengsel» – og gjerne også på engelsk («evacuated», «cancelled»). ` +
      `Slike hendelser omtales ofte med «evakuert» eller «avbrutt» og ikke «avlyst», og noen ganger bare i utenlandske eller engelskspråklige ` +
      `medier. Ta med hva som skjedde, når, og hvorfor. Lokale aviser er gode kilder. Finn også kjente farer og forhold: flom og overvann, skred ` +
      `(kvikkleire, jord-, stein- og snøskred), stormflo, vind og eksponering, terreng, nærhet til vann, jernbane eller sterkt trafikkert vei, ` +
      `adkomst og kapasitet, avstand til nærmeste sykehus og legevakt, og tidligere hendelser på eller ved stedet. NVE, kommunen og lokale ` +
      `medier er gode kilder. ${/innendørs/i.test(e.miljo) ? "Finn også det som er kjent om bygget (kapasitet, rømning, tidligere hendelser). " : ""}${felles}`,
    dato: `Arrangementet er ${ukedag(e.dato_fra)}${e.dato_til !== e.dato_fra ? " – " + ukedag(e.dato_til) : ""} på ${e.adresse.tekst}` +
      `${e.adresse.kommune ? ", " + e.adresse.kommune : ""}. Beskriv typisk vær og klima på stedet på denne tiden av året (temperatur, nedbør, ` +
      `vind, dagslys og mørke, snø og is, varme), og om datoen er en helligdag, i en ferie, 17. mai eller i russetiden. ` +
      `Andre arrangementer og hendelser samme dag dekkes i en egen del; ikke ta dem med her. Arrangementet er ${e.miljo.toLowerCase()}. ` +
      `Oppgi normalverdier for akkurat denne tiden av året (f.eks. normal temperatur, nedbør og når det blir mørkt), helst fra ` +
      `Meteorologisk institutt eller Norsk klimaservicesenter, og si hva de betyr for publikum og gjennomføring. ${felles}`,
    samtidig: `Arrangementet er ${ukedag(e.dato_fra)}${e.dato_til !== e.dato_fra ? " – " + ukedag(e.dato_til) : ""} på ${e.adresse.tekst}` +
      `${e.adresse.kommune ? ", " + e.adresse.kommune + " kommune" : ""}${e.omrade ? ` (${e.omrade})` : ""}. Finn hendelser som skjer samtidig ` +
      `(samme dager og gjerne dagen før og etter) og som kan påvirke arrangementet: andre konserter, festivaler, idrettskamper og store ` +
      `arrangementer i kommunen og nabokommunene; markeringer, demonstrasjoner, statsbesøk og andre offisielle besøk; planlagte stengninger ` +
      `eller endringer i kollektivtrafikken (tog, T-bane, trikk, buss, ferje, f.eks. sporarbeid og buss for tog); veiarbeid og stengte veier; ` +
      `og andre forhold som kan gi stor pågang på politi, helsetjeneste, transport eller overnatting. Søk f.eks. på kommunens og byens ` +
      `arrangementskalender, kollektivselskapene (Vy, Ruter, Skyss, AtB, Kolumbus o.l.), Bane NOR og Statens vegvesen. Skriv hver hendelse ` +
      `som en linje som starter med «- » med navn, dato, sted og avstand til arrangementet der det er kjent, og hva det kan bety for arrangementet ` +
      `(f.eks. trafikk, adkomst, kapasitet hos nødetatene). Ta bare med hendelser som faktisk er kunngjort eller planlagt for disse datoene. ` +
      `Er datoen langt fram i tid, skal det sies kort at kalendere og ruteendringer ofte ikke er publisert ennå, og at dette bør sjekkes på nytt ` +
      `nærmere arrangementet. ${felles}`,
  };
  if (e.arrtype === LOP_TYPE && e.lop) {
    prompts.lokasjon = Lop.lokasjonPrompt(e, felles);
    prompts.dato += Lop.datoTillegg(e);
  }
  if (e.sted_profil) {
    prompts.lokasjon += ` Arrangøren har en stedsprofil for ${e.sted_profil.navn} (se over). Bruk ikke søk på det profilen allerede beskriver. ` +
      "Prioriter tidligere hendelser, avbrudd og evakueringer på stedet, naturfarer og opplysninger som kan stride mot profilen (f.eks. kapasitet), og si fra om slike avvik.";
  }
  const met = await varsel(e);
  if (met) prompts.dato += `\n\n${met}\nTa med varselet i oppsummeringen.`;

  const keys = bareMangler ? (row.research.mangler as string[]).filter((k) => k in prompts) : Object.keys(prompts);
  const tema: Record<string, string> = {
    arrangement: e.arrtype === "Musikkarrangement" ? "artistene og publikum" : e.arrtype === "Idrettsarrangement" ? "idretten, deltakerne og publikum" : e.arrtype === LOP_TYPE ? "løpet, traseen, deltakerne og publikum" : e.arrtype === BMM_TYPE ? "arrangementet, bodene og publikum" : "arrangementstypen",
    lokasjon: e.arrtype === LOP_TYPE ? "traseen og stedene langs den" : "arrangementsstedet", dato: "dato, årstid og vær", samtidig: "samtidige hendelser som kan påvirke arrangementet",
  };
  const kjor = async (k: string) => {
    const r = await research(bareMangler
      ? { context: ctx, prompt: prompts[k] + " VIKTIG: Gjør høyst 3 enkle søk på det viktigste, og skriv oppsummeringen kort.", maxSearches: 3 }
      : { context: ctx, prompt: prompts[k], maxSearches: k === "lokasjon" ? 8 : k === "samtidig" ? 6 : k === "dato" ? 2 : (k === "arrangement" && (e.artister.length > 3 || e.arrtype === "Idrettsarrangement" || e.arrtype === LOP_TYPE || e.arrtype === BMM_TYPE)) ? 6 : 4 });
    const v = await vask(ctx, tema[k], r.tekst);
    const merket = r.usages.map((u) => ({ ...u, _steg: `research_${k}` }));
    return { ...r, tekst: v.tekst, usages: v.usage ? [...merket, { ...v.usage, _steg: "vask" }] : merket };
  };
  let usage = row.usage ?? {};
  const svar = await Promise.allSettled(keys.map(kjor));
  // Deler som feilet, logges og prøves én gang til samtidig. Forbruket fra mislykkede forsøk telles med.
  const feilet = bareMangler ? [] : keys.map((_, i) => i).filter((i) => svar[i].status === "rejected");
  const melding = (g: any) => (g instanceof Error ? g.message : String(g));
  for (const i of feilet) {
    const g: any = (svar[i] as PromiseRejectedResult).reason;
    console.error("Research feilet, prøver igjen", keys[i], melding(g));
    (g?.usages ?? []).forEach((u: Usage) => (usage = addUsage(usage, u, "research")));
  }
  const nye = await Promise.allSettled(feilet.map((i) => kjor(keys[i])));
  nye.forEach((ny, j) => {
    const i = feilet[j];
    if (ny.status === "rejected") {
      const g: any = ny.reason;
      console.error("Research feilet igjen", keys[i], melding(g));
      (g?.usages ?? []).forEach((u: Usage) => (usage = addUsage(usage, u, "research")));
    }
    svar[i] = ny;
  });

  const resultat: Record<string, unknown> = bareMangler ? { ...row.research } : { tidspunkt: new Date().toISOString() };
  delete resultat.mangler;
  const feil: string[] = [];
  svar.forEach((s, i) => {
    if (s.status === "fulfilled") {
      s.value.usages.forEach((u) => (usage = addUsage(usage, u)));
      resultat[keys[i]] = { tekst: s.value.tekst, kilder: s.value.kilder };
    } else feil.push(keys[i]);
  });
  // Del-feil: fortsett med det vi har, og noter hva som mangler. Nettsiden prøver da én gang til med enklere søk (bareMangler),
  // og viser kunden en tydelig beskjed hvis noe fortsatt mangler.
  if (feil.length) resultat.mangler = feil;
  if (bareMangler) {
    await save(row.id, { research: resultat, usage });
    return { status: "detaljer", research: resultat, enkel: true };
  }
  if (feil.length === keys.length) { await save(row.id, { usage }); throw new HttpError(502, "Nettsøket feilet. Prøv igjen om litt."); }
  await save(row.id, { research: resultat, status: "detaljer", usage });
  return { status: "detaljer", research: resultat };
}

async function detaljer(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "detaljer", "sporsmal");
  row.event = { ...row.event, ...cleanDetaljer(body.detaljer) };
  await save(row.id, { event: row.event, error: null });
  const ctx = eventContext(row);
  const idrett = row.event.arrtype === "Idrettsarrangement" ? undertype(row.event.idrett?.undertype) : null;
  const lop = row.event.arrtype === LOP_TYPE ? Lop.undertype(row.event.lop?.undertype) : null;
  const bmm = row.event.arrtype === BMM_TYPE ? Bmm.undertype(row.event.bmm?.undertype) : null;
  const besvart = (row.event.idrett?.ekstra ?? row.event.lop?.ekstra ?? row.event.bmm?.ekstra ?? []).map((f: any) => `«${f.navn}» (svar: ${f.verdi})`);

  const [q, p] = await Promise.all([
    claude({
      context: ctx,
      prompt: "Still 5–8 oppfølgingsspørsmål som du trenger svar på for å lage en god ROS-analyse for dette arrangementet. " +
        "Bruk researchen (artister, stedet, datoen og samtidige hendelser) til å stille målrettede spørsmål. Prioriter det viktigste.\n" +
        "REGLER:\n- Ikke spør om noe arrangøren allerede har oppgitt over: type, artister, sted, innendørs/utendørs, dato, " +
        "publikumstall, målgruppe, aldersgrense, alkohol/skjenking, befaring, om det er gjennomført før, elementene som er krysset av, " +
        "sikkerhetsorganisasjon eller beskrivelsen. For idrettsarrangement gjelder det også undertype, idrett, antall utøvere, nivå, " +
        "program og de ekstra feltene under «Mal for idrettsarrangement». For løp, ritt og renn gjelder det også undertype, antall deltakere, nivå, " +
        "program og feltene under «Mal for løp, ritt og renn». For byfest, messe og marked gjelder det også undertype, antall boder eller stands, inngang, " +
        "program og feltene under «Mal for byfest, messe og marked». Det gjelder også alt som står i stedsprofilen fra arrangøren. Spør bare om detaljer som faktisk mangler.\n" +
        (besvart.length ? `- Disse er allerede besvart, og det skal ikke spørres om dem igjen, heller ikke med andre ord: ${besvart.join("; ")}.\n` : "") +
        "- Ikke spør om sanitetsbemanning; den håndteres for seg.\n" +
        "- Tyder researchen på at adressen hører til et bygg eller et annet sted enn der arrangementet foregår (f.eks. en hall når arrangementet er utendørs), " +
        "eller er det uklart hvor på stedet arrangementet er, skal første spørsmål avklare nøyaktig hvor arrangementet foregår.\n" +
        "- Spør om arrangøren kjenner til hendelser, avlysninger eller avbrudd ved tidligere arrangementer på stedet (f.eks. på grunn av vær), " +
        "med mindre det allerede er oppgitt. Lokal kunnskap finnes ofte ikke på nettet.\n" +
        "- Hvert spørsmål skal være kort (helst under 20 ord), skrevet i enkelt og naturlig språk, og spørre om ÉN ting. " +
        "Ikke slå sammen flere steder, tiltak eller forhold i samme spørsmål; still heller to spørsmål. Bruk bare fagord som passer arrangementstypen.\n" +
        "- Skriv slik en arrangør selv ville spurt en kollega: vanlige ord, verb framfor substantiver, og ingen tunge sammensetninger. " +
        "Unngå ord som «terskler», «beslutningspunkter», «kapasitet», «tiltaksplan» og «prosedyre» i spørsmålet; spør heller hva dere har bestemt, " +
        "hvem som gjør hva, eller hva som skjer hvis noe skjer. Eksempel: «Har dere bestemt når rennet skal forkortes eller avlyses på grunn av vær?» " +
        "(ikke «Hvilke vær- og siktterskler er fastsatt for å endre, forkorte eller avlyse rennet?»). Det samme gjelder forklaringen under (hvorfor): " +
        "én kort, enkel setning, f.eks. «Kulde, vind og dårlig sikt på fjellet kan gjøre det farlig for deltakerne.»\n" +
        "- Bruk ja_nei BARE for rene ja/nei-spørsmål («Er det …», «Finnes det …», «Skal det …»). Spør du om hva, hvilke, " +
        "hvordan eller hvor mye, bruk tekst (eller tall). Ikke kombiner et åpent spørsmål og et ja/nei-spørsmål i samme spørsmål.\n" +
        "- Bruk ja_nei eller valg der det passer. Ikke ta med alternativer som «Vet ikke», «Ukjent», «Ikke avklart» eller " +
        "lignende – «Ukjent» legges til automatisk.",
      tool: TOOL_SPORSMAL,
      maxTokens: 8000,
      cache: false,
    }),
    claude({
      context: ctx,
      prompt: (lop
        ? "Lag publikumsprofil etter DSB vedlegg 3 (for publikum langs løypa og i start og mål), deltakerprofil (én per gruppe deltakere, " +
          "f.eks. én per distanse når de er svært ulike) og en egen sanitetsvurdering for deltakerne (deltakersanitet), basert på arrangøren og researchen. " +
          "Deltakersaniteten er en faglig vurdering ut fra antall deltakere, distanse, terreng, vær og nivå; den skal dekke start, mål og løypa, " +
          "med hjertestartere plassert slik at en deltaker med hjertestans kan nås raskt (oppgis i utstyret for postene), og mobile enheter som egne poster der løypa går langt fra vei. " +
          "Har arrangøren oppgitt egen sanitet for deltakerne, skal den vurderes og tas med. Velg også"
        : bmm
        ? "Lag publikumsprofil etter DSB vedlegg 3, basert på arrangøren og researchen. Er arrangementet åpent over mange timer, beskriv også når på døgnet " +
          "publikum og beruselse er størst. Velg også"
        : idrett
        ? "Lag publikumsprofil etter DSB vedlegg 3" +
          (idrett.profil.includes("lag") ? ", lag- og supporterprofil (én per lag, leir eller fanmiljø som deltar; tom liste hvis ingen er kjent)" : "") +
          (idrett.profil.includes("deltaker") ? ", deltakerprofil (én per gruppe utøvere, ofte bare én)" : "") +
          ", basert på arrangøren og researchen. Velg også"
        : "Lag publikumsprofil etter DSB vedlegg 3 og artistprofil etter DSB vedlegg 4 (én per artist, tom liste hvis ikke " +
          "musikkarrangement), basert på arrangøren og researchen. Velg også") +
        " faktorene for sanitetsberegningen i DSB vedlegg 2, " +
        "bilag B (A, B, C, D, E, G, I, J og K). Publikumstall og årstid regnes ut automatisk. " +
        "Publikumsprofilen skal ALLTID være et begrunnet anslag: alder, kjønnsfordeling, gruppestørrelse, fysikk, oppførsel, " +
        "rusmidler og berusningsgrad skal fylles ut med et konkret anslag (f.eks. «Anslag: 30–55 år, tyngdepunkt rundt 40») ut fra " +
        "sjanger eller idrett, artistenes eller lagenes fanbase, målgruppen arrangøren oppga og lignende arrangementer. Skriv aldri at demografien er ukjent " +
        "eller ikke dokumentert. «ukjent» kan bare brukes på nivåfelt i artist-, lag- og deltakerprofilen der det ikke finnes noe grunnlag. " +
        (lop ? `For faktor A og B gjelder: ${lop.faktorA}. Faktorene gjelder bare publikum; sanitet for deltakerne regnes ikke med i faktor K eller noen annen faktor. ` : "") +
        (bmm ? `For faktor A og B gjelder: ${bmm.faktorA}. ` : "") +
        (idrett ? `For faktor A gjelder: ${idrett.faktorA}. Lege eller sanitet for utøverne (f.eks. ringside-lege) regnes ikke med i faktor K eller noen annen faktor. ` : "") +
        "Hold alle tekstfelt korte (maks 1–2 setninger).",
      tool: lop ? profilVerktoy(["deltaker"], true) : bmm ? profilVerktoy([]) : profilVerktoy(idrett ? idrett.profil : null),
      maxTokens: 12000,
      cache: false,
    }),
  ]);

  const questions = (q.input.sporsmal ?? []).slice(0, 10).map((x: any, i: number) => ({
    id: str(x.id, 20) || `q${i + 1}`,
    tekst: str(x.tekst, 400),
    hvorfor: str(x.hvorfor, 300),
    // Åpne spørsmål («Hvilken …», «Hva …», «Hvordan …») skal ha tekstsvar selv om AI-en har valgt ja/nei.
    type: ["ja_nei", "valg", "tekst", "tall"].includes(x.type)
      ? (x.type === "ja_nei" && /^\s*(hvilk|hva |hvordan|hvor (mange|mye|lang|stor)|når |hvem)/i.test(str(x.tekst, 400)) ? "tekst" : x.type)
      : "tekst",
    alternativer: (Array.isArray(x.alternativer) ? x.alternativer : []).map((a: unknown) => str(a, 120))
      .filter((a: string) => a && !/^(vet ikke|ukjent|usikker|ikke avklart|ikke bestemt)/i.test(a)).slice(0, 8),
  }));
  const profiler = {
    publikumsprofil: p.input.publikumsprofil ?? {},
    artistprofiler: Array.isArray(p.input.artistprofiler) ? p.input.artistprofiler.slice(0, 40) : [],
    ...(lop ? {
      deltakerprofiler: Array.isArray(p.input.deltakerprofiler) ? p.input.deltakerprofiler.slice(0, 10) : [],
      deltakersanitet: rensDeltakersanitet(p.input.deltakersanitet),
    } : {}),
    ...(idrett ? {
      lagprofiler: Array.isArray(p.input.lagprofiler) ? p.input.lagprofiler.slice(0, 10) : [],
      deltakerprofiler: Array.isArray(p.input.deltakerprofiler) ? p.input.deltakerprofiler.slice(0, 10) : [],
    } : {}),
  };
  const sanitet = beregn(p.input.sanitetsfaktorer, row.event.publikum, row.event.dato_fra);
  let usage = addUsage(row.usage, q.usage, "sporsmal");
  usage = addUsage(usage, p.usage, "profiler");
  await save(row.id, { questions, profiler, sanitet, status: "sporsmal", usage });
  return { status: "sporsmal", questions, sanitet, deltakersanitet: profiler.deltakersanitet ?? null };
}

async function analyser(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "sporsmal", "analyserer");
  const answers: Record<string, string> = {};
  for (const q of row.questions ?? []) answers[q.id] = str(body.answers?.[q.id], 1000);
  row.answers = answers;

  // Arrangørens justering av faktorene i sanitetsberegningen
  if (row.sanitet?.total !== undefined && body.sanitet_faktorer) {
    row.sanitet = omregn(row.sanitet, body.sanitet_faktorer, row.event.publikum, row.event.dato_fra);
  }
  // Kundens valg om sanitetsbemanning
  if (row.sanitet?.total !== undefined && body.sanitet_valg) {
    const v = body.sanitet_valg;
    const valg = ["anbefalt", "faerre", "flere"].includes(v.valg) ? v.valg : "anbefalt";
    const kundevalg: any = { valg };
    if (valg !== "anbefalt") {
      for (const k of ["ambulanser", "forstehjelpere", "leger", "sykepleiere"]) {
        if (v[k] === "" || v[k] === null || v[k] === undefined || !isFinite(Number(v[k])))
          throw new HttpError(400, "Oppgi planlagt antall for alle fire typer sanitetspersonell.");
        kundevalg[k] = Math.max(0, Math.round(num(v[k])));
      }
      kundevalg.begrunnelse = str(v.begrunnelse, 1000);
      if (!kundevalg.begrunnelse) throw new HttpError(400, "Begrunn hvorfor sanitetsbemanningen avviker fra anbefalingen.");
    }
    row.sanitet = medBemanning({ ...row.sanitet, kundevalg }, row.event.publikum, row.event.dato_fra);
  }
  // Arrangørens valg for deltakersanitet (løp, ritt og renn)
  const erLop = row.event.arrtype === LOP_TYPE && row.profiler?.deltakersanitet;
  if (erLop && body.deltaker_valg) row.profiler = { ...row.profiler, deltakersanitet: { ...row.profiler.deltakersanitet, kundevalg: cleanDeltakerValg(body.deltaker_valg) } };
  await save(row.id, { answers, sanitet: row.sanitet ?? {}, profiler: row.profiler ?? {}, status: "analyserer", error: null });

  const ctx = eventContext(row);
  // Grupper som allerede er ferdige fra et tidligere forsøk (lagret i result._delvis), kjøres ikke på nytt.
  const delvis: any = row.result?._delvis ?? {};
  const lagret: Record<string, any> = delvis.grupper ?? {};
  // Deltakersaniteten ble laget før oppfølgingsspørsmålene var besvart. Den oppdateres med svarene, parallelt med hendelsene.
  const dsOppdatering = erLop && !delvis.ds ? claude({
    context: ctx,
    prompt: "Oppdater sanitetsvurderingen for deltakerne (deltakersanitet) ut fra svarene på oppfølgingsspørsmålene, f.eks. nøyaktig start- og målområde, " +
      "tilleggsløp og barneløp, hjertestartere og samband. Behold det som fortsatt stemmer. Bruk stedsnavnene fra svarene. Alle løp skal dekkes, også tilleggsløp " +
      "med egen trasé eller eget målområde. Arrangørens eget valg av bemanning (hvis oppgitt) skal ikke endres; dette er anbefalingen. Hold tekstene korte.",
    tool: { name: "deltakersanitet", input_schema: { type: "object", properties: { deltakersanitet: DELTAKERSANITET }, required: ["deltakersanitet"] } },
    maxTokens: 5000,
    cache: false,
  }).catch((e: any) => {
    console.warn("Oppdatering av deltakersanitet feilet, beholder den gamle", e instanceof Error ? e.message : e);
    return e?.usages?.length ? { input: {}, usage: sumUsage(e.usages) } : null;
  }) : Promise.resolve(null);
  // Hver gruppe får et svarformat som bare tillater gruppens kategorier. Det hindrer at hendelser havner i
  // feil kategori (og at kategorier faller ut), men gjør at gruppene ikke kan dele cache.
  const grupper = kategoriGrupper(row.event);
  const svar = await Promise.allSettled(grupper.map((gruppe, gi) => lagret[gi] ? Promise.resolve({ input: lagret[gi], usage: null as any }) : claude({
    context: ctx,
    prompt: "Steg 1 av 3: Svartmal og identifiser uønskede hendelser for dette arrangementet (DSB 2.1.5–2.1.7), " +
      `men BARE innenfor disse kategoriene: ${gruppe.join(", ")}.\n` +
      "Vurder hver hendelse UTEN tiltak. Bruk researchen, publikums- og artistprofilen og svarene aktivt. " +
      "Følg reglene for S og K i instruksen: S og K skal gjelde samme utfall, del hendelser med svært ulike utfall i to, og la " +
      "publikums- og artistprofilen veie tungt i S. Begrunnelsen skal vise hva i profil, research eller svar som ligger bak S. " +
      (gruppe.includes("Brann og eksplosjon") && row.event.arrtype === LOP_TYPE
        ? "Lag 3–8 konkrete brannhendelser etter reglene for brann og brannvern: én hendelse per sted eller kilde (startområde, målområde, telt, matstasjoner, kjøretøy, aggregat, gass, boder, el-anlegg osv.), og bare de som faktisk kan forekomme på dette arrangementet. "
        : gruppe.includes("Deltakere og løype")
        ? "Lag 8–14 konkrete hendelser for deltakerne langs hele traseen (start, løypa, matstasjoner og mål), med de faste scenariene i malen. "
        : gruppe.includes("Brann og eksplosjon")
        ? "Lag 8–14 konkrete brannhendelser etter reglene for brann og brannvern: én hendelse per sted eller kilde (scene, tribune, telt, kjøretøy, aggregat, gass, boder, pyro, el-anlegg, avfall, camping osv.), og bare de som kan forekomme på dette arrangementet. "
        : gruppe.includes("HMS under opprigg, avvikling og nedrigg")
        ? "Lag 8–14 konkrete HMS-hendelser for mannskap, frivillige og innleide etter reglene for HMS, fordelt på opprigg, avvikling og nedrigg. "
        : "Ta med alle hendelser som er relevante for nettopp dette arrangementet: 6–12 hendelser for disse kategoriene. Det er bedre med litt for mange enn for få. ") +
      (gruppe.includes("Vær og klima") ? "Hver naturfare som researchen om stedet nevner (flom, overvann, snøsmelting, skred o.l.) skal være en egen hendelse, " +
        "også når den er sjelden, så lenge den kan ventes minst én gang per 50 år; se reglene for naturfarer. Disse kommer i tillegg til de 6–12. " +
        (row.event.miljo === "Innendørs"
          ? "Arrangementet er innendørs. Ta bare med vær som faktisk rammer publikum eller mannskap ute (kø, adkomst, tømming, lasting) eller bygget (f.eks. vann inn i bygget eller strømbrudd). " +
            "Vær med samme virkning skal være én hendelse (f.eks. regn, kulde og vind mens publikum står i kø blir «Dårlig vær i køen før åpning»). " +
            "Ikke ta med vær som ikke berører et innendørsarrangement (f.eks. torden eller storm når alle er inne). Hver naturfare er fortsatt én hendelse, men ikke flere for samme naturfare. "
          : "") : "") +
      "Hold begrunnelse og årsak korte (én setning). Gi også områdene arrangementet deles inn i: bruk steder arrangøren eller researchen nevner, ett navn per sted, og ikke lag egne områder for utstyr arrangøren ikke har nevnt. Velg område og fase som passer hendelsen (f.eks. montering av tivoli i tivoliområdet, oppheng av pynt i opprigg). " +
      "Dekk alle kategoriene i gruppen som er relevante for arrangementet.",
    tool: { ...TOOL_HENDELSER, input_schema: medKategorier(TOOL_HENDELSER.input_schema, gruppe, faserFor(row.event)) },
    maxTokens: 12000,
    cache: false,
  })));

  let usage = row.usage;
  const dsSvar = await dsOppdatering;
  if (dsSvar) {
    usage = addUsage(usage, dsSvar.usage, "deltakersanitet");
    const ny = rensDeltakersanitet(dsSvar.input?.deltakersanitet);
    if (ny && ny.poster.length) {
      row.profiler = { ...row.profiler, deltakersanitet: { ...ny, kundevalg: row.profiler.deltakersanitet?.kundevalg } };
      await save(row.id, { profiler: row.profiler });
    }
  }
  // En gruppe som feiler eller ikke gir noen hendelser, betyr at hele kategorier ville manglet i analysen.
  // De ferdige gruppene lagres, og steget feiler slik at nettsiden kjører det på nytt. Da kjøres bare gruppene som mangler.
  const ferdige: Record<string, any> = { ...lagret };
  const mangler: string[] = [];
  svar.forEach((s, gi) => {
    if (s.status === "fulfilled") {
      if (s.value.usage) usage = addUsage(usage, s.value.usage, "hendelser");
      if ((s.value.input?.hendelser ?? []).length) ferdige[gi] = s.value.input;
      else mangler.push(grupper[gi].join(", "));
    } else {
      const u = (s.reason as any)?.usages;
      if (u?.length) usage = addUsage(usage, sumUsage(u), "hendelser");
      console.error("Hendelsesgruppe feilet", grupper[gi].join(", "), s.reason instanceof Error ? s.reason.message : s.reason);
      mangler.push(grupper[gi].join(", "));
    }
  });
  if (mangler.length) {
    console.warn("Grupper mangler, lagrer de ferdige", mangler);
    await save(row.id, { result: { _delvis: { grupper: ferdige, ds: delvis.ds || !!dsSvar } }, usage });
    throw new HttpError(502, "Noen deler av analysen ble ikke ferdige. Trykk «Prøv igjen» for å fullføre dem.");
  }
  const omrader = new Set<string>();
  const alle: any[] = [];
  grupper.forEach((_, gi) => {
    const input = ferdige[gi];
    (input.omrader ?? []).forEach((o: unknown) => str(o, 100) && omrader.add(str(o, 100)));
    for (const h of input.hendelser ?? []) alle.push({ ...h, _g: gi });
  });
  // Sorter etter kategori-rekkefølgen i malen og nummerer på nytt
  const rang = (k: string) => { const i = (KATEGORIER as readonly string[]).indexOf(k); return i < 0 ? 99 : i; };
  alle.sort((a, b) => rang(a.kategori) - rang(b.kategori));
  // Hendelser med risiko 1–2 gir sjelden tiltak av verdi og tas ikke med.
  // Taket settes høyt: duplikatene fjernes etterpå, og hendelsene er sortert etter kategori, så et lavt tak her kutter bort hele kategorier.
  const hendelser = alle.filter((h: any) => clamp15(h.s) * clamp15(h.k) > 2).slice(0, 120).map((h: any, i: number) => {
    const s = clamp15(h.s), k = clamp15(h.k);
    return {
      nr: i + 1, kategori: str(h.kategori, 80), hendelse: str(h.hendelse, 200), arsak: str(h.arsak, 600),
      fase: str(h.fase, 40), omrade: str(h.omrade, 100), s, k, risiko: s * k, sone: sone(s, k),
      begrunnelse: str(h.begrunnelse, 600),
    };
  });
  // Hendelsene lages i parallelle grupper som ikke ser hverandre. Fjern duplikater.
  let unike = hendelser;
  // Områdene kommer fra parallelle grupper og får ofte litt ulike navn. De slås sammen i samme kall som duplikatsjekken.
  const alleOmrader = [...new Set([...omrader, ...hendelser.map((h) => h.omrade).filter(Boolean)])];
  let omradeKart = new Map<string, string>();
  try {
    const d = await claude({
      context: ctx,
      prompt: `Områdenavn brukt i analysen:\n${alleOmrader.map((o) => `- ${o}`).join("\n")}\n\n` +
        "Slå sammen områdenavn som betyr det samme stedet til ett kort og tydelig navn (f.eks. «Startområdet ved Huseby leir», «Startområdet Huseby leir» og " +
        "«Startområdet (Huseby leir)» blir «Startområdet ved Huseby leir», og ulike beskrivelser av hele løypa blir «Løypa»). Steder som er ulike, skal ikke slås sammen. " +
        "Navn som viser til det samme anlegget eller stedet, skal også bli ett område (f.eks. «Gassbur og aggregat» og «Grusplassen med adkomst og gassbur» blir «Gassburet»). " +
        "Navnet skal ikke ta med utstyr eller steder arrangøren ikke har nevnt (f.eks. aggregat når arrangøren har oppgitt fast strøm).\n\n" +
        "Her er de uønskede hendelsene i analysen:\n\n" +
        hendelser.map((h) => `${h.nr}. [${h.kategori}] ${h.hendelse} – fase: ${h.fase}, område: ${h.omrade}. Årsak: ${h.arsak}`).join("\n") +
        "\n\nFinn hendelser som beskriver SAMME scenario (samme hovedårsak og samme type utfall for samme gruppe mennesker), selv om de er formulert " +
        "ulikt, ligger i ulike kategorier eller er lagt til ulike steder der risikoen er den samme (f.eks. «Nedkjøling hos løpere i regn» i løypa og «Kaldt vær gir nedkjøling» ved mål, " +
        "eller «Fallende portal» i to kategorier). Typiske dubletter på tvers av kategorier: seksuell trakassering både under «Kriminalitet, vold og overgrep» og under «Barn og sårbare grupper» (det samme gjelder overgrep); " +
        "besvimelser, uvelhet og dehydrering i full sal under «Publikum og folkemengde», «Helse, rus og sanitet», «Mat, drikke og hygiene» og «Infrastruktur» (varme og ventilasjon); " +
        "samme forhold (f.eks. samtidig bruk av lokalet) under HMS og under trafikk. For hver slik gruppe: behold den som er best formulert, og list resten under fjern. " +
        "Ett scenario som bevisst er delt i et mildt og et alvorlig utfall (f.eks. «Trengsel med mindre skader» og «Knusing med alvorlig utfall»), er IKKE duplikater. " +
        "Seksuell trakassering og seksuelle overgrep er IKKE duplikater av hverandre; bare to hendelser om samme av dem er det. " +
        "Hendelser i ulike faser, med vesentlig ulikt utfall, eller der stedet gir vesentlig ulik risiko, er IKKE duplikater. Naturfarer med ulik årsak (f.eks. overvann og flom i vassdrag " +
        "eller innsjø, eller flom og skred) er heller IKKE duplikater. Brann på ulike steder eller fra ulike kilder (f.eks. scene, tribune, kjøretøy, gass) " +
        "er IKKE duplikater, og heller ikke HMS-hendelser i ulike faser. Er det ingen duplikater, svar med tom liste.",
      tool: TOOL_DUPLIKATER,
      maxTokens: 10000,
      cache: false,
    });
    usage = addUsage(usage, d.usage, "duplikater");
    for (const g of d.input.omrader ?? []) {
      const navn = str(g?.navn, 100);
      if (!navn) continue;
      for (const v of g?.varianter ?? []) { const x = str(v, 100); if (x) omradeKart.set(x, navn); }
    }
    const fjern = new Set<number>();
    for (const g of d.input.duplikater ?? []) {
      const behold = Math.round(num(g?.behold));
      if (!hendelser.some((h) => h.nr === behold)) continue;
      for (const f of g?.fjern ?? []) { const n = Math.round(num(f)); if (n !== behold) fjern.add(n); }
    }
    if (fjern.size) {
      unike = hendelser.filter((h) => !fjern.has(h.nr)).map((h, i) => ({ ...h, nr: i + 1 }));
      console.log("Fjernet duplikater", [...fjern]);
    }
  } catch (e) {
    console.warn("Duplikatsjekk feilet, fortsetter uten", e instanceof Error ? e.message : e);
    const u = (e as any)?.usages;
    if (u?.length) usage = addUsage(usage, sumUsage(u), "duplikater");
  }
  if (unike.length < 5) throw new HttpError(502, "AI-en fant for få hendelser. Prøv igjen.");
  const omr = (o: string) => omradeKart.get(o) ?? o;
  unike = unike.map((h) => ({ ...h, omrade: omr(h.omrade) }));
  const samlet = [...new Set([...[...omrader].map(omr), ...unike.map((h) => h.omrade).filter(Boolean)])];
  const result = { omrader: samlet.slice(0, 15), hendelser: unike };
  await save(row.id, { result, status: "tiltak", usage });
  return { status: "tiltak", antall: unike.length };
}

// Kopi av hendelsesskjemaet der kategori bare kan være én av gruppens kategorier
function medKategorier(schema: any, kategorier: string[], faser: string[]) {
  const c = JSON.parse(JSON.stringify(schema));
  c.properties.hendelser.items.properties.kategori.enum = kategorier;
  c.properties.hendelser.items.properties.fase.enum = faser;
  return c;
}

async function tiltak(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "tiltak");
  const hendelser = row.result.hendelser as any[];
  const liste = (hs: any[]) => hs.map((h) =>
    `${h.nr}. [${h.kategori}] ${h.hendelse} – fase: ${h.fase}, område: ${h.omrade}. Årsak: ${h.arsak}. Uten tiltak: S=${h.s}, K=${h.k}.`).join("\n");

  // Vurderinger som ble ferdige i et tidligere forsøk (lagret i result._tiltak), lages ikke på nytt.
  const lagret: Record<string, any> = row.result?._tiltak ?? {};
  const gjenstar = hendelser.filter((h) => !lagret[h.nr]);
  // Bolker kjøres parallelt for å holde hvert kall kort (maks ca. 10 samtidige kall).
  const storrelse = Math.max(5, Math.ceil(gjenstar.length / 10));
  const bolker: any[][] = [];
  for (let i = 0; i < gjenstar.length; i += storrelse) bolker.push(gjenstar.slice(i, i + storrelse));
  const alle = `Alle hendelsene i analysen (for helhet):\n${liste(hendelser)}`;
  const ctxTiltak = eventContext(row) + "\n\n" + alle;
  const forvarming = bolker.length > 1 ? await forvarm(ctxTiltak, TOOL_TILTAK) : null;

  const svar = await Promise.allSettled(bolker.map((b) => claude({
    context: ctxTiltak,
    prompt: "Steg 2 av 3: Foreslå tiltak og vurder restrisiko for disse hendelsene:\n\n" + liste(b) + "\n\n" +
      "For hver hendelse: 2–4 risikoreduserende tiltak (forebyggende, senker sannsynlighet) og 2–4 konsekvensreduserende " +
      "tiltak (skadebegrensende og beredskap, senker konsekvens). Vis til DSB-kapittel der det passer. " +
      "Formuler hvert tiltak som besluttet, i presens passiv (f.eks. «Vakter utplasseres i scenegrav»), aldri som imperativ eller anbefaling. " +
      "Sett så S og K etter tiltak. S etter kan aldri være høyere enn S før, og K etter aldri høyere enn K før. " +
      "Vær realistisk: tiltak fjerner sjelden risiko helt. Røde hendelser skal ned til gul eller grønn hvis det er praktisk mulig. " +
      "Sonene er: grønn ved risiko 1–4, gul ved 5–10 og rød ved 12–25 (risiko = S × K). Nevner kommentaren sonen, skal den stemme med S og K etter tiltak. " +
      "Hvert tiltak skal være én kort setning.",
    tool: TOOL_TILTAK,
    maxTokens: 12000,
  })));

  let usage = row.usage;
  if (forvarming) usage = addUsage(usage, forvarming, "tiltak_forvarming");
  const map = new Map<number, any>(Object.entries(lagret).map(([k, v]) => [Number(k), v]));
  const iBolk = new Set(gjenstar.map((h) => h.nr));
  for (const s of svar) {
    if (s.status === "fulfilled") {
      usage = addUsage(usage, s.value.usage, "tiltak");
      for (const v of s.value.input.vurderinger ?? []) { const n = Math.round(num(v.nr)); if (iBolk.has(n)) map.set(n, v); }
    } else {
      const u = (s.reason as any)?.usages;
      if (u?.length) usage = addUsage(usage, sumUsage(u), "tiltak");
      console.error("Tiltaksbolk feilet", s.reason instanceof Error ? s.reason.message : s.reason);
    }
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
      risiko_etter: s2 * k2, sone_etter: sone(s2, k2), kommentar: rettSone(str(v.kommentar, 600), h.sone, sone(s2, k2)) };
  });
  if (mangler.length) {
    // De ferdige vurderingene lagres, så et nytt forsøk bare lager tiltak for hendelsene som mangler.
    await save(row.id, { result: { ...row.result, _tiltak: Object.fromEntries(map) }, usage });
    throw new HttpError(502, `AI-en ga ikke tiltak for hendelse ${mangler.join(", ")}. Trykk «Prøv igjen» for å fullføre dem.`);
  }
  const { _tiltak: _ferdig, ...resultUten } = row.result ?? {};
  await save(row.id, { result: { ...resultUten, hendelser: oppdatert }, status: "oppsummerer", usage });
  return { status: "oppsummerer" };
}

// Siste dublettsjekk før sammendraget, med tiltakene på plass. Den første sjekken (i analyser) går glipp av noen par på tvers
// av kategorier. Den hendelsen i gruppen med høyest risiko før tiltak beholdes, så ingen risiko undervurderes.
const TOOL_DUBLETTER = {
  name: "dubletter",
  input_schema: {
    type: "object",
    properties: {
      grupper: {
        type: "array",
        items: { type: "object", properties: { nr: { type: "array", items: { type: "integer" } }, grunn: { type: "string" } }, required: ["nr", "grunn"] },
      },
    },
    required: ["grupper"],
  },
};
async function fjernDubletter(ctx: string, hs: any[]) {
  const d = await claude({
    context: ctx,
    prompt: "Her er de uønskede hendelsene i analysen:\n\n" +
      hs.map((h) => `${h.nr}. [${h.kategori}] ${h.hendelse} – fase: ${h.fase}, område: ${h.omrade}. Årsak: ${h.arsak}. S${h.s}×K${h.k}. Begrunnelse: ${h.begrunnelse}`).join("\n") +
      "\n\nFinn grupper av hendelser som beskriver SAMME scenario: samme hovedårsak og samme type utfall for samme gruppe mennesker, også når de står i ulike kategorier " +
      "eller er formulert ulikt. Typiske eksempler: seksuell trakassering både under «Kriminalitet, vold og overgrep» og under «Barn og sårbare grupper» (det samme gjelder overgrep); besvimelser, uvelhet og " +
      "dehydrering i full sal under publikum, helse, mat eller ventilasjon; samme forhold (f.eks. samtidig bruk av lokalet) under HMS og under trafikk.\n" +
      "Dette er IKKE dubletter: ett scenario som bevisst er delt i et mildt og et alvorlig utfall; seksuell trakassering og seksuelle overgrep (to ulike hendelser); hendelser i ulike faser; steder som gir vesentlig ulik risiko; " +
      "naturfarer med ulik årsak; brann fra ulike kilder eller på ulike steder; HMS-hendelser i ulike faser. Ta bare med klare dubletter. Er det ingen, svar med tom liste.",
    tool: TOOL_DUBLETTER,
    maxTokens: 4000,
    cache: false,
  });
  const fjern = new Set<number>();
  const logg: { beholdt: number; fjernet: number[]; grunn: string }[] = [];
  for (const g of d.input.grupper ?? []) {
    const nrs = [...new Set((g?.nr ?? []).map((n: unknown) => Math.round(num(n))))].filter((n) => hs.some((h) => h.nr === n) && !fjern.has(n as number)) as number[];
    if (nrs.length < 2) continue;
    const gruppe = nrs.map((n) => hs.find((h) => h.nr === n)).sort((a, b) => b.risiko - a.risiko || b.risiko_etter - a.risiko_etter);
    const [behold, ...resten] = gruppe;
    resten.forEach((h) => fjern.add(h.nr));
    logg.push({ beholdt: behold.nr, fjernet: resten.map((h) => h.nr), grunn: str(g?.grunn, 300) });
  }
  return { fjern, logg, usage: d.usage };
}

async function oppsummer(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "oppsummerer");
  let dublettUsage: Usage | null = null;
  try {
    const { fjern, logg, usage: du } = await fjernDubletter(eventContext(row), row.result.hendelser);
    dublettUsage = du;
    if (fjern.size) {
      // Nummereres på nytt; loggen viser de opprinnelige numrene.
      const igjen = (row.result.hendelser as any[]).filter((h) => !fjern.has(h.nr)).map((h, i) => ({ ...h, nr: i + 1 }));
      row.result = { ...row.result, hendelser: igjen, dubletter_fjernet: logg };
      console.log("Fjernet dubletter før sammendrag", logg);
    }
  } catch (e) {
    console.warn("Dublettsjekk før sammendrag feilet, fortsetter uten", e instanceof Error ? e.message : e);
    const u = (e as any)?.usages;
    if (u?.length) dublettUsage = sumUsage(u);
  }
  const hs = row.result.hendelser as any[];
  const tabell = hs.map((h) =>
    `${h.nr}. [${h.kategori}] ${h.hendelse}: før S${h.s}×K${h.k}=${h.risiko} (${h.sone}), etter S${h.s_etter}×K${h.k_etter}=${h.risiko_etter} (${h.sone_etter}). ` +
    `Risikoreduserende: ${h.risikoreduserende.map((t: any) => t.tiltak).join("; ")}. ` +
    `Konsekvensreduserende: ${h.konsekvensreduserende.map((t: any) => t.tiltak).join("; ")}.`).join("\n");

  // Tallene regnes ut her, så sammendraget ikke bygger på AI-ens egen telling.
  const tell = (felt: string) => ({ rod: hs.filter((h) => h[felt] === "rød").length, gul: hs.filter((h) => h[felt] === "gul").length, gronn: hs.filter((h) => h[felt] === "grønn").length });
  const fr = tell("sone"), et = tell("sone_etter");
  const ikkeGronn = hs.filter((h) => h.sone_etter !== "grønn").map((h) => `${h.nr} ${h.hendelse} (${h.sone_etter})`);
  const fakta = `Fakta som skal brukes nøyaktig (ikke tell selv): ${hs.length} hendelser. Før tiltak: ${fr.rod} røde, ${fr.gul} gule og ${fr.gronn} grønne. ` +
    `Etter tiltak: ${et.rod} røde, ${et.gul} gule og ${et.gronn} grønne.` + (ikkeGronn.length ? ` Hendelser som ikke er grønne etter tiltak: ${ikkeGronn.join("; ")}.` : "");
  // «De største risikoene» regnes ut her (høyest restrisiko), ikke av AI-en, så listen alltid følger samme regel.
  const storste = sorterRestrisiko(hs).slice(0, STORSTE_ANTALL);
  const storsteTekst = "De største risikoene i analysen (regnet ut etter høyest restrisiko etter tiltak, i denne rekkefølgen): " +
    storste.map((h) => `${h.nr} ${h.hendelse} (etter tiltak ${h.risiko_etter}, før tiltak ${h.risiko})`).join("; ") + ".";
  const { input, usage } = await claude({
    context: eventContext(row),
    prompt: "Steg 3 av 3: Her er den ferdige analysen:\n\n" + tabell + "\n\n" + fakta + "\n" + storsteTekst + "\n\n" +
      "Skriv sammendrag, forslag til akseptert risikonivå (DSB 2.1.2), forutsetninger og avgrensninger. " +
      "Omtaler sammendraget de største risikoene, skal det være hendelsene i listen over. " +
      "Forutsetninger gjengir bare det arrangøren har oppgitt, det researchen har funnet og det analysen bygger på; tiltak som analysen foreslår, skal ikke skrives som forutsetninger. " +
      "Har arrangøren valgt en annen sanitetsbemanning enn anbefalt, vurder avviket kort under forutsetninger. " +
      "Ta med under forutsetninger hvis stedet ikke er befart, og anbefal befaring. " +
      "Avslutt med konkrete neste steg for arrangøren.",
    tool: TOOL_OPPSUMMERING,
    maxTokens: 12000,
    cache: false,
  });
  const arr = (xs: any, max = 800) => (Array.isArray(xs) ? xs : []).map((x: unknown) => str(x, max)).filter(Boolean).slice(0, 15);
  const oppsummering = {
    sammendrag: str(input.sammendrag, 3000),
    akseptert_risikoniva: str(input.akseptert_risikoniva, 1000),
    // Lagres for oversikt; visningen regner listen ut på nytt fra hendelsene (storste_auto), så den følger manuelle endringer.
    storste_risikoer: storste.map((h) => h.nr),
    storste_auto: true,
    forutsetninger: arr(input.forutsetninger),
    avgrensninger: arr(input.avgrensninger),
    neste_steg: arr(input.neste_steg),
    generert: new Date().toISOString(),
  };
  let nyUsage = addUsage(row.usage, usage, "oppsummering");
  if (dublettUsage) nyUsage = addUsage(nyUsage, dublettUsage, "dubletter");
  await save(row.id, { result: { ...row.result, ...oppsummering }, status: "kontroll", usage: nyUsage });
  return { status: "kontroll" };
}

// ---------------------------------------------------------------------------
// Kontroll av sammenheng: ett AI-kall leser hele analysen opp mot det arrangøren har oppgitt og retter motsigelser
// (tider, steder, antall, navn) og tekst som strider mot andre deler av analysen. S, K og tallene endres ikke.
// Feiler kontrollen, blir analysen likevel ferdig, og feilen noteres for admin.
// ---------------------------------------------------------------------------
const KONTROLL_DELER = ["sammendrag", "akseptert_risikoniva", "forutsetninger", "avgrensninger", "neste_steg", "hendelse"];
const KONTROLL_FELT = ["tekst", "hendelse", "arsak", "begrunnelse", "kommentar", "risikoreduserende", "konsekvensreduserende", "fase", "omrade"];
const TOOL_KONTROLL = {
  name: "kontroll",
  input_schema: {
    type: "object",
    properties: {
      rettelser: {
        type: "array",
        items: {
          type: "object",
          properties: {
            del: { type: "string", enum: KONTROLL_DELER },
            nr: { type: "integer", description: "Hendelsens nr, punktets nr i listen (fra 1), eller 0 for sammendrag og akseptert risikonivå" },
            felt: { type: "string", enum: KONTROLL_FELT, description: "«tekst» for alt utenom hendelser" },
            tiltak_nr: { type: "integer", description: "Tiltakets nr i listen (fra 1) når feltet er et tiltak, ellers 0" },
            ny_tekst: { type: "string", description: "Hele den rettede teksten for feltet, med samme stil og lengde som før" },
            grunn: { type: "string", description: "Kort: hva var feil, og hva i arrangørens opplysninger eller analysen viser det" },
          },
          required: ["del", "nr", "felt", "tiltak_nr", "ny_tekst", "grunn"],
        },
      },
      dubletter: {
        type: "array",
        items: { type: "object", properties: { nr: { type: "array", items: { type: "integer" } }, grunn: { type: "string" } }, required: ["nr", "grunn"] },
      },
    },
    required: ["rettelser", "dubletter"],
  },
};

async function kontroll(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  if (row.status === "ferdig") return { status: "ferdig" };
  expectStatus(row, "kontroll");
  const r = { ...row.result };
  let hs = [...(r.hendelser ?? [])] as any[];
  const tl = (xs: any[]) => (xs ?? []).map((t: any, i: number) => `    ${i + 1}. ${t.tiltak}`).join("\n");
  const analyse = [
    `Sammendrag: ${r.sammendrag}`, `Akseptert risikonivå: ${r.akseptert_risikoniva}`,
    ...(["forutsetninger", "avgrensninger", "neste_steg"] as const).map((k) => `${k}:\n${(r[k] ?? []).map((x: string, i: number) => `  ${i + 1}. ${x}`).join("\n")}`),
    `Faser: ${faserFor(row.event).join(", ")}`, `Områder: ${(r.omrader ?? []).join("; ")}`,
    "Hendelser:",
    ...hs.map((h) => `${h.nr}. [${h.kategori}] ${h.hendelse} – fase: ${h.fase}, område: ${h.omrade}\n  Årsak: ${h.arsak}\n  Begrunnelse: ${h.begrunnelse}\n` +
      `  Risikoreduserende:\n${tl(h.risikoreduserende)}\n  Konsekvensreduserende:\n${tl(h.konsekvensreduserende)}\n  Kommentar: ${h.kommentar}`),
  ].join("\n");
  const logg: any[] = [];
  const funnEkstra: string[] = [];
  let usage = row.usage;
  try {
    const v = await claude({
      context: eventContext(row),
      prompt: "Her er den ferdige ROS-analysen:\n\n" + analyse + "\n\n" +
        "Kontroller analysen før den leveres til arrangøren. Finn og rett:\n" +
        "1) Tekst som strider mot det arrangøren har oppgitt: tidspunkter og åpningstider, datoer, steder og navn på steder, antall publikum og deltakere, distanser, og det arrangøren har svart på oppfølgingsspørsmålene.\n" +
        "2) Tekst som strider mot andre deler av analysen, f.eks. et antall ambulanser eller sanitetspersonell som ikke stemmer med sanitetsvurderingen, kjøretid eller avstand til akuttmottak som ikke stemmer med faktor I og J i sanitetsberegningen, eller et tiltak som motsier et annet.\n" +
        "3) Tidslogikk som ikke går opp, f.eks. at publikum skal være borte før noe starter når arrangementet varer lenger.\n" +
        "4) Åpenbare skrivefeil (f.eks. tre like bokstaver på rad eller feilstavede fagord).\n" +
        "5) Tekst som tillegger arrangøren noe arrangøren ikke har oppgitt (f.eks. en forutsetning om et forbud eller en ordning arrangøren ikke har nevnt), og begrunnelser som bygger på anslag fra researchen der arrangøren har oppgitt noe annet. Skriv om teksten slik at den holder seg til det arrangøren har oppgitt.\n" +
        "6) Fase eller område som ikke passer hendelsen (f.eks. oppheng av julepynt i fase Nedrigg, eller montering av tivoli i et annet område enn tivoliområdet). Bruk da felt «fase» eller «omrade», og bare fasene og områdene som står i analysen.\n" +
        "Skriv hele den rettede teksten for feltet, med samme stil, lengde og regler som før (upersonlig, besluttede tiltak i presens passiv). " +
        "Ikke endre noe som er riktig, ikke forbedre stil eller ordvalg, ikke legg til nye fakta, og ikke endre tall for sannsynlighet, konsekvens eller antall hendelser i hver sone. " +
        "Ta bare med reelle feil, høyst 20 rettelser, de viktigste først. Den rettede teksten skal ikke være lengre enn originalen, og grunnen skal være én kort setning. " +
        "Hendelser som beskriver samme scenario, skal ikke rettes, men listes under dubletter. Er alt i orden, svar med tomme lister.",
      tool: TOOL_KONTROLL,
      maxTokens: 16000,
      cache: false,
    });
    usage = addUsage(usage, v.usage, "kontroll");
    for (const x of (v.input.rettelser ?? []).slice(0, 40)) {
      const del = str(x?.del, 30), felt = str(x?.felt, 30), nr = Math.round(num(x?.nr)), tn = Math.round(num(x?.tiltak_nr));
      const grunn = str(x?.grunn, 300);
      if (del === "sammendrag" || del === "akseptert_risikoniva") {
        const ny = str(x?.ny_tekst, del === "sammendrag" ? 3000 : 1000);
        if (ny.length < 20 || ny === r[del]) continue;
        logg.push({ del, grunn, for: r[del] }); r[del] = ny;
      } else if (["forutsetninger", "avgrensninger", "neste_steg"].includes(del)) {
        const liste = [...(r[del] ?? [])]; const ny = str(x?.ny_tekst, 800);
        if (!liste[nr - 1] || ny.length < 5 || ny === liste[nr - 1]) continue;
        logg.push({ del, nr, grunn, for: liste[nr - 1] }); liste[nr - 1] = ny; r[del] = liste;
      } else if (del === "hendelse") {
        const i = hs.findIndex((h) => h.nr === nr);
        if (i < 0) continue;
        const h = { ...hs[i] };
        if (felt === "risikoreduserende" || felt === "konsekvensreduserende") {
          const liste = [...(h[felt] ?? [])]; const ny = str(x?.ny_tekst, 400);
          if (!liste[tn - 1] || ny.length < 5 || ny === liste[tn - 1].tiltak) continue;
          logg.push({ del, nr, felt, tiltak_nr: tn, grunn, for: liste[tn - 1].tiltak });
          liste[tn - 1] = { ...liste[tn - 1], tiltak: ny }; h[felt] = liste;
        } else if (["hendelse", "arsak", "begrunnelse", "kommentar"].includes(felt)) {
          const ny = str(x?.ny_tekst, felt === "hendelse" ? 200 : 600);
          if (ny.length < 3 || ny === h[felt]) continue;
          logg.push({ del, nr, felt, grunn, for: h[felt] });
          h[felt] = felt === "kommentar" ? rettSone(ny, h.sone, h.sone_etter) : ny;
        } else if (felt === "fase" || felt === "omrade") {
          // Bare faser og områder som finnes i analysen.
          const ny = str(x?.ny_tekst, 100);
          const lov = felt === "fase" ? faserFor(row.event) : (r.omrader ?? []);
          if (!lov.includes(ny) || ny === h[felt]) continue;
          logg.push({ del, nr, felt, grunn, for: h[felt] }); h[felt] = ny;
        } else continue;
        hs[i] = h;
      }
    }
    for (const d of v.input.dubletter ?? []) {
      const nrs = (d?.nr ?? []).map((n: unknown) => Math.round(num(n))).filter((n: number) => hs.some((h) => h.nr === n));
      if (nrs.length > 1) funnEkstra.push(`Kontrollen mener hendelse ${nrs.join(" og ")} kan være samme scenario: ${str(d?.grunn, 200)}`);
    }
  } catch (e) {
    console.warn("Kontroll av sammenheng feilet, leverer uten", e instanceof Error ? e.message : e);
    const u = (e as any)?.usages;
    if (u?.length) usage = addUsage(usage, sumUsage(u), "kontroll");
    funnEkstra.push("Kontrollen av sammenheng feilet, så analysen er levert uten den.");
  }
  if (logg.length) console.log("Kontroll rettet", logg.length, "felt");
  r.hendelser = hs;
  r.kontroll = { rettelser: logg, tidspunkt: new Date().toISOString() };
  const tell = (felt: string) => ({ rod: hs.filter((h) => h[felt] === "rød").length, gul: hs.filter((h) => h[felt] === "gul").length, gronn: hs.filter((h) => h[felt] === "grønn").length });
  const ferdig = kvalitetssjekk(r, row.event, { fr: tell("sone"), et: tell("sone_etter") });
  for (const d of r.dubletter_fjernet ?? []) ferdig.kvalitet.funn.push(`Før sammendraget ble ${d.fjernet.length === 1 ? "hendelse" : "hendelsene"} ${d.fjernet.join(", ")} fjernet som ${d.fjernet.length === 1 ? "dublett" : "dubletter"} (opprinnelig nummerering): ${d.grunn}`);
  if (logg.length) ferdig.kvalitet.funn.push(`Kontrollen rettet ${logg.length} motsigelse${logg.length === 1 ? "" : "r"} før levering.`);
  ferdig.kvalitet.funn.push(...funnEkstra);
  await save(row.id, { result: ferdig, status: "ferdig", usage });
  return { status: "ferdig", rettet: logg.length };
}

// Manuell redigering av én hendelse i en ferdig analyse (eller tilbakestilling).
// Første gang en hendelse endres, lagres den opprinnelige vurderingen i ai_original.
const FELT_HENDELSE = ["hendelse", "kategori", "arsak", "fase", "omrade", "s", "k", "begrunnelse", "risikoreduserende",
  "konsekvensreduserende", "s_etter", "k_etter", "kommentar"] as const;
async function rediger(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const hs = [...(row.result?.hendelser ?? [])];
  const finn = (nr: unknown) => {
    const i = hs.findIndex((h) => h.nr === Math.round(num(nr)));
    if (i < 0) throw new HttpError(404, "Fant ikke hendelsen.");
    return i;
  };
  const beregn2 = (h: any) => ({ ...h, risiko: h.s * h.k, sone: sone(h.s, h.k), risiko_etter: h.s_etter * h.k_etter, sone_etter: sone(h.s_etter, h.k_etter) });

  if (body.slett !== undefined) {
    const i = finn(body.slett);
    const [fjernet] = hs.splice(i, 1);
    if (hs.length < 1) throw new HttpError(400, "Analysen må ha minst én hendelse.");
    // Nummerer på nytt og oppdater «De største risikoene»
    const nyNr = new Map<number, number>();
    hs.forEach((h, j) => { nyNr.set(h.nr, j + 1); h.nr = j + 1; });
    const storste = (row.result.storste_risikoer ?? []).filter((n: number) => nyNr.has(n)).map((n: number) => nyNr.get(n));
    const slettede = [...(row.result.slettede ?? []), { ...fjernet, slettet: new Date().toISOString() }].slice(-50);
    const result = { ...row.result, hendelser: hs, storste_risikoer: storste, slettede };
    await save(row.id, { result });
    return { result };
  }
  if (body.tilbakestill !== undefined) {
    const i = finn(body.tilbakestill);
    const h = hs[i];
    if (!h.ai_original) throw new HttpError(400, "Hendelsen er ikke endret.");
    const { ai_original, manuelt: _m, endret: _e, ...rest } = h;
    hs[i] = beregn2({ ...rest, ...ai_original });
  } else {
    const inn = body.hendelse ?? {};
    const i = finn(inn.nr);
    const gammel = hs[i];
    const tiltakListe = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) }))
      .filter((t: any) => t.tiltak).slice(0, 12);
    const ny: any = {
      ...gammel,
      hendelse: str(inn.hendelse, 200) || gammel.hendelse,
      kategori: (KATEGORIER as readonly string[]).includes(inn.kategori) ? inn.kategori : gammel.kategori,
      arsak: str(inn.arsak, 600), fase: str(inn.fase, 40) || gammel.fase, omrade: str(inn.omrade, 100),
      s: clamp15(inn.s), k: clamp15(inn.k), begrunnelse: str(inn.begrunnelse, 600),
      risikoreduserende: tiltakListe(inn.risikoreduserende), konsekvensreduserende: tiltakListe(inn.konsekvensreduserende),
      s_etter: clamp15(inn.s_etter), k_etter: clamp15(inn.k_etter), kommentar: str(inn.kommentar, 600),
    };
    const endret = FELT_HENDELSE.some((f) => JSON.stringify(ny[f]) !== JSON.stringify(gammel[f]));
    if (!endret) return { result: row.result };
    if (!gammel.ai_original) ny.ai_original = Object.fromEntries(FELT_HENDELSE.map((f) => [f, gammel[f]]));
    ny.manuelt = true;
    ny.endret = new Date().toISOString();
    hs[i] = beregn2(ny);
  }
  const result = { ...row.result, hendelser: hs };
  await save(row.id, { result });
  return { result };
}

// Ny hendelse etter at analysen er ferdig: AI-forslag (trekkes fra kreditten) og lagring.
const TOOL_NY_HENDELSE = {
  name: "ny_hendelse",
  input_schema: {
    type: "object",
    properties: {
      hendelse: { type: "string" }, kategori: { type: "string", enum: [...KATEGORIER] },
      arsak: { type: "string" }, fase: { type: "string", enum: FASER_LISTE }, omrade: { type: "string" },
      s: { type: "integer" }, k: { type: "integer" }, begrunnelse: { type: "string" },
      risikoreduserende: { type: "array", items: { type: "object", properties: { tiltak: { type: "string", description: "Besluttet tiltak i presens passiv, f.eks. «Vakter utplasseres i scenegrav»" }, dsb: { type: "string" } }, required: ["tiltak", "dsb"] } },
      konsekvensreduserende: { type: "array", items: { type: "object", properties: { tiltak: { type: "string", description: "Besluttet tiltak i presens passiv, f.eks. «Vakter utplasseres i scenegrav»" }, dsb: { type: "string" } }, required: ["tiltak", "dsb"] } },
      s_etter: { type: "integer" }, k_etter: { type: "integer" }, kommentar: { type: "string" },
    },
    required: ["hendelse", "kategori", "arsak", "fase", "omrade", "s", "k", "begrunnelse", "risikoreduserende",
      "konsekvensreduserende", "s_etter", "k_etter", "kommentar"],
  },
};
const MIN_KREDITT_ORE = 50;

async function aiHendelse(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const igjen = (row.ai_kreditt_ore ?? 0) - (row.ai_brukt_ore ?? 0);
  if (igjen < MIN_KREDITT_ORE) throw new HttpError(402, "AI-kreditten for denne analysen er brukt opp. Du kan fortsatt fylle ut hendelsen selv.");
  const navn = str(body.hendelse, 200);
  if (!navn) throw new HttpError(400, "Skriv hvilken hendelse du vil legge til.");
  const arsak = str(body.arsak, 600);
  const hs = (row.result?.hendelser ?? []) as any[];
  const ctx = eventContext(row) + "\n\n## Hendelser som allerede er i analysen\n" +
    hs.map((h) => `${h.nr}. [${h.kategori}] ${h.hendelse}: uten tiltak S${h.s}×K${h.k}, etter tiltak S${h.s_etter}×K${h.k_etter}`).join("\n");
  const beskrivelse = `Ny hendelse fra arrangøren: «${navn}»${arsak ? `. Årsak/merknad: ${arsak}` : ""}.`;
  const usages: Usage[] = [];

  // 1) Nettsøk bare hvis det trengs
  let funn = "";
  try {
    const r = await research({
      context: ctx,
      prompt: `${beskrivelse}\nVurder om researchen i analysen er nok til å vurdere denne hendelsen. Søk på nettet BARE hvis det mangler ` +
        `viktig kunnskap (f.eks. kjente hendelser av denne typen, særlige forhold ved stedet). Svar kort på norsk (maks 120 ord, upersonlig, ` +
        `ingen markdown) med nye relevante funn. Er det ikke behov for søk eller ingen nye funn, svar bare «Ingen nye funn».`,
      maxSearches: 2,
    });
    usages.push(...r.usages);
    if (!/^ingen nye funn/i.test(r.tekst.trim())) funn = r.tekst.slice(0, 1500);
  } catch (e) {
    console.warn("Søk for ny hendelse feilet, fortsetter uten", e instanceof Error ? e.message : e);
  }

  // 2) Vurdering
  const verktoy = JSON.parse(JSON.stringify(TOOL_NY_HENDELSE));
  verktoy.input_schema.properties.fase.enum = faserFor(row.event);
  const v = await claude({
    context: ctx,
    prompt: `${beskrivelse}\n${funn ? `Nye funn fra nettsøk:\n${funn}\n` : ""}` +
      "Vurder denne ene hendelsen etter Arros-metoden og reglene for S og K: S og K uten tiltak med kort begrunnelse, " +
      "2–4 risikoreduserende og 2–4 konsekvensreduserende tiltak (dsb tom tekst hvis ingen henvisning), og S og K etter tiltak med kommentar. " +
      "S etter skal ikke være høyere enn S før, og K etter ikke høyere enn K før. Behold arrangørens formulering av hendelsen hvis den er god. " +
      "Velg passende kategori, fase og område. Hold tekstene korte.",
    tool: verktoy,
    maxTokens: 4000,
    cache: false,
  });
  usages.push(v.usage);

  const { kurs, dato: kursdato } = await usdNok();
  const kost = kostnadOre(usages, kurs);
  console.log("AI-hendelse", { kost_ore: kost, kurs, kursdato });
  const { data: rest, error } = await admin.rpc("bruk_ai_kreditt", { p_id: row.id, p_ore: kost });
  if (error) console.error("Kunne ikke trekke kreditt", error);
  let usage = row.usage;
  for (const u of usages) usage = addUsage(usage, u, "ny_hendelse");
  await save(row.id, { usage });

  const x = v.input;
  const tl = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) })).filter((t: any) => t.tiltak).slice(0, 6);
  const s1 = clamp15(x.s), k1 = clamp15(x.k);
  const forslag = {
    hendelse: str(x.hendelse, 200) || navn, kategori: str(x.kategori, 80), arsak: str(x.arsak, 600) || arsak,
    fase: str(x.fase, 40), omrade: str(x.omrade, 100), s: s1, k: k1, begrunnelse: str(x.begrunnelse, 600),
    risikoreduserende: tl(x.risikoreduserende), konsekvensreduserende: tl(x.konsekvensreduserende),
    s_etter: Math.min(s1, clamp15(x.s_etter)), k_etter: Math.min(k1, clamp15(x.k_etter)),
    kommentar: rettSone(str(x.kommentar, 600), sone(s1, k1), sone(Math.min(s1, clamp15(x.s_etter)), Math.min(k1, clamp15(x.k_etter)))),
  };
  return { forslag, kostnad_ore: kost, kurs, kursdato, igjen_ore: typeof rest === "number" ? rest : Math.max(0, igjen - kost) };
}

async function leggTil(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const inn = body.hendelse ?? {};
  const hs = [...(row.result?.hendelser ?? [])];
  if (hs.length >= 120) throw new HttpError(400, "Analysen har nådd maks antall hendelser.");
  const navn = str(inn.hendelse, 200);
  if (!navn) throw new HttpError(400, "Hendelsen må ha et navn.");
  const tl = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) })).filter((t: any) => t.tiltak).slice(0, 12);
  const s1 = clamp15(inn.s), k1 = clamp15(inn.k), s2 = clamp15(inn.s_etter), k2 = clamp15(inn.k_etter);
  const ny = {
    nr: hs.length + 1, hendelse: navn,
    kategori: (KATEGORIER as readonly string[]).includes(inn.kategori) ? inn.kategori : "Andre hendelser",
    arsak: str(inn.arsak, 600), fase: str(inn.fase, 40) || "Hele arrangementet", omrade: str(inn.omrade, 100),
    s: s1, k: k1, risiko: s1 * k1, sone: sone(s1, k1), begrunnelse: str(inn.begrunnelse, 600),
    risikoreduserende: tl(inn.risikoreduserende), konsekvensreduserende: tl(inn.konsekvensreduserende),
    s_etter: s2, k_etter: k2, risiko_etter: s2 * k2, sone_etter: sone(s2, k2), kommentar: str(inn.kommentar, 600),
    lagt_til: new Date().toISOString(), kilde: body.ai ? "ai" : "manuell",
  };
  hs.push(ny);
  const result = { ...row.result, hendelser: hs };
  await save(row.id, { result });
  return { result, nr: ny.nr };
}

// Redigering av tekstdeler i en ferdig analyse: research, publikums- og artistprofil og listene i kapittel 9 og 10.
// Første gang en research-tekst endres, lagres AI-ens tekst i ai_original.
const LISTEFELT = ["forutsetninger", "avgrensninger", "neste_steg"];
async function redigerTekst(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const felt = str(body.felt, 40);
  const v = body.verdi;
  const rensObj = (inn: any, gammel: any, skip: string[] = []) => {
    const ut: Record<string, string> = { ...gammel };
    for (const k of Object.keys(gammel ?? {})) if (!skip.includes(k) && k in (inn ?? {})) ut[k] = str(inn[k], 500);
    return ut;
  };
  if (felt.startsWith("research.")) {
    const k = felt.slice(9);
    if (!["arrangement", "lokasjon", "dato", "samtidig"].includes(k) || !row.research?.[k]) throw new HttpError(400, "Ukjent del.");
    const tekst = str(v, 6000);
    if (tekst.length < 5) throw new HttpError(400, "Teksten kan ikke være tom.");
    const del = { ...row.research[k] };
    if (del.ai_original === undefined) del.ai_original = del.tekst;
    del.tekst = tekst; del.endret = new Date().toISOString();
    const research = { ...row.research, [k]: del };
    await save(row.id, { research });
    return { research };
  }
  const PROFILLISTER: Record<string, [string, string]> = {
    artistprofil: ["artistprofiler", "artist"], lagprofil: ["lagprofiler", "navn"], deltakerprofil: ["deltakerprofiler", "navn"],
  };
  if (felt === "publikumsprofil" || PROFILLISTER[felt]) {
    const profiler = { ...(row.profiler ?? {}) };
    if (felt === "publikumsprofil") profiler.publikumsprofil = rensObj(v, profiler.publikumsprofil);
    else {
      const [nokkel, tittelfelt] = PROFILLISTER[felt];
      const i = Math.round(num(body.indeks));
      const liste = [...(profiler[nokkel] ?? [])];
      if (!liste[i]) throw new HttpError(404, "Fant ikke profilen.");
      liste[i] = rensObj(v, liste[i], [tittelfelt]);
      profiler[nokkel] = liste;
    }
    await save(row.id, { profiler });
    return { profiler };
  }
  // Sanitet for deltakerne (løp, ritt og renn), redigert for hånd. AI-ens første versjon lagres i ai_original.
  if (felt === "deltakersanitet") {
    const gml = row.profiler?.deltakersanitet;
    if (!gml) throw new HttpError(400, "Analysen har ikke egen sanitet for deltakerne.");
    const ny = rensDeltakersanitet(v);
    if (!ny?.poster.length) throw new HttpError(400, "Legg inn minst én sanitetspost.");
    const { kundevalg, ai_original, endret: _e, ...aiDel } = gml;
    const original = ai_original ?? aiDel;
    const likAi = JSON.stringify(rensDeltakersanitet(original)) === JSON.stringify(ny);
    const ds = { ...ny, ...(kundevalg ? { kundevalg } : {}), ai_original: original, ...(likAi ? {} : { endret: new Date().toISOString() }) };
    const profiler = { ...row.profiler, deltakersanitet: ds };
    await save(row.id, { profiler });
    return { profiler };
  }
  if (felt === "arrangement") {
    const e = { ...row.event };
    const inn = v ?? {};
    const tekstfelt: [string, number][] = [["navn", 150], ["ansvarlig_selskap", 150], ["ansvarlig_person", 150], ["annen_type", 150], ["omrade", 200],
      ["malgruppe", 200], ["aldersgrense", 60], ["alkohol", 60], ["befaring", 60], ["tidspunkt", 120]];
    for (const [k, max] of tekstfelt) if (k in inn) e[k] = str(inn[k], max);
    if (!e.navn) throw new HttpError(400, "Arrangementet må ha et navn.");
    if ("miljo" in inn) { if (!MILJO.includes(inn.miljo) && !(e.arrtype === BMM_TYPE && MILJO_GYLDIG.has(inn.miljo))) throw new HttpError(400, "Ugyldig valg for innendørs/utendørs."); e.miljo = inn.miljo; }
    if ("publikum" in inn) { const n = Math.round(num(inn.publikum)); if (n < 1) throw new HttpError(400, "Oppgi publikumstall."); e.publikum = n; }
    if ("dato_fra" in inn || "dato_til" in inn) {
      const fra = str(inn.dato_fra ?? e.dato_fra, 10), til = str(inn.dato_til ?? e.dato_til, 10) || fra;
      if (!isDate(fra) || !isDate(til) || til < fra) throw new HttpError(400, "Sjekk datoene.");
      e.dato_fra = fra; e.dato_til = til;
    }
    if (Array.isArray(inn.artister) && e.arrtype === "Musikkarrangement") {
      const a = [...new Set(inn.artister.map((x: unknown) => str(x, 100)).filter(Boolean))].slice(0, 40);
      if (!a.length) throw new HttpError(400, "Legg inn minst én artist.");
      e.artister = a;
    }
    if ("sted" in inn || "kommune" in inn) {
      const t = str(inn.sted ?? e.adresse?.tekst, 200);
      if (!t) throw new HttpError(400, "Stedet kan ikke være tomt.");
      e.adresse = { ...e.adresse, tekst: t, kommune: str(inn.kommune ?? e.adresse?.kommune, 100) };
    }
    e.endret = new Date().toISOString();
    await save(row.id, { event: e, title: e.navn });
    return { event: e, title: e.navn };
  }
  if (felt === "sammendrag") {
    const inn = v ?? {};
    const hs = (row.result?.hendelser ?? []) as any[];
    const result = { ...row.result };
    if ("sammendrag" in inn) result.sammendrag = str(inn.sammendrag, 3000);
    if ("akseptert_risikoniva" in inn) result.akseptert_risikoniva = str(inn.akseptert_risikoniva, 1000);
    if ("konklusjon" in inn) result.konklusjon = str(inn.konklusjon, 3000);
    if (Array.isArray(inn.storste_risikoer)) {
      const valgt = [...new Set(inn.storste_risikoer.map((n: unknown) => Math.round(num(n))))]
        .filter((n) => hs.some((h) => h.nr === n)).slice(0, 10);
      // Endrer kunden listen, gjelder kundens valg (ikke lenger utregnet automatisk).
      const auto = sorterRestrisiko(hs).slice(0, STORSTE_ANTALL).map((h) => h.nr);
      const somAuto = result.storste_auto && valgt.length === auto.length && auto.every((n) => valgt.includes(n));
      result.storste_risikoer = somAuto ? auto : valgt;
      if (!somAuto) result.storste_auto = false;
    }
    await save(row.id, { result });
    return { result };
  }
  if (LISTEFELT.includes(felt)) {
    const liste = (Array.isArray(v) ? v : []).map((x: unknown) => str(x, 400)).filter(Boolean).slice(0, 25);
    const result = { ...row.result, [felt]: liste };
    await save(row.id, { result });
    return { result };
  }
  throw new HttpError(400, "Ukjent felt.");
}

// ---------------------------------------------------------------------------
// Automatisk kvalitetssjekk etter at analysen er ferdig.
// Retter faste ordfeil (fornorskede engelske ord o.l.) og noterer funn som admin kan se.
// ---------------------------------------------------------------------------
const ORDRETTING: [RegExp, string][] = [
  [/\bStewards\b/g, "Verter"], [/\bstewards\b/g, "verter"], [/\bSteward\b/g, "Vert"], [/\bsteward\b/g, "vert"],
  [/\bCrew\b/g, "Mannskap"], [/\bcrew\b/g, "mannskap"],
  [/\bAksess\b/g, "Adkomst"], [/\baksess\b/g, "adkomst"],
  [/\bfotogrøft(en)?\b/g, "scenegrav$1"], [/\bfrontsperre(n|r|ne)?\b/g, "scenebarrikade$1"],
];
const ORDRETTING_LOP: [RegExp, string][] = [[/\bMatestasjon/g, "Matstasjon"], [/\bmatestasjon/g, "matstasjon"]];
const TALLORD: Record<string, number> = { ingen: 0, null: 0, én: 1, en: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10 };

function kvalitetssjekk(result: any, event: any, tall: { fr: any; et: any }) {
  const funn: string[] = [];
  let rettet = 0;
  const regler = event?.arrtype === LOP_TYPE ? [...ORDRETTING, ...ORDRETTING_LOP] : ORDRETTING;
  const rett = (t: any) => {
    if (typeof t !== "string") return t;
    let ut = t;
    for (const [re, ny] of regler) ut = ut.replace(re, ny);
    if (ut !== t) rettet++;
    return ut;
  };
  const tiltak = (xs: any[]) => (xs ?? []).map((x) => ({ ...x, tiltak: rett(x.tiltak) }));
  const hendelser = (result.hendelser ?? []).map((h: any) => ({
    ...h, hendelse: rett(h.hendelse), arsak: rett(h.arsak), begrunnelse: rett(h.begrunnelse), kommentar: rett(h.kommentar), omrade: rett(h.omrade),
    risikoreduserende: tiltak(h.risikoreduserende), konsekvensreduserende: tiltak(h.konsekvensreduserende),
  }));
  const ut = {
    ...result, hendelser, omrader: (result.omrader ?? []).map(rett),
    sammendrag: rett(result.sammendrag), akseptert_risikoniva: rett(result.akseptert_risikoniva),
    forutsetninger: (result.forutsetninger ?? []).map(rett), avgrensninger: (result.avgrensninger ?? []).map(rett), neste_steg: (result.neste_steg ?? []).map(rett),
  };
  // Tall foran en sone i sammendraget skal finnes blant de faktiske tallene.
  const gyldige = new Set([tall.fr.rod, tall.fr.gul, tall.fr.gronn, tall.et.rod, tall.et.gul, tall.et.gronn]);
  const re = /\b(\d+|ingen|null|én|en|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti)\s+(?:hendelser?\s+)?(?:er\s+|ligger\s+)?(?:i\s+)?(rød|røde|gul|gule|grønn|grønne)\b/gi;
  for (const m of String(ut.sammendrag ?? "").matchAll(re)) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : TALLORD[m[1].toLowerCase()];
    if (n !== undefined && !gyldige.has(n)) funn.push(`Sammendraget nevner «${m[0]}», men tallene er ${tall.fr.rod}/${tall.fr.gul}/${tall.fr.gronn} før og ${tall.et.rod}/${tall.et.gul}/${tall.et.gronn} etter tiltak (rød/gul/grønn).`);
  }
  // Like hendelsesnavn
  const sett = new Map<string, number>();
  for (const h of hendelser) {
    const k = String(h.hendelse).toLowerCase().trim();
    if (sett.has(k)) funn.push(`Hendelse ${sett.get(k)} og ${h.nr} har samme navn: «${h.hendelse}».`);
    else sett.set(k, h.nr);
  }
  // Noe tillagt arrangøren
  const alleTekster = [ut.sammendrag, ut.akseptert_risikoniva, ...ut.forutsetninger, ...ut.avgrensninger, ...ut.neste_steg,
    ...hendelser.flatMap((h: any) => [h.begrunnelse, h.kommentar])].filter(Boolean).join("\n");
  if (/arrangørens (eget )?anslag|arrangøren anslår/i.test(alleTekster)) funn.push("Teksten tillegger arrangøren et anslag («arrangørens anslag»). Sjekk at arrangøren faktisk har oppgitt det.");
  if (event?.arrtype !== "Musikkarrangement" && /showstop/i.test(alleTekster)) funn.push("Ordet «showstop» er brukt på et arrangement som ikke er musikk.");
  if (/\bkonkurs/i.test(alleTekster)) funn.push("Ordet «konkurs» er brukt (trolig fra engelsk «concourse»).");
  // Setninger som nevner legevakt og akuttmottak sammen, unntatt der det står at legevakt ikke er akuttmottak.
  const legevaktSetninger = alleTekster.split(/(?<=[.!?])\s+|\n/).filter((x) =>
    /legevakt/i.test(x) && /akuttmottak/i.test(x) && !/legevakt\w*[^.]{0,30}\b(er|regnes)\s+ikke\b|ikke\s+(som\s+)?akuttmottak/i.test(x));
  if (legevaktSetninger.length) funn.push("Legevakt og akuttmottak nevnes sammen. Sjekk at legevakt ikke er regnet som akuttmottak.");
  if (event?.arrtype === LOP_TYPE) {
    const alt = alleTekster + "\n" + hendelser.flatMap((h: any) => [...(h.risikoreduserende ?? []), ...(h.konsekvensreduserende ?? [])].map((t: any) => t.tiltak)).join("\n");
    if (!/terskel|terskler|WBGT/i.test(alt)) funn.push("Analysen nevner ingen terskler for vær (f.eks. WBGT, eller kulde og vind for skirenn) for når løpet endres eller avlyses.");
  }
  if (rettet) funn.push(`${rettet} tekstfelt fikk faste ordfeil rettet automatisk.`);
  return { ...ut, kvalitet: { funn, rettet, tidspunkt: new Date().toISOString() } };
}

// ---------------------------------------------------------------------------
// Endrede svar etter at analysen er ferdig: AI-en oppdaterer bare hendelsene som påvirkes (trekkes fra AI-kreditten).
// Hendelser som arrangøren har redigert selv, endres ikke.
// ---------------------------------------------------------------------------
const TOOL_OPPDATER = {
  name: "oppdaterte_hendelser",
  input_schema: {
    type: "object",
    properties: {
      endringer: {
        type: "array",
        items: {
          type: "object",
          properties: {
            nr: { type: "integer" }, s: { type: "integer" }, k: { type: "integer" }, begrunnelse: { type: "string" },
            risikoreduserende: TOOL_NY_HENDELSE.input_schema.properties.risikoreduserende,
            konsekvensreduserende: TOOL_NY_HENDELSE.input_schema.properties.konsekvensreduserende,
            s_etter: { type: "integer" }, k_etter: { type: "integer" }, kommentar: { type: "string" },
            hvorfor: { type: "string", description: "Én kort setning om hvilket endret svar som påvirker hendelsen" },
          },
          required: ["nr", "s", "k", "begrunnelse", "risikoreduserende", "konsekvensreduserende", "s_etter", "k_etter", "kommentar", "hvorfor"],
        },
      },
    },
    required: ["endringer"],
  },
};

async function oppdaterSvar(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const igjen = (row.ai_kreditt_ore ?? 0) - (row.ai_brukt_ore ?? 0);
  if (igjen < MIN_KREDITT_ORE) throw new HttpError(402, "AI-kreditten for denne analysen er brukt opp.");
  const qs = (row.questions ?? []) as any[];
  const gamle = { ...(row.answers ?? {}) };
  const nye: Record<string, string> = { ...gamle };
  for (const q of qs) if (body.svar && q.id in body.svar) nye[q.id] = str(body.svar[q.id], 1000);
  const endrede = qs.filter((q) => (nye[q.id] ?? "") !== (gamle[q.id] ?? ""));
  if (!endrede.length) throw new HttpError(400, "Ingen svar er endret.");
  row.answers = nye;
  const hs = (row.result?.hendelser ?? []) as any[];
  const ctx = eventContext(row) + "\n\n## Svar som arrangøren har endret\n" +
    endrede.map((q) => `- ${q.tekst}\n  Før: ${gamle[q.id] || "(ikke besvart)"}\n  Nå: ${nye[q.id] || "(ikke besvart)"}`).join("\n") +
    "\n\n## Hendelsene i analysen\n" + hs.map((h) =>
      `${h.nr}. [${h.kategori}] ${h.hendelse} – ${h.omrade}. Før: S${h.s}×K${h.k}. Etter: S${h.s_etter}×K${h.k_etter}. ` +
      `Tiltak: ${[...(h.risikoreduserende ?? []), ...(h.konsekvensreduserende ?? [])].map((t: any) => t.tiltak).join("; ")}` +
      (h.manuelt ? " (redigert av arrangøren, skal ikke endres)" : "")).join("\n");
  const v = await claude({
    context: ctx,
    prompt: "Arrangøren har endret svarene over etter at analysen var ferdig. Finn hendelsene som faktisk påvirkes av endringene, og gi en fullstendig " +
      "oppdatert vurdering bare for dem: S og K uten tiltak med begrunnelse, 2–4 risikoreduserende og 2–4 konsekvensreduserende tiltak, og S og K etter tiltak " +
      "med kommentar. Følg Arros-metoden og reglene for S og K. Hendelser som ikke påvirkes, eller som er redigert av arrangøren, skal ikke tas med. " +
      "Påvirkes ingen hendelser, svar med tom liste.",
    tool: TOOL_OPPDATER,
    maxTokens: 8000,
    cache: false,
  });
  const { kurs } = await usdNok();
  const kost = kostnadOre([v.usage], kurs);
  const { data: rest, error } = await admin.rpc("bruk_ai_kreditt", { p_id: row.id, p_ore: kost });
  if (error) console.error("Kunne ikke trekke kreditt", error);
  const tl = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) })).filter((t: any) => t.tiltak).slice(0, 6);
  const endret: number[] = [];
  const nyeHs = hs.map((h) => {
    const x = (v.input.endringer ?? []).find((e: any) => Math.round(num(e.nr)) === h.nr);
    if (!x || h.manuelt) return h;
    const s1 = clamp15(x.s), k1 = clamp15(x.k);
    const rr = tl(x.risikoreduserende), kr = tl(x.konsekvensreduserende);
    const s2 = rr.length ? Math.min(s1, clamp15(x.s_etter)) : s1, k2 = kr.length ? Math.min(k1, clamp15(x.k_etter)) : k1;
    endret.push(h.nr);
    return {
      ...h, ai_original: h.ai_original ?? Object.fromEntries(FELT_HENDELSE.map((f) => [f, h[f]])),
      s: s1, k: k1, risiko: s1 * k1, sone: sone(s1, k1), begrunnelse: str(x.begrunnelse, 600),
      risikoreduserende: rr, konsekvensreduserende: kr, s_etter: s2, k_etter: k2, risiko_etter: s2 * k2, sone_etter: sone(s2, k2),
      kommentar: rettSone(str(x.kommentar, 600), sone(s1, k1), sone(s2, k2)), oppdatert_svar: new Date().toISOString(),
    };
  });
  const result = { ...row.result, hendelser: nyeHs };
  await save(row.id, { answers: nye, result, usage: addUsage(row.usage, v.usage, "oppdater_svar") });
  return { result, answers: nye, endret, kostnad_ore: kost, igjen_ore: typeof rest === "number" ? rest : Math.max(0, igjen - kost) };
}

// ---------- Oppdatering av en ferdig analyse (ny research før arrangementet) ----------
// Én oppdatering er inkludert per analyse; flere trekkes fra potten på kontoen (profiles.oppdatering_kreditt, 49 kr stk.).
// Delt i to kall så hvert holder seg under tidsgrensen:
//   oppdater_research  -> målrettede søk (samtidige hendelser, veiarbeid og kollektiv, endringer på stedet, trusselnivå),
//                         nye artister og værvarsel. Lagres i result.oppdatering_pagaar. Kvoten trekkes her.
//   oppdater_hendelser -> AI-en oppdaterer bare hendelsene som påvirkes og kan legge til nye. Flytter funnene til result.oppdateringer.
// Feiler steg 2, ligger funnene igjen, og kunden kan prøve igjen uten ny kostnad.
const INKL_OPPDATERINGER = 1;

const TOOL_ARTISTPROFILER = {
  name: "artistprofiler",
  input_schema: { type: "object", properties: { artistprofiler: TOOL_PROFILER.input_schema.properties.artistprofiler }, required: ["artistprofiler"] },
};

function rensArtister(xs: unknown): string[] {
  const ut: string[] = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    const n = str(x, 120);
    if (n && !ut.some((u) => u.toLowerCase() === n.toLowerCase())) ut.push(n);
  }
  return ut.slice(0, 40);
}

async function oppdaterResearch(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  if (row.result?.oppdatering_pagaar) return { pagaar: row.result.oppdatering_pagaar };
  const e = row.event;
  const musikk = e.arrtype === "Musikkarrangement";
  let artister: any = null;
  if (musikk && Array.isArray(body.artister)) {
    const liste = rensArtister(body.artister);
    if (!liste.length) throw new HttpError(400, "Legg inn minst én artist.");
    const gamle = (e.artister ?? []) as string[];
    const har = (xs: string[], n: string) => xs.some((x) => x.toLowerCase() === n.toLowerCase());
    const lagt_til = liste.filter((n) => !har(gamle, n)), fjernet = gamle.filter((n) => !har(liste, n));
    if (lagt_til.length || fjernet.length) artister = { liste, lagt_til, fjernet };
  }

  const brukte = ((row.result?.oppdateringer ?? []) as any[]).length;
  let fraPott = false;
  if (brukte >= INKL_OPPDATERINGER) {
    const { data: ok, error } = await admin.rpc("bruk_oppdatering_kreditt", { p_user: userId });
    if (error) { console.error(error); throw new HttpError(500, "Kunne ikke sjekke oppdateringene du har til gode."); }
    if (!ok) throw new HttpError(402, "Den inkluderte oppdateringen er brukt. Du kan kjøpe en ny oppdatering for 49 kr.");
    fraPott = true;
  }
  try {
    const ctx = eventContext(row);
    const idag = new Date().toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Oslo" });
    const dager = Math.round((Date.parse(e.dato_fra) - Date.now()) / 864e5);
    const regler = `Dagens dato er ${idag}, og arrangementet starter om ${dager} dager. Skriv en kort, saklig oppsummering på norsk (maks ca. 250 ord) ` +
      "som linjer som starter med «- ». Ingen overskrifter eller markdown. Ta bare med det du finner støtte for i kildene. Skriv upersonlig, " +
      "som i en fagrapport, og ikke nevn AI eller Arros. Ikke ta med personopplysninger om privatpersoner. Skriv med egne ord.";
    const forrige = row.research?.samtidig?.tekst ? `\n\nDette ble funnet om samtidige hendelser da analysen ble laget:\n${row.research.samtidig.tekst}` : "";
    const prompt = `Analysen ble laget tidligere. Gjør en OPPDATERING før arrangementet på ${e.adresse.tekst}` +
      `${e.adresse.kommune ? ", " + e.adresse.kommune + " kommune" : ""}${e.omrade ? ` (${e.omrade})` : ""}, ${ukedag(e.dato_fra)}` +
      `${e.dato_til !== e.dato_fra ? " – " + ukedag(e.dato_til) : ""}. Søk BARE etter dette:\n` +
      "1. Samtidige hendelser samme dager og dagen før og etter: konserter, festivaler, idrettskamper, markeringer, demonstrasjoner, statsbesøk og andre store arrangementer i kommunen og nabokommunene.\n" +
      "2. Veiarbeid, stengte veier og endringer i kollektivtrafikken (tog, buss, T-bane, trikk, ferje) rundt stedet i perioden. Statens vegvesen, Bane NOR og kollektivselskapene er gode kilder.\n" +
      "3. Endringer på eller ved stedet: byggearbeid, stengte områder, ombygging, nye regler eller hendelser på stedet siden analysen ble laget.\n" +
      "4. Gjeldende nasjonalt trusselnivå fra PST og eventuelle nye råd fra politiet om arrangementer.\n" +
      "Ikke undersøk på nytt det som ikke endrer seg, som flomfare, terreng og klima. Si tydelig hva som er NYTT eller ENDRET sammenlignet med det som ble funnet før. " +
      `Finner du ikke noe nytt om et punkt, skriv det kort.${forrige}\n\n${regler}`;
    const jobber: Promise<any>[] = [research({ context: ctx, prompt, maxSearches: 6 })];
    if (artister?.lagt_til.length) {
      jobber.push(research({
        context: ctx,
        prompt: `Nye artister er lagt til: ${artister.lagt_til.join(", ")}. For hver artist: sjanger og publikum (alder, typisk publikum), ` +
          "typisk publikumsatferd (moshpit, crowdsurfing, trengsel foran scenen, rus), popularitet og forventet pågang, kjente hendelser ved " +
          "artistens konserter (skader, trengsel, avbrudd, vold, trusler) og forhold ved showet som påvirker sikkerheten (pyro, stage diving). " +
          `Avslutt med de viktigste risikomomentene. ${regler}`,
        maxSearches: Math.min(6, 2 + artister.lagt_til.length),
      }));
    }
    const [funn, art] = await Promise.all(jobber);
    const vasket = await vask(ctx, "oppdatert research før arrangementet", funn.tekst);
    const met = await varsel(e);
    let usage = row.usage ?? {};
    for (const u of funn.usages) usage = addUsage(usage, u, "oppdatering_research");
    if (vasket.usage) usage = addUsage(usage, vasket.usage, "vask");
    if (art) for (const u of art.usages) usage = addUsage(usage, u, "oppdatering_artister");
    const pagaar = {
      id: crypto.randomUUID(), tidspunkt: new Date().toISOString(), fra_pott: fraPott, dager_til: dager,
      funn: { tekst: vasket.tekst, kilder: funn.kilder },
      artister: artister ? { ...artister, tekst: art?.tekst ?? "", kilder: art?.kilder ?? [] } : null,
      varsel: met || "",
    };
    await save(row.id, { result: { ...row.result, oppdatering_pagaar: pagaar }, usage });
    const { data: p } = await admin.from("profiles").select("oppdatering_kreditt").eq("id", userId).maybeSingle();
    return { pagaar, oppdatering_kreditt: p?.oppdatering_kreditt ?? 0 };
  } catch (err) {
    if (fraPott) await admin.rpc("gi_tilbake_oppdatering_kreditt", { p_user: userId });
    throw err;
  }
}

const TOOL_OPPDATER_RESEARCH = {
  name: "oppdatert_analyse",
  input_schema: {
    type: "object",
    properties: {
      oppsummering: { type: "string", description: "2–4 setninger: hva som er nytt siden analysen ble laget, og hva det betyr for arrangementet" },
      endringer: TOOL_OPPDATER.input_schema.properties.endringer,
      nye_hendelser: { type: "array", description: "Bare hendelser som er helt nye og ikke dekkes av eksisterende hendelser. Høyst 3. Tom liste hvis ingen.", items: TOOL_NY_HENDELSE.input_schema },
    },
    required: ["oppsummering", "endringer", "nye_hendelser"],
  },
};

async function oppdaterHendelser(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const pg = row.result?.oppdatering_pagaar;
  if (!pg) throw new HttpError(409, "Det er ingen oppdatering i gang.");
  const usages: Usage[] = [];
  const event = { ...row.event };
  let profiler = row.profiler ?? {};
  if (pg.artister) {
    event.artister = pg.artister.liste;
    const fjern = new Set((pg.artister.fjernet as string[]).map((n) => n.toLowerCase()));
    let aps = ((profiler.artistprofiler ?? []) as any[]).filter((a) => !fjern.has(String(a.artist ?? "").toLowerCase()));
    if (pg.artister.lagt_til.length) {
      const ap = await claude({
        context: eventContext({ ...row, event }),
        prompt: `Lag artistprofil etter DSB vedlegg 4 for disse nye artistene, én per artist: ${pg.artister.lagt_til.join(", ")}. ` +
          `Bygg på denne researchen:\n${pg.artister.tekst || "(ingen funn)"}\nHold alle tekstfelt korte (maks 1–2 setninger). «ukjent» bare der det ikke finnes noe grunnlag.`,
        tool: TOOL_ARTISTPROFILER, maxTokens: 4000, cache: false,
      });
      usages.push(ap.usage);
      aps = [...aps, ...(Array.isArray(ap.input.artistprofiler) ? ap.input.artistprofiler.slice(0, 20) : [])];
    }
    profiler = { ...profiler, artistprofiler: aps.slice(0, 40) };
  }
  const ny = { ...row, event, profiler };
  const hs = (row.result?.hendelser ?? []) as any[];
  const ctx = eventContext(ny) + `\n\n## Ny informasjon fra oppdatert research (${new Date(pg.tidspunkt).toLocaleDateString("nb-NO", { timeZone: "Europe/Oslo" })})\n` +
    pg.funn.tekst + (pg.artister ? `\n\nArtister lagt til: ${pg.artister.lagt_til.join(", ") || "ingen"}. Artister fjernet: ${pg.artister.fjernet.join(", ") || "ingen"}.\n${pg.artister.tekst}` : "") +
    (pg.varsel ? `\n\n${pg.varsel}` : "") +
    "\n\n## Hendelsene i analysen\n" + hs.map((h) =>
      `${h.nr}. [${h.kategori}] ${h.hendelse} – ${h.omrade}. Før: S${h.s}×K${h.k}. Etter: S${h.s_etter}×K${h.k_etter}. ` +
      `Tiltak: ${[...(h.risikoreduserende ?? []), ...(h.konsekvensreduserende ?? [])].map((t: any) => t.tiltak).join("; ")}` +
      (h.manuelt ? " (redigert av arrangøren, skal ikke endres)" : "")).join("\n");
  const verktoy = JSON.parse(JSON.stringify(TOOL_OPPDATER_RESEARCH));
  verktoy.input_schema.properties.nye_hendelser.items.properties.fase.enum = faserFor(row.event);
  const v = await claude({
    context: ctx,
    prompt: "Analysen er oppdatert med ny research før arrangementet (se over). Finn hendelsene som faktisk påvirkes av det som er NYTT eller ENDRET, " +
      "og gi en fullstendig oppdatert vurdering bare for dem: S og K uten tiltak med begrunnelse, 2–4 risikoreduserende og 2–4 konsekvensreduserende tiltak, " +
      "og S og K etter tiltak med kommentar. Feltet «hvorfor» skal si kort hvilken ny opplysning som påvirker hendelsen. Følg Arros-metoden og reglene for S og K. " +
      "Hendelser som ikke påvirkes, eller som er redigert av arrangøren, skal ikke tas med. Fjernede artister skal ikke lenger brukes som grunnlag. " +
      "Legg bare til nye hendelser hvis den nye informasjonen gir en risiko som ingen eksisterende hendelse dekker. Er det ikke noe nytt som påvirker analysen, " +
      "svar med tomme lister og si det i oppsummeringen.",
    tool: verktoy, maxTokens: 10000, cache: false,
  });
  usages.push(v.usage);
  const tl = (xs: any) => (Array.isArray(xs) ? xs : []).map((t: any) => ({ tiltak: str(t?.tiltak, 400), dsb: str(t?.dsb, 40) })).filter((t: any) => t.tiltak).slice(0, 6);
  const endret: number[] = [];
  // S og K før og etter oppdateringen, så kunden kan se hva som er endret (f = før oppdateringen, n = nå).
  const risikoEndring: Record<number, { f: number[]; n: number[] }> = {};
  const nyeHs = hs.map((h) => {
    const x = (v.input.endringer ?? []).find((e: any) => Math.round(num(e.nr)) === h.nr);
    if (!x || h.manuelt) return h;
    const s1 = clamp15(x.s), k1 = clamp15(x.k);
    const rr = tl(x.risikoreduserende), kr = tl(x.konsekvensreduserende);
    const s2 = rr.length ? Math.min(s1, clamp15(x.s_etter)) : s1, k2 = kr.length ? Math.min(k1, clamp15(x.k_etter)) : k1;
    endret.push(h.nr);
    risikoEndring[h.nr] = { f: [h.s, h.k, h.s_etter, h.k_etter], n: [s1, k1, s2, k2] };
    return {
      ...h, ai_original: h.ai_original ?? Object.fromEntries(FELT_HENDELSE.map((f) => [f, h[f]])),
      s: s1, k: k1, risiko: s1 * k1, sone: sone(s1, k1), begrunnelse: str(x.begrunnelse, 600),
      risikoreduserende: rr, konsekvensreduserende: kr, s_etter: s2, k_etter: k2, risiko_etter: s2 * k2, sone_etter: sone(s2, k2),
      kommentar: rettSone(str(x.kommentar, 600), sone(s1, k1), sone(s2, k2)), oppdatert_research: pg.tidspunkt,
    };
  });
  const lagtTil: number[] = [];
  for (const x of (Array.isArray(v.input.nye_hendelser) ? v.input.nye_hendelser : []).slice(0, 3)) {
    if (nyeHs.length >= 120 || !str(x?.hendelse, 200)) continue;
    const s1 = clamp15(x.s), k1 = clamp15(x.k);
    const rr = tl(x.risikoreduserende), kr = tl(x.konsekvensreduserende);
    const s2 = rr.length ? Math.min(s1, clamp15(x.s_etter)) : s1, k2 = kr.length ? Math.min(k1, clamp15(x.k_etter)) : k1;
    const nr = nyeHs.length + 1;
    nyeHs.push({
      nr, hendelse: str(x.hendelse, 200), kategori: (KATEGORIER as readonly string[]).includes(x.kategori) ? x.kategori : "Andre hendelser",
      arsak: str(x.arsak, 600), fase: str(x.fase, 40) || "Hele arrangementet", omrade: str(x.omrade, 100),
      s: s1, k: k1, risiko: s1 * k1, sone: sone(s1, k1), begrunnelse: str(x.begrunnelse, 600),
      risikoreduserende: rr, konsekvensreduserende: kr, s_etter: s2, k_etter: k2, risiko_etter: s2 * k2, sone_etter: sone(s2, k2),
      kommentar: rettSone(str(x.kommentar, 600), sone(s1, k1), sone(s2, k2)), lagt_til: new Date().toISOString(), kilde: "oppdatering",
    });
    lagtTil.push(nr);
  }
  const hvorfor = Object.fromEntries((v.input.endringer ?? []).filter((x: any) => endret.includes(Math.round(num(x.nr))))
    .map((x: any) => [Math.round(num(x.nr)), str(x.hvorfor, 300)]));
  const oppdatering = {
    id: pg.id, tidspunkt: pg.tidspunkt, fullfort: new Date().toISOString(), fra_pott: pg.fra_pott, dager_til: pg.dager_til,
    oppsummering: str(v.input.oppsummering, 1200), funn: pg.funn, varsel: pg.varsel,
    artister: pg.artister ? { lagt_til: pg.artister.lagt_til, fjernet: pg.artister.fjernet, tekst: pg.artister.tekst, kilder: pg.artister.kilder } : null,
    endret, hvorfor, lagt_til: lagtTil, risiko: risikoEndring,
  };
  const { oppdatering_pagaar: _p, ...resten } = row.result;
  const result = { ...resten, hendelser: nyeHs, oppdateringer: [...(row.result.oppdateringer ?? []), oppdatering] };
  let usage = row.usage;
  for (const u of usages) usage = addUsage(usage, u, "oppdatering_hendelser");
  await save(row.id, { event, profiler, result, usage });
  return { result, event, profiler, oppdatering };
}

// ---------- Engelske sammendrag (maks én A4-side, 3 inkludert per analyse) ----------
// To typer: «avvikling» (artister, management, gjester) og «rigg» (opp- og nedrigg, ofte utenlandsk riggcrew).
// AI-en skriver bare teksten på engelsk. Utvalget (de fem med høyest restrisiko i fasene), risikotall og sanitetstall
// regnes ut her og lagres sammen med teksten, så et lagret sammendrag ser likt ut når det hentes fram igjen.
// Sammendragene ligger i result.engelske. 3 er inkludert per analyse; kjøpte ligger i en pott på kontoen (profiles.engelsk_kreditt).
const MAKS_ENGELSK = 3;
const RIGGFASER = ["Opprigg", "Nedrigg"];
const HMS_KATEGORI = "HMS under opprigg, avvikling og nedrigg";
const erRigg = (h: any) => RIGGFASER.includes(h.fase) || (h.kategori === HMS_KATEGORI && h.fase === "Hele arrangementet");

const TOOL_ENGELSK = {
  name: "engelsk_sammendrag",
  input_schema: {
    type: "object",
    properties: {
      event_summary: { type: "string" },
      hendelser: { type: "array", items: { type: "object", properties: {
        nr: { type: "integer" }, title: { type: "string" }, explanation: { type: "string" } }, required: ["nr", "title", "explanation"] } },
      medical_summary: { type: "string" },
      security_organisation: { type: "string" },
      site_safety: { type: "string" },
      emergency: { type: "string" },
    },
    required: ["event_summary", "hendelser", "medical_summary", "security_organisation", "site_safety", "emergency"],
  },
};

const toppRestrisiko = (hs: any[]) => sorterRestrisiko(hs).slice(0, 5);

async function fingeravtrykk(row: any) {
  const r = row.result ?? {};
  const grunnlag = JSON.stringify([row.event, row.sanitet, row.answers, r.sammendrag, r.hendelser]);
  const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(grunnlag));
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function engelsk(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const type = body.type === "rigg" ? "rigg" : "avvikling";
  const lagret = (row.result?.engelske ?? []) as any[];
  // De 5 første per analyse er inkludert. Deretter trekkes ett fra potten på kontoen (profiles.engelsk_kreditt), som gis tilbake hvis AI-en feiler.
  let fraPott = false;
  if (lagret.length >= MAKS_ENGELSK) {
    const { data: ok, error } = await admin.rpc("bruk_engelsk_kreditt", { p_user: userId });
    if (error) { console.error(error); throw new HttpError(500, "Kunne ikke sjekke sammendragene du har til gode."); }
    if (!ok) throw new HttpError(402, `Du har brukt de ${MAKS_ENGELSK} inkluderte sammendragene for denne analysen og har ingen ekstra til gode. Du kan kjøpe 10 til, som kan brukes på alle analysene dine.`);
    fraPott = true;
  }
  try {

  const alle = (row.result?.hendelser ?? []) as any[];
  const utvalg = alle.filter((h) => (type === "rigg" ? erRigg(h) : !erRigg(h)));
  if (!utvalg.length) throw new HttpError(400, type === "rigg" ? "Analysen har ingen hendelser for opp- og nedrigg." : "Analysen har ingen hendelser for avviklingen.");
  const topp = toppRestrisiko(utvalg);
  const tabell = topp.map((h) =>
    `${h.nr}. [${h.kategori}, fase: ${h.fase}] ${h.hendelse}. Årsak: ${h.arsak}. Område: ${h.omrade || "-"}. ` +
    `Før tiltak S${h.s}×K${h.k}=${h.risiko}, etter tiltak S${h.s_etter}×K${h.k_etter}=${h.risiko_etter}. ` +
    `Risikoreduserende: ${(h.risikoreduserende ?? []).map((t: any) => t.tiltak).join("; ")}. ` +
    `Konsekvensreduserende: ${(h.konsekvensreduserende ?? []).map((t: any) => t.tiltak).join("; ")}. Kommentar: ${h.kommentar || "-"}`).join("\n");
  const riggTiltak = type === "rigg" ? utvalg.filter((h) => !topp.includes(h)).map((h) =>
    `- ${h.hendelse}: ${[...(h.risikoreduserende ?? []), ...(h.konsekvensreduserende ?? [])].map((t: any) => t.tiltak).join("; ")}`).join("\n") : "";
  const felles = "Skriv på klart, nøkternt britisk engelsk, upersonlig, uten markdown. Tonen skal være rolig og profesjonell og bygge tillit gjennom konkrete fakta " +
    "og tiltak, uten å overdrive eller bagatellisere risiko, og uten reklamespråk. Ikke legg til opplysninger som ikke står i analysen. " +
    "Navn på steder, selskaper og personer beholdes som de er.\n\n";
  const hendelseTekst = "- hendelser: én per hendelse over, samme nr og samme rekkefølge. title: kort engelsk tittel (maks 8 ord). explanation: kort hva som kan skje, " +
    "og deretter hvordan det håndteres (de viktigste tiltakene), maks 35 ord. Ikke skriv risikotall; de vises i en egen kolonne.\n";
  const prompt = type === "rigg"
    ? "Lag et ENGELSK sikkerhetssammendrag av ROS-analysen for OPP- OG NEDRIGG. Det skal få plass på én A4-side sammen med tabeller som nettsiden lager selv, " +
      "og leses av riggcrew, teknikere og leverandører, ofte omreisende og ikke norskspråklige. Formålet er at de raskt forstår stedet, de viktigste farene " +
      "under rigging og hvordan de håndteres. " + felles +
      `De fem hendelsene i opp- og nedrigg med høyest restrisiko (etter tiltak), i denne rekkefølgen:\n${tabell}\n\n` +
      (riggTiltak ? `Andre hendelser og tiltak i opp- og nedrigg:\n${riggTiltak}\n\n` : "") +
      "Skriv:\n" +
      "- event_summary: hva arrangementet er, hvor, og forhold ved stedet som betyr noe for rigging (inne/ute, underlag, adkomst for kjøretøy, " +
      "årstid og vær, samtidig bruk av området). Maks 70 ord.\n" + hendelseTekst +
      "- site_safety: de viktigste reglene og ordningene for arbeid på området i opp- og nedrigg slik analysen beskriver dem (f.eks. HMS-ansvarlig, " +
      "verneutstyr, løft og arbeid i høyden, kjøretøy på området, sikring mot vær). Bare det som står i analysen. Maks 60 ord.\n" +
      "- emergency: kort hvor nærmeste akuttmottak er og omtrentlig kjøretid, som i faktor I/J, og hvor førstehjelp finnes hvis analysen sier det. " +
      "Ikke skriv nødnumre; de vises separat. Maks 30 ord.\n" +
      "- medical_summary og security_organisation: tom tekst."
    : "Lag et ENGELSK sammendrag av ROS-analysen for AVVIKLINGEN av arrangementet. Det skal få plass på én A4-side sammen med tabeller som nettsiden lager selv, " +
      "og leses av engelskspråklige samarbeidspartnere: særlig artister og deres management og crew, men også leverandører og gjester. " +
      "Formålet er at de skal forstå arrangementet og se at det ligger en grundig risikovurdering og et godt planverk bak. " + felles +
      `Norsk sammendrag fra analysen:\n${row.result?.sammendrag ?? ""}\n\n` +
      `De fem hendelsene under avviklingen med høyest restrisiko (etter tiltak), i denne rekkefølgen:\n${tabell}\n\n` +
      "Skriv:\n" +
      "- event_summary: hva arrangementet er, hvor og når, publikum og de viktigste forholdene som påvirker sikkerheten. Maks 70 ord.\n" + hendelseTekst +
      "- medical_summary: kort om sanitetsberedskapen for publikum (og for deltakerne hvis det finnes) og hvordan arrangøren planlegger bemanningen " +
      "i forhold til veilederens anbefaling, inkludert begrunnelsen hvis den avviker. Ikke gjenta antall personell; tallene vises i en egen tabell. " +
      "Avstand til akuttmottak kan nevnes som i faktor I/J. Maks 45 ord.\n" +
      "- security_organisation: sikkerhetsorganisasjonen slik arrangøren har beskrevet den (vaktselskap, antall vakter, verter, frivillige, roller). " +
      "Bruk BARE det arrangøren selv har oppgitt i feltene eller svarene; ikke tiltak som analysen foreslår. Er ingenting oppgitt, skriv tom tekst. Maks 45 ord.\n" +
      "- site_safety og emergency: tom tekst.";

  const { input, usage } = await claude({ context: eventContext(row), prompt, tool: TOOL_ENGELSK, maxTokens: 3000, cache: false });
  const tekst = new Map(((input.hendelser ?? []) as any[]).map((x: any) => [Number(x.nr), x]));
  const sone = (f: string) => ({ rod: utvalg.filter((h) => h[f] === "rød").length, gul: utvalg.filter((h) => h[f] === "gul").length, gronn: utvalg.filter((h) => h[f] === "grønn").length });
  const san = row.sanitet, an = san?.anbefaling, kv = san?.kundevalg, ds = row.profiler?.deltakersanitet;
  const fire = (x: any) => (x ? [x.ambulanser, x.forstehjelpere, x.leger, x.sykepleiere].map((v) => (v === undefined || v === null || v === "" ? "–" : String(v))) : null);
  const nytt = {
    id: crypto.randomUUID(), type, fp: await fingeravtrykk(row), generert: new Date().toISOString(),
    event_summary: str(input.event_summary, 900),
    hendelser: topp.map((h) => ({ nr: h.nr, title: str(tekst.get(h.nr)?.title, 120) || h.hendelse, explanation: str(tekst.get(h.nr)?.explanation, 450),
      s: h.s, k: h.k, s_etter: h.s_etter, k_etter: h.k_etter })),
    omfang: { antall: utvalg.length, kategorier: new Set(utvalg.map((h) => h.kategori)).size, for: sone("sone"), etter: sone("sone_etter") },
    medical_summary: type === "avvikling" ? str(input.medical_summary, 600) : "",
    security_organisation: type === "avvikling" ? str(input.security_organisation, 600) : "",
    site_safety: type === "rigg" ? str(input.site_safety, 700) : "",
    emergency: type === "rigg" ? str(input.emergency, 350) : "",
    sanitet: type === "avvikling" && san?.total !== undefined ? {
      anbefalt: fire(an), planlagt: kv && kv.valg !== "anbefalt" && kv.ambulanser !== undefined ? fire(kv) : null,
      antall: kv && kv.valg !== "anbefalt" && kv.ambulanser === undefined ? kv.antall ?? null : null,
      enhet: !!an?.egen_enhet, poeng: san.total, deltakere: fire(ds) } : null,
  };
  const engelske = [...lagret, { ...nytt, fra_pott: fraPott }];
  const { engelsk: _gammel, ...resten } = row.result ?? {};
  await save(row.id, { result: { ...resten, engelske }, usage: addUsage(row.usage, usage, "engelsk") });
  const { data: p } = await admin.from("profiles").select("engelsk_kreditt").eq("id", userId).maybeSingle();
  return { engelske, engelsk_kreditt: p?.engelsk_kreditt ?? 0 };
  } catch (e) {
    if (fraPott) await admin.rpc("gi_tilbake_engelsk_kreditt", { p_user: userId });
    throw e;
  }
}

// Admin: kvalitetsfunn i de siste analysene.
async function adminKvalitet(userId: string) {
  const { data: p } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (p?.role !== "admin") throw new HttpError(403, "Bare for admin.");
  const { data, error } = await admin.from("ros_analyses").select("id,title,created_at,status,result,usage").eq("status", "ferdig")
    .order("created_at", { ascending: false }).limit(30);
  if (error) throw new HttpError(500, "Kunne ikke hente analysene.");
  return { analyser: (data ?? []).map((r: any) => ({
    id: r.id, title: r.title, created_at: r.created_at, kostnad_usd: r.usage?.cost_usd ?? null,
    funn: r.result?.kvalitet?.funn ?? null, antall: r.result?.hendelser?.length ?? 0,
  })) };
}

// Versjonsnummer for eksport nr. n: 1.0, 1.01 … 1.09, 1.1, 1.11 … 1.99, 2.0 …
function versjon(n: number) {
  const v = 99 + Math.max(1, n);
  const maj = Math.floor(v / 100), min = v % 100;
  return `${maj}.${min === 0 ? "0" : min % 10 === 0 ? String(min / 10) : String(min).padStart(2, "0")}`;
}

// Logo til forsiden. Logoer ligger i kundens logobibliotek (tabellen logoer), og analysen peker på én av dem.
// body.logo = data-URL (PNG/JPEG/WebP, maks ca. 500 kB) legger logoen i biblioteket (samme bilde lagres bare én gang),
// body.logo_id = en logo kunden allerede har, ingen av dem = fjern logoen fra analysen.
async function logo(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  let logoId: string | null = null;
  let data: string | null = null;
  if (body.logo) {
    data = String(body.logo);
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new HttpError(400, "Logoen må være et PNG-, JPG- eller WebP-bilde.");
    if (data.length > 700_000) throw new HttpError(400, "Logoen er for stor. Bruk et mindre bilde.");
    const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
    const hash = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const { data: finnes } = await admin.from("logoer").select("id").eq("user_id", userId).eq("hash", hash).maybeSingle();
    if (finnes) logoId = finnes.id;
    else {
      const { data: ny, error } = await admin.from("logoer").insert({ user_id: userId, data, hash }).select("id").single();
      if (error) throw new HttpError(400, /høyst 20/.test(error.message) ? "Du kan ha høyst 20 logoer. Slett en du ikke bruker." : "Kunne ikke lagre logoen.");
      logoId = ny.id;
    }
  } else if (body.logo_id) {
    const { data: l } = await admin.from("logoer").select("id").eq("id", str(body.logo_id, 60)).eq("user_id", userId).maybeSingle();
    if (!l) throw new HttpError(404, "Fant ikke logoen.");
    logoId = l.id;
  }
  await save(row.id, { logo_id: logoId, logo_data: null });
  return { ok: true, logo_id: logoId };
}

// Registrerer en eksport og returnerer versjonsnummeret som skal stå på forsiden.
async function eksport(userId: string, body: any) {
  const row = await getRow(str(body.id, 60), userId);
  expectStatus(row, "ferdig");
  const format = body.format === "word" ? "word" : "pdf";
  const { data: n, error } = await admin.rpc("neste_eksport", { p_id: row.id });
  if (error || typeof n !== "number") { console.error(error); throw new HttpError(500, "Kunne ikke registrere eksporten."); }
  const v = versjon(n);
  const logg = [...(row.result?.eksportlogg ?? []), { versjon: v, format, tid: new Date().toISOString() }].slice(-100);
  await save(row.id, { result: { ...row.result, eksportlogg: logg } });
  return { versjon: v, antall: n };
}

// Forbruk fra kall som feilet (claude() legger det ved feilen) lagres på analysen. Feiler dette, ignoreres det.
async function tellFeiletForbruk(body: any, uid: string, e: unknown) {
  try {
    const us: Usage[] = (e as any)?.usages ?? [];
    const id = str(body?.id, 60);
    if (!us.length || !id || !uid) return;
    const { data } = await admin.from("ros_analyses").select("usage").eq("id", id).eq("user_id", uid).maybeSingle();
    if (!data) return;
    await admin.from("ros_analyses").update({ usage: addUsage(data.usage, sumUsage(us), `feilet_${str(body?.action, 30)}`) }).eq("id", id);
  } catch { /* ikke viktig nok til å stoppe svaret */ }
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  let body: any = {}, uid = "";
  try {
    if (req.method !== "POST") throw new HttpError(405, "Bare POST.");
    const auth = req.headers.get("Authorization") ?? "";
    const { data: { user } } = await admin.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) throw new HttpError(401, "Du må være innlogget.");
    uid = user.id;

    body = await req.json().catch(() => ({}));
    const steg: Record<string, (u: string, b: any) => Promise<unknown>> =
      { opprett, research: researchSteg, detaljer, analyser, tiltak, oppsummer, kontroll, rediger, ai_hendelse: aiHendelse, legg_til: leggTil, rediger_tekst: redigerTekst, logo, eksport, engelsk,
        oppdater_svar: oppdaterSvar, oppdater_research: oppdaterResearch, oppdater_hendelser: oppdaterHendelser, admin_kvalitet: adminKvalitet };
    const fn = steg[body.action];
    if (!fn) throw new HttpError(400, "Ukjent handling.");
    const out = await fn(user.id, body);
    return new Response(JSON.stringify(out), { headers });
  } catch (e) {
    // Et steg som feiler etter at AI-en har svart, skal likevel telle kostnaden i analysen.
    await tellFeiletForbruk(body, uid, e);
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error(e);
    const msg = e instanceof HttpError ? e.message : "Uventet feil på serveren.";
    return new Response(JSON.stringify({ error: msg }), { status, headers });
  }
});
