// ============================================================================
// SANITETSBEREGNING – DSB «Veileder for sikkerhet ved store arrangementer»,
// vedlegg 2, bilag B (poengtabell 1–3 og tabell 4 «Anbefalt sanitetsberedskap»).
// Faktor F (publikumstall) og H (årstid) regnes ut i koden. De øvrige faktorene
// velges av AI-en ut fra arrangementet og researchen, med begrunnelse.
//
// TABELL_4 er kontrollert mot originaltabellen i veilederen 2026-12-09.
// ============================================================================

export const TABELL_4_VERSJON = "2026-12-09-kontrollert";

type Valg = { id: string; tekst: string; poeng: number };
export const FAKTORER: Record<string, { navn: string; valg: Valg[] }> = {
  A: { navn: "Type arrangement", valg: [
    { id: "klassisk", tekst: "Klassisk musikk", poeng: 2 },
    { id: "pop_rock", tekst: "Pop-/rockekonsert", poeng: 5 },
    { id: "dans", tekst: "Dansetilstelning", poeng: 8 },
    { id: "festival", tekst: "Musikkfestival", poeng: 3 },
    { id: "bal_fyrverkeri", tekst: "Bål og fyrverkeri", poeng: 4 },
  ] },
  B: { navn: "Lokalitet", valg: [
    { id: "innendors", tekst: "Innendørs", poeng: 1 },
    { id: "stadion", tekst: "Stadion / idrettsarena", poeng: 2 },
    { id: "ute_innhegnet", tekst: "Utendørs, innhegnet", poeng: 2 },
    { id: "ute_ovrig", tekst: "Utendørs for øvrig", poeng: 3 },
    { id: "gate", tekst: "Gatearrangement", poeng: 4 },
    { id: "midl_bygning", tekst: "Midlertidig bygning utendørs", poeng: 4 },
    { id: "camping", tekst: "Inkludert camping", poeng: 5 },
  ] },
  C: { navn: "Stå- eller sitteplasser", valg: [
    { id: "sitte", tekst: "Sitteplasser", poeng: 1 },
    { id: "blandet", tekst: "Blandet", poeng: 2 },
    { id: "sta", tekst: "Ståplasser", poeng: 3 },
  ] },
  D: { navn: "Publikumsprofil", valg: [
    { id: "familier", tekst: "Blandet, med familier", poeng: 2 },
    { id: "uten_familier", tekst: "Blandet, uten familier", poeng: 3 },
    { id: "voksne", tekst: "Overveiende voksne", poeng: 3 },
    { id: "barn_tenaringer", tekst: "Overveiende barn / tenåringer", poeng: 4 },
    { id: "eldre", tekst: "Overveiende eldre", poeng: 4 },
    { id: "rivaliserende", tekst: "Blandet, med rivaliserende grupper", poeng: 5 },
  ] },
  E: { navn: "Bakgrunnsinformasjon", valg: [
    { id: "god_lav", tekst: "God dokumentasjon, lav skadefrekvens", poeng: -1 },
    { id: "god_middels", tekst: "God dokumentasjon, middels skadefrekvens", poeng: 1 },
    { id: "god_hoy", tekst: "God dokumentasjon, høy skadefrekvens", poeng: 2 },
    { id: "ingen", tekst: "Ingen dokumentasjon", poeng: 3 },
  ] },
  G: { navn: "Forventet køtid", valg: [
    { id: "under4", tekst: "Under 4 timer", poeng: 1 },
    { id: "over4", tekst: "Over 4 timer", poeng: 2 },
    { id: "over12", tekst: "Over 12 timer", poeng: 3 },
  ] },
  I: { navn: "Avstand til nærmeste akuttmottak", valg: [
    { id: "under30", tekst: "Under 30 minutter med bil", poeng: 0 },
    { id: "over30", tekst: "Over 30 minutter med bil", poeng: 2 },
  ] },
  J: { navn: "Type mottaksenhet", valg: [
    { id: "flere", tekst: "Flere akuttmottak", poeng: 1 },
    { id: "stort", tekst: "Stort akuttmottak", poeng: 2 },
    { id: "lite", tekst: "Lite akuttmottak", poeng: 3 },
  ] },
};

export const RESSURSER_K: Valg[] = [
  { id: "sying", tekst: "Sying", poeng: -2 },
  { id: "rontgen", tekst: "Røntgen", poeng: -2 },
  { id: "lett_kirurgi", tekst: "Lett kirurgi", poeng: -2 },
  { id: "gips", tekst: "Gipsing", poeng: -2 },
  { id: "psykologisk", tekst: "Psykologisk førstehjelp", poeng: -2 },
];

// Faktor F – forventet antall besøkende
const F_TRINN: [number, number][] = [
  [1000, 1], [3000, 2], [5000, 8], [10000, 12], [20000, 16], [30000, 20],
  [40000, 24], [60000, 28], [80000, 34], [100000, 42], [200000, 50], [300000, 58],
];
export function faktorF(publikum: number) {
  for (const [grense, p] of F_TRINN) if (publikum < grense) return { poeng: p, tekst: `Under ${grense.toLocaleString("nb-NO")}` };
  return { poeng: 58, tekst: "300 000 eller flere (tabellens øverste trinn)" };
}

// Faktor H – årstid (desember–februar vinter, mars–mai vår, juni–august sommer, september–november høst)
export function faktorH(dato: string) {
  const m = Number(dato.slice(5, 7));
  if ([12, 1, 2].includes(m)) return { poeng: 2, tekst: "Vinter" };
  if ([3, 4, 5].includes(m)) return { poeng: 1, tekst: "Vår" };
  if ([6, 7, 8].includes(m)) return { poeng: 2, tekst: "Sommer" };
  return { poeng: 1, tekst: "Høst" };
}

// Merknader til tabell 4, slik de står i veilederen
export const TABELL_4_MERKNADER = [
  "Antallet helsearbeidere i tabellen bør være til stede til enhver tid. Ved arrangementer over lengre tid må det også planlegges med avløsere.",
  "Det bør alltid være minst 2 førstehjelpere til stede. Ved mindre arrangementer uten spesiell risiko er anbefalt minimum 2 førstehjelpere per 1 000 publikummere for de første 3 000.",
  "Ambulanse: 2 personer og utstyr etter nasjonale bestemmelser. Antallet er ekstra ressurs for å forsterke ordinær ambulansetjeneste. Ambulansene må ikke stå på plassen, men være innen 10 minutters rekkevidde. AMK kan disponere dem til andre oppdrag etter avtale, men må da stille med erstatning.",
  "Førstehjelpere er personell med utdanning i førstehjelp, f.eks. fra Røde Kors Hjelpekorps eller Norsk Folkehjelp, og med nødvendig utstyr.",
  "Ekstra utstyr: tepper, bårer, bandasjer o.l.",
];

// Tabell 4 – anbefalt sanitetsberedskap ut fra totalpoeng (kontrollert, se toppen).
export const TABELL_4 = [
  { fra: -99, til: 20, ambulanser: "0", forstehjelpere: "2", leger: "0", sykepleiere: "0–1", egen_enhet: false, ekstra_utstyr: false },
  { fra: 21, til: 25, ambulanser: "1", forstehjelpere: "4", leger: "0", sykepleiere: "1", egen_enhet: false, ekstra_utstyr: false },
  { fra: 26, til: 30, ambulanser: "1", forstehjelpere: "4", leger: "0", sykepleiere: "2", egen_enhet: false, ekstra_utstyr: false },
  { fra: 31, til: 35, ambulanser: "2", forstehjelpere: "12", leger: "1", sykepleiere: "2", egen_enhet: false, ekstra_utstyr: false },
  { fra: 36, til: 40, ambulanser: "2", forstehjelpere: "20", leger: "2", sykepleiere: "4", egen_enhet: false, ekstra_utstyr: false },
  { fra: 41, til: 50, ambulanser: "2–3", forstehjelpere: "40", leger: "3", sykepleiere: "6", egen_enhet: false, ekstra_utstyr: false },
  { fra: 51, til: 60, ambulanser: "2–3", forstehjelpere: "60", leger: "4", sykepleiere: "8", egen_enhet: true, ekstra_utstyr: true },
  { fra: 61, til: 65, ambulanser: "2–3", forstehjelpere: "80", leger: "4", sykepleiere: "10", egen_enhet: true, ekstra_utstyr: true },
  { fra: 66, til: 999, ambulanser: "2–3", forstehjelpere: "80+", leger: "4+", sykepleiere: "12+", egen_enhet: true, ekstra_utstyr: true },
];

export function beregn(ai: any, publikum: number, dato: string) {
  const linjer: { faktor: string; id?: string | string[]; navn: string; valg: string; poeng: number; begrunnelse: string }[] = [];
  for (const key of ["A", "B", "C", "D", "E"]) {
    const f = FAKTORER[key];
    const v = f.valg.find((x) => x.id === ai?.[key]?.valg) ?? f.valg[f.valg.length - 1];
    linjer.push({ faktor: key, id: v.id, navn: f.navn, valg: v.tekst, poeng: v.poeng, begrunnelse: String(ai?.[key]?.begrunnelse ?? "").slice(0, 400) });
  }
  const F = faktorF(publikum);
  linjer.push({ faktor: "F", navn: "Forventet antall besøkende", valg: F.tekst, poeng: F.poeng, begrunnelse: `Oppgitt publikum: ${publikum.toLocaleString("nb-NO")}.` });
  const G = FAKTORER.G.valg.find((x) => x.id === ai?.G?.valg) ?? FAKTORER.G.valg[0];
  linjer.push({ faktor: "G", id: G.id, navn: FAKTORER.G.navn, valg: G.tekst, poeng: G.poeng, begrunnelse: String(ai?.G?.begrunnelse ?? "").slice(0, 400) });
  const H = faktorH(dato);
  linjer.push({ faktor: "H", navn: "Årstid", valg: H.tekst, poeng: H.poeng, begrunnelse: "Ut fra datoen." });
  for (const key of ["I", "J"]) {
    const f = FAKTORER[key];
    const v = f.valg.find((x) => x.id === ai?.[key]?.valg) ?? f.valg[f.valg.length - 1];
    linjer.push({ faktor: key, id: v.id, navn: f.navn, valg: v.tekst, poeng: v.poeng, begrunnelse: String(ai?.[key]?.begrunnelse ?? "").slice(0, 400) });
  }
  const valgteK = RESSURSER_K.filter((r) => Array.isArray(ai?.K?.valg) && ai.K.valg.includes(r.id));
  linjer.push({
    faktor: "K", id: valgteK.map((r) => r.id), navn: "Ressurser på plassen",
    valg: valgteK.length ? valgteK.map((r) => r.tekst).join(", ") : "Ingen kjente",
    poeng: valgteK.reduce((s, r) => s + r.poeng, 0),
    begrunnelse: String(ai?.K?.begrunnelse ?? "").slice(0, 400),
  });
  const total = linjer.reduce((s, l) => s + l.poeng, 0);
  const rad = TABELL_4.find((r) => total >= r.fra && total <= r.til) ?? TABELL_4[TABELL_4.length - 1];
  // Merknaden til tabell 4: minst 2 førstehjelpere per 1 000 publikummere for de første 3 000. Tabellen kan gi færre
  // (f.eks. 2 førstehjelpere ved 2 500 publikum), så det høyeste av de to brukes.
  const minimum = Math.ceil((Math.min(Math.max(publikum, 0), 3000) * 2) / 1000);
  const fraTabell = parseInt(rad.forstehjelpere, 10);
  if (Number.isFinite(fraTabell) && minimum > fraTabell && !/\+/.test(rad.forstehjelpere)) {
    return {
      linjer, total, anbefaling: { ...rad, forstehjelpere: String(minimum), forstehjelpere_tabell: rad.forstehjelpere },
      merknader: [`Antall førstehjelpere er økt fra ${rad.forstehjelpere} i tabellen til ${minimum}, etter merknaden om minst 2 førstehjelpere per 1 000 publikummere for de første 3 000.`, ...TABELL_4_MERKNADER],
      tabell_versjon: TABELL_4_VERSJON,
    };
  }
  return { linjer, total, anbefaling: rad, merknader: TABELL_4_MERKNADER, tabell_versjon: TABELL_4_VERSJON };
}

// Arrangøren kan overstyre hver faktor. Faktorer som endres får begrunnelsen «Satt av arrangøren».
// Eldre analyser uten id på linjene slås opp på teksten.
function linjeId(l: any): string | string[] | undefined {
  if (l.id !== undefined) return l.id;
  if (l.faktor === "K") return RESSURSER_K.filter((r) => String(l.valg).includes(r.tekst) ||
    (r.id === "psykologisk" && String(l.valg).includes("Psykologisk hjelp"))).map((r) => r.id);
  return FAKTORER[l.faktor]?.valg.find((v) => v.tekst === l.valg)?.id;
}
export function omregn(san: any, valg: any, publikum: number, dato: string) {
  const ai: any = {};
  for (const l of san?.linjer ?? []) {
    if (l.faktor === "F" || l.faktor === "H") continue;
    ai[l.faktor] = { valg: linjeId(l), begrunnelse: l.begrunnelse };
  }
  let endret = false;
  for (const key of ["A", "B", "C", "D", "E", "G", "I", "J"]) {
    const ny = valg?.[key];
    if (typeof ny !== "string" || !FAKTORER[key].valg.some((v) => v.id === ny)) continue;
    if (ai[key]?.valg !== ny) { ai[key] = { valg: ny, begrunnelse: "Satt av arrangøren." }; endret = true; }
  }
  if (Array.isArray(valg?.K)) {
    const ny = RESSURSER_K.map((r) => r.id).filter((id) => valg.K.includes(id));
    const gml = Array.isArray(ai.K?.valg) ? [...ai.K.valg].sort().join() : "";
    if ([...ny].sort().join() !== gml) { ai.K = { valg: ny, begrunnelse: "Satt av arrangøren." }; endret = true; }
  }
  if (!endret) return san;
  return { ...beregn(ai, publikum, dato), kundevalg: san?.kundevalg };
}

// Faktor K ut fra arrangørens egen bemanning i steg 3. K velges før kunden har lagt inn bemanningen, så den oppdateres her:
// lege gir sying og psykologisk førstehjelp, sykepleier gir psykologisk førstehjelp. Ressurser legges bare til, aldri fjernes.
// Gjelder bare når kunden har oppgitt egne tall (færre eller flere), så anbefalingen ikke påvirker seg selv.
export function medBemanning(san: any, publikum: number, dato: string) {
  const kv = san?.kundevalg;
  if (!kv || kv.valg === "anbefalt" || !Array.isArray(san?.linjer)) return san;
  const leger = Number(kv.leger) || 0, syk = Number(kv.sykepleiere) || 0;
  const nye = [...(leger > 0 ? ["sying", "psykologisk"] : []), ...(syk > 0 ? ["psykologisk"] : [])];
  const kLinje = san.linjer.find((l: any) => l.faktor === "K");
  const gml: string[] = kLinje ? (linjeId(kLinje) as string[] ?? []) : [];
  const alle = RESSURSER_K.map((r) => r.id).filter((id) => gml.includes(id) || nye.includes(id));
  if (alle.length === gml.length) return san;
  const ai: any = {};
  for (const l of san.linjer) {
    if (l.faktor === "F" || l.faktor === "H") continue;
    ai[l.faktor] = { valg: linjeId(l), begrunnelse: l.begrunnelse };
  }
  const deler = [leger ? `${leger} ${leger === 1 ? "lege" : "leger"}` : "", syk ? `${syk} ${syk === 1 ? "sykepleier" : "sykepleiere"}` : ""].filter(Boolean).join(" og ");
  ai.K = { valg: alle, begrunnelse: `Ut fra arrangørens planlagte bemanning for publikum (${deler}).` };
  return { ...beregn(ai, publikum, dato), kundevalg: kv };
}

// Skjema for AI-ens valg av faktorer + publikums- og artistprofil (DSB vedlegg 3 og 4)
const faktorValg = (key: string, hva = "") => ({
  type: "object",
  description: `Faktor ${key}: ${FAKTORER[key].navn}${hva ? ". " + hva : ""}`,
  properties: {
    valg: { type: "string", enum: FAKTORER[key].valg.map((v) => v.id) },
    begrunnelse: { type: "string", description: `Én kort setning som begrunner valget for faktor ${key} (${FAKTORER[key].navn}), og ingenting annet` },
  },
  required: ["valg", "begrunnelse"],
});
const nivaa = { type: "string", enum: ["lav", "middels", "høy", "ukjent"] };
const jaNei = { type: "string", enum: ["ja", "nei", "ukjent"] };

// Lag- og supporterprofil og deltakerprofil for idrettsarrangement (i stedet for artistprofil).
const LAGPROFIL = {
  type: "array",
  description: "Én per lag, leir eller fanmiljø som deltar (f.eks. hjemmelag og bortelag).",
  items: {
    type: "object",
    properties: {
      navn: { type: "string" },
      supportermiljo: { type: "string", description: "Størrelse og atferd hos supportermiljøet" },
      grupperinger: { type: "string", description: "Kjente grupperinger, f.eks. ultras eller risikosupportere" },
      pyro: { type: "string", description: "Bruk av bluss og pyro" },
      rivalisering: { type: "string", description: "Historikk og rivalisering mot motstanderen" },
      tidligere_hendelser: { type: "string" },
      sikkerhetsapparat: { type: "string", description: "Eget sikkerhetsapparat eller supporterkontakt" },
      voldsniva: nivaa,
    },
    required: ["navn", "supportermiljo", "grupperinger", "pyro", "rivalisering", "tidligere_hendelser", "sikkerhetsapparat", "voldsniva"],
  },
};
const DELTAKERPROFIL = {
  type: "array",
  description: "Én per gruppe utøvere eller deltakere (ofte bare én).",
  items: {
    type: "object",
    properties: {
      navn: { type: "string", description: "Gruppen, f.eks. «Spillerne» eller «Ryttere og hester»" },
      antall: { type: "string" },
      alder_og_niva: { type: "string" },
      barn: jaNei,
      kjente_navn: { type: "string", description: "Kjente utøvere som trekker publikum" },
      fysisk_belastning: { type: "string", description: "Hvor fysisk krevende og skadeutsatt konkurransen er" },
      tidligere_hendelser: { type: "string" },
      egen_sanitet: { type: "string", description: "Lege, fysioterapeut eller annen sanitet for utøverne, hvis kjent" },
    },
    required: ["navn", "antall", "alder_og_niva", "barn", "kjente_navn", "fysisk_belastning", "tidligere_hendelser", "egen_sanitet"],
  },
};

// Egen sanitetsvurdering for deltakerne i løp, ritt og renn. DSB-tabellen gjelder publikum, så dette er en faglig vurdering
// ut fra antall deltakere, distanse, terreng, vær og nivå – ikke en beregning.
const heltall = (d: string) => ({ type: "integer", minimum: 0, description: d });
export const DELTAKERSANITET = {
  type: "object",
  description: "Anbefalt sanitet for deltakerne (kommer i tillegg til sanitet for publikum).",
  properties: {
    grunnlag: { type: "string", description: "Kort om det vurderingen bygger på: antall deltakere, distanse, terreng, vær, nivå og eventuelle kjente tall fra tidligere år" },
    poster: {
      type: "array",
      description: "Sanitetsposter: start, mål og langs løypa. Plasser dem der det er flest skader eller lengst til vei, og ved matstasjoner der det passer. " +
        "Hjertestartere står i utstyret for posten der de plasseres. Mobile enheter (f.eks. sykkel, ATV, scooter eller båt) tas med som egne poster der løypa går langt fra vei.",
      items: {
        type: "object",
        properties: {
          sted: { type: "string", description: "F.eks. «Målområdet» eller «Matstasjon ved 25 km»" },
          bemanning: { type: "string", description: "F.eks. «1 lege, 2 sykepleiere, 4 førstehjelpere»" },
          utstyr: { type: "string", description: "F.eks. hjertestarter, varmetelt, kjøling, båre" },
        },
        required: ["sted", "bemanning", "utstyr"],
      },
    },
    forstehjelpere: heltall("Totalt antall førstehjelpere for deltakerne"),
    sykepleiere: heltall("Totalt antall sykepleiere for deltakerne"),
    leger: heltall("Totalt antall leger for deltakerne"),
    ambulanser: heltall("Ambulanser som er satt av til deltakerne (egne eller avtalt med AMK)"),
    begrunnelse: { type: "string", description: "Hvorfor dette er nok, med vekt på hvor lang tid det tar før hjelp når fram til en deltaker med hjertestans eller alvorlig skade" },
  },
  required: ["grunnlag", "poster", "forstehjelpere", "sykepleiere", "leger", "ambulanser", "begrunnelse"],
};

// Profilverktøyet tilpasset arrangementstypen. Idrett får lag- og/eller deltakerprofil i stedet for artistprofil.
// Løp, ritt og renn får deltakerprofil og deltakersanitet.
export function profilVerktoy(profiler: ("lag" | "deltaker")[] | null, medDeltakersanitet = false) {
  if (!profiler) return TOOL_PROFILER;
  const props: any = { ...TOOL_PROFILER.input_schema.properties };
  delete props.artistprofiler;
  if (profiler.includes("lag")) props.lagprofiler = LAGPROFIL;
  if (profiler.includes("deltaker")) props.deltakerprofiler = DELTAKERPROFIL;
  if (medDeltakersanitet) props.deltakersanitet = DELTAKERSANITET;
  return {
    ...TOOL_PROFILER,
    description: medDeltakersanitet
      ? "Publikumsprofil (DSB vedlegg 3), deltakerprofil, faktorer for sanitetsberegning for publikum (vedlegg 2, bilag B) og egen sanitet for deltakerne."
      : !profiler.length ? "Publikumsprofil (DSB vedlegg 3) og faktorer for sanitetsberegning (vedlegg 2, bilag B)."
      : "Publikumsprofil (DSB vedlegg 3), lag- og/eller deltakerprofil for idretten, og faktorer for sanitetsberegning (vedlegg 2, bilag B).",
    input_schema: { ...TOOL_PROFILER.input_schema, properties: props, required: Object.keys(props) },
  };
}

export const TOOL_PROFILER = {
  name: "profiler_og_sanitet",
  description: "Publikumsprofil (DSB vedlegg 3), artistprofil (vedlegg 4) og faktorer for sanitetsberegning (vedlegg 2, bilag B).",
  input_schema: {
    type: "object",
    properties: {
      sanitetsfaktorer: {
        type: "object",
        properties: {
          A: { ...faktorValg("A"), description: "Velg nærmeste type. For arrangementer som ikke er musikk: velg den som ligner mest i publikumsatferd, og forklar." },
          B: faktorValg("B"), C: faktorValg("C"), D: faktorValg("D"),
          E: faktorValg("E", "«God dokumentasjon» krever kjente tall på skader eller pasienter fra tidligere tilsvarende arrangementer. Finnes ikke slike tall, velges «ingen»"),
          G: faktorValg("G", "Den lengste tiden publikum forventes å stå i KØ, f.eks. ved innslipp. Dette er IKKE åpningstid eller varighet " +
            "på arrangementet. Normalt «under4». «over4» eller «over12» bare når det er grunn til å vente kø i mange timer, f.eks. folk som " +
            "står i kø over natten for gode plasser eller ved camping-innsjekk."),
          I: faktorValg("I", "Kjøretid fra arrangementsstedet til nærmeste sykehus med akuttmottak. Legevakt er ikke akuttmottak"),
          J: faktorValg("J", "Typen akuttmottak publikum fraktes til. Begrunnelsen skal nevne sykehuset. Legevakt regnes ikke som akuttmottak, og «flere akuttmottak» betyr flere sykehus med akuttmottak"),
          K: {
            type: "object",
            properties: {
              valg: { type: "array", items: { type: "string", enum: RESSURSER_K.map((r) => r.id) }, description: "Behandlingsressurser på stedet. Bare helsepersonell for publikum teller; lege eller sanitet for utøvere eller artister (f.eks. ringside-lege) regnes ikke med. Ta med det som følger av planlagt helsepersonell for publikum: lege gir normalt sying, og lege eller sykepleier gir psykologisk førstehjelp. Lett kirurgi, røntgen og gipsing bare hvis arrangøren uttrykkelig har oppgitt det; pasienter som trenger slik behandling, sendes i praksis videre. Tom liste hvis det ikke er planlagt helsepersonell eller slike ressurser." },
              begrunnelse: { type: "string" },
            },
            required: ["valg", "begrunnelse"],
          },
        },
        required: ["A", "B", "C", "D", "E", "G", "I", "J", "K"],
      },
      publikumsprofil: {
        type: "object",
        properties: {
          alder: { type: "string" }, kjonnsfordeling: { type: "string" }, gruppestorrelse: { type: "string" },
          fysikk: { type: "string" }, situasjon: { type: "string", description: "Vær/årstid, helg/hverdag, overnatting" },
          oppforsel: { type: "string", description: "Forventet oppførsel og livsstil, erfaring fra tidligere" },
          vold: nivaa, lovloshet: nivaa,
          rusmidler: { type: "string" }, berusningsgrad: nivaa,
          ventede_hendelser: { type: "string" },
          risiko_personskade: nivaa, risiko_materiell_skade: nivaa, generell_risiko: nivaa,
          saerskilte_behov: { type: "string" },
        },
        required: ["alder", "kjonnsfordeling", "gruppestorrelse", "fysikk", "situasjon", "oppforsel", "vold", "lovloshet",
          "rusmidler", "berusningsgrad", "ventede_hendelser", "risiko_personskade", "risiko_materiell_skade", "generell_risiko", "saerskilte_behov"],
      },
      artistprofiler: {
        type: "array",
        description: "Én per artist. Tom liste hvis det ikke er et musikkarrangement.",
        items: {
          type: "object",
          properties: {
            artist: { type: "string" },
            erfaring_tidligere: { type: "string" }, punktlighet: nivaa,
            oppfordringer_til_publikum: { type: "string" }, tidligere_ulykker: { type: "string" },
            budskap: { type: "string" }, radikalitet: nivaa, lovloshet: nivaa, vold: jaNei,
            ut_i_publikum: jaNei, publikum_pa_scenen: jaNei, spesialeffekter: jaNei, pyroteknikk: jaNei,
            samarbeidsvillighet: nivaa, eget_sikkerhetspersonale: jaNei,
          },
          required: ["artist", "erfaring_tidligere", "punktlighet", "oppfordringer_til_publikum", "tidligere_ulykker", "budskap",
            "radikalitet", "lovloshet", "vold", "ut_i_publikum", "publikum_pa_scenen", "spesialeffekter", "pyroteknikk",
            "samarbeidsvillighet", "eget_sikkerhetspersonale"],
        },
      },
    },
    required: ["sanitetsfaktorer", "publikumsprofil", "artistprofiler"],
  },
};
