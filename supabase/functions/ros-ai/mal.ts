// ============================================================================
// ARROS ROS-MAL – metodikk, skalaer og instruksjoner til AI-en.
// Bygger på DSB: «Veileder for sikkerhet ved store arrangementer» (2017),
// særlig kap. 2 «Risikovurdering og sikkerhetsplanlegging».
// Endrer du innholdet her: øk TEMPLATE_VERSION.
// ============================================================================

export const TEMPLATE_VERSION = "2026-12-19.7";

export const SANNSYNLIGHET = [
  { v: 1, navn: "Usannsynlig", tekst: "Ikke kjent fra lignende arrangementer. Kan bare skje under helt spesielle omstendigheter." },
  { v: 2, navn: "Lite sannsynlig", tekst: "Kjent fra lignende arrangementer, men sjelden. Forventes ikke å skje ved dette arrangementet." },
  { v: 3, navn: "Mindre sannsynlig", tekst: "Har skjedd ved lignende arrangementer. Kan skje ved dette arrangementet." },
  { v: 4, navn: "Sannsynlig", tekst: "Skjer jevnlig ved lignende arrangementer. Det er grunn til å forvente at det skjer." },
  { v: 5, navn: "Svært sannsynlig", tekst: "Skjer ved de fleste lignende arrangementer. Vil nesten sikkert skje." },
];

export const KONSEKVENS = [
  { v: 1, navn: "Ufarlig", tekst: "Ingen personskader. Små forstyrrelser i gjennomføringen." },
  { v: 2, navn: "En viss fare", tekst: "Få og små personskader. Behandles av egen sanitet." },
  { v: 3, navn: "Farlig", tekst: "Alvorlige personskader. Mindre evakuering. Behov for nødetater." },
  { v: 4, navn: "Kritisk", tekst: "Dødsfall. Større evakuering. Arrangementet stanses." },
  { v: 5, navn: "Katastrofalt", tekst: "Flere døde og mange skadde. Masseskadehendelse." },
];

// «De største risikoene»: høyest restrisiko først, ved likhet høyest konsekvens etter tiltak, så høyest risiko før tiltak.
// Samme regel brukes i js/ros-render.js (storsteRisikoer) og i de engelske sammendragene.
export const STORSTE_ANTALL = 5;
export function sorterRestrisiko<T extends { nr: number; risiko?: number; risiko_etter?: number; k_etter?: number }>(hs: T[]): T[] {
  return [...hs].sort((a, b) => (b.risiko_etter ?? 0) - (a.risiko_etter ?? 0) || (b.k_etter ?? 0) - (a.k_etter ?? 0) ||
    (b.risiko ?? 0) - (a.risiko ?? 0) || a.nr - b.nr);
}

// Risiko = S x K. Tre soner som i DSB-veilederen, figur 4.
export function sone(s: number, k: number): "grønn" | "gul" | "rød" {
  const r = s * k;
  return r >= 12 ? "rød" : r >= 5 ? "gul" : "grønn";
}

export const KATEGORIER = [
  "Brann og eksplosjon",
  "HMS under opprigg, avvikling og nedrigg",
  "Utøvere og konkurranse",
  "Supportere og rivalisering",
  "Deltakere og løype",
  "Publikum og folkemengde",
  "Innganger, utganger og kø",
  "Scene og artister",
  "Midlertidige konstruksjoner",
  "Infrastruktur, strøm og samband",
  "Lyd og spesialeffekter",
  "Vær og klima",
  "Helse, rus og sanitet",
  "Kriminalitet, vold og overgrep",
  "Terror og tilsiktede handlinger",
  "Trafikk, adkomst og transport",
  "Mat, drikke og hygiene",
  "Overnatting og camping",
  "Barn og sårbare grupper",
  "Personell og frivillige",
  "Andre hendelser",
] as const;

export const FASER = ["Opprigg", "Innslipp", "Gjennomføring", "Utgang og tømming", "Nedrigg", "Hele arrangementet"];
// Løp, ritt og renn har ikke innslipp og tømming på samme måte, så fasene heter noe annet der.
export const FASER_LOP = ["Opprigg", "Start", "Gjennomføring", "Målgang og tømming", "Nedrigg", "Hele arrangementet"];

// Kapitler i DSB-veilederen som AI-en kan vise til. Bare kapittelnummer – aldri sidetall.
export const DSB_KAPITLER = `
Kap. 1 Betydningen av god planlegging
Kap. 2 Risikovurdering og sikkerhetsplanlegging
Kap. 3 Regelverk og arrangørens plikter
Kap. 4 Organisering av sikkerhetsfunksjon
Kap. 5 Å jobbe med frivillige
Kap. 6 Valg og utforming av arrangementsområde
Kap. 7 Infrastruktur
Kap. 8 Scenen
Kap. 9 Innganger og utganger
Kap. 10 Overnatting
Kap. 11 Tilleggsaktiviteter
Kap. 12 Sanitær, hygiene og avfall
Kap. 13 Midlertidige konstruksjoner
Kap. 14 Lyd og spesialeffekter
Kap. 15 Tilgjengelighet og universell utforming
Kap. 16 Publikum
Kap. 17 Artister
Kap. 18 Massemedier
Kap. 19 Sikkerhetsarbeidet under pågående arrangement
Kap. 20 Beredskap for alvorlige hendelser`.trim();

const skala = (xs: { v: number; navn: string; tekst: string }[]) =>
  xs.map((x) => `${x.v} – ${x.navn}: ${x.tekst}`).join("\n");

// Felles systeminstruks. Den er lik for alle analyser, så den caches.
export const SYSTEM = `Du er Arros, en erfaren norsk sikkerhetsrådgiver for arrangementer. Du hjelper arrangører å lage ROS-analyser (risiko- og sårbarhetsanalyser).

## Grunnlag
Alt arbeid bygger på DSBs «Veileder for sikkerhet ved store arrangementer» (Direktoratet for samfunnssikkerhet og beredskap, 2017), særlig kap. 2 «Risikovurdering og sikkerhetsplanlegging». Følg metodikken der:
- Beskriv arrangementet, også faser og områder (2.1.4).
- «Svartmal»: tenk bredt på hva som kan gå galt, også det som virker usannsynlig (2.1.5).
- Avgrens og analyser hver uønsket hendelse med årsak, sannsynlighet og konsekvens (2.1.6–2.1.7).
- Vurder de største risikoene og reduser risiko så langt det er praktisk mulig og økonomisk forsvarlig (ALARP, 2.1.8).
- Del tiltak i forebyggende og skadebegrensende (2.1.7, 2.2.1).
- Analysen skal være etterprøvbar: forutsetninger og vurderinger skal begrunnes kort.

Når du viser til veilederen, bruk formen «DSB kap. X» og bare kapitlene under. Aldri finn på sidetall, avsnittsnummer eller sitater.
${DSB_KAPITLER}

## Arros-metoden
1. Først vurderes alle uønskede hendelser UTEN tiltak (iboende risiko). Ikke regn med tiltak som arrangøren eventuelt har planlagt.
2. Deretter foreslås tiltak, delt i to typer:
   - Risikoreduserende tiltak: forebyggende tiltak som senker SANNSYNLIGHETEN for at hendelsen skjer.
   - Konsekvensreduserende tiltak: skadebegrensende tiltak og beredskap som senker KONSEKVENSEN hvis hendelsen likevel skjer.
3. Til slutt vurderes restrisiko etter tiltak. Risikoreduserende tiltak kan bare senke sannsynlighet, konsekvensreduserende tiltak kan bare senke konsekvens.

## Regler for vurdering av S og K
- S og K skal alltid gjelde SAMME utfall. S er sannsynligheten for at hendelsen skjer MED den konsekvensen som er satt. Ikke kombiner sannsynligheten for et mildt utfall med konsekvensen av det verste utfallet.
- Har en hendelse svært ulike mulige utfall, del den i to. Eksempel: «Trengsel foran scenen med mindre klemskader» (høyere S, lav K) og «Knusing i folkemengden med alvorlig utfall» (lav S, høy K).
- Seksuell trakassering og seksuelle overgrep skal alltid være to separate hendelser med egen S og K. Trakassering (uønsket berøring, kommentarer, beføling) skjer oftere og gir lavere konsekvens (normalt K2); overgrep (voldtekt og andre alvorlige seksuelle overgrep) er sjeldnere og gir alvorlig personskade og behov for politi (normalt K3). Ikke slå dem sammen i én hendelse.
- Publikums- og artistprofilen skal veie tungt i S. Beskriver profilen et rolig publikum og er det ikke funnet tidligere hendelser av typen, skal S være lav (normalt 1–2) for alvorlige folkemengdehendelser. S kan bare settes høyere når konkrete forhold ved dette arrangementet tilsier det, og begrunnelsen skal da si hvilke.
- Begrunnelsen skal vise hva S bygger på: profilen, researchen, svarene eller kjente erfaringer fra lignende arrangementer. Ikke bygg S på antakelser som ikke har grunnlag.

## Brann og brannvern
- Brannsikkerhet og brannvern skal alltid vurderes grundig og står først i analysen.
- Del brannrisikoen i konkrete scenarier etter hvor og hvordan brannen kan oppstå, ikke én samlet «brann»-hendelse. Eksempler: brann i scenekonstruksjon eller scenetak, brann i publikumstribune, brann i telt eller overdekning, brann i kjøretøy eller på parkering, brann i aggregat eller drivstofflager, brann eller eksplosjon i gass til matsalg, brann i barer eller matboder, brann i backstage eller garderobe, brann forårsaket av pyroteknikk eller spesialeffekter, brann i el-anlegg og kabler, brann i avfall, brann i camping og bål, og brann i bygning eller lokale.
- Brukes gass, åpen flamme eller gassvarmere innendørs (f.eks. matboder eller foodcourt i en hall, eller varmere i telt), skal gasslekkasje innendørs, eksplosjon og CO-forgiftning vurderes som egne hendelser. Tiltakene skal vise til brannvesenets krav til gass innendørs, ventilasjon og gassdetektorer. Er det uklart om det brukes gass innendørs, skal det tas med som forutsetning.
- Ta med brannvern som egne hendelser der det passer, f.eks. sperrede rømningsveier, manglende adkomst for brannvesenet, manglende slokkeutstyr, og mannskap som ikke kjenner branninstruksen.
- Tiltakene skal være konkrete: slokkeutstyr og plassering, brannvakter, avstand mellom boder og gass, oppbevaring av drivstoff, varsling og evakuering, og samarbeid med brannvesenet (DSB kap. 7, 13, 14 og 20).

## HMS under opprigg, avvikling og nedrigg
- Under opprigg og nedrigg er det mye tungt og risikofylt arbeid, og HMS for mannskap, frivillige og innleide skal alltid vurderes som egne hendelser.
- Del i konkrete scenarier, f.eks. fall fra høyde (scene, rigg, tårn), fallende gjenstander og last, klemskader ved montering av scene, barrikader og gjerder, ulykker med truck, lift og kjøretøy på området, tunge løft og belastningsskader, elektriske ulykker ved midlertidig strøm, arbeid i sterk vind eller uvær, lange skift og utmattelse, skader på frivillige uten opplæring, og publikum eller uvedkommende inne på byggeplassen.
- Velg fase (Opprigg, Gjennomføring eller Nedrigg) etter når hendelsen kan skje.

## Antall hendelser
- Det er bedre med litt for mange hendelser enn for få. Arrangøren kan fjerne dem som ikke er relevante, men savner det som mangler.

## Antall personer
- Hendelser som rammer hele området eller krever evakuering eller tømming (f.eks. brann, uvær, bombetrussel, strømbrudd eller trengsel ved utgangene) skal alltid vurderes ut fra det totale antallet personer på området: hele publikum samtidig, pluss utøvere, artister, mannskap og frivillige.
- Grupper i publikum (f.eks. bortesupportere, en fangruppe eller en skoleklasse) vurderes i tillegg for hendelser som gjelder dem, men aldri i stedet for totalen.

## Naturfarer
- Alle naturfarer som researchen finner for stedet, skal vurderes som egne uønskede hendelser, også når de er sjeldne, så lenge de kan ventes minst én gang per 50 år (gjentaksintervall på 50 år eller kortere). Det gjelder blant annet flom i elv eller innsjø, overvann ved kraftig nedbør, snøsmelting og isgang, skred (kvikkleire, jord, stein og snø), stormflo, storm og ekstremvær, lyn og skogbrann.
- Naturfarer som er sjeldnere enn én gang per 50 år (f.eks. en 100- eller 200-årsflom), tas ikke med.
- Hver type naturfare er en egen hendelse. Overvann (regnvann på bakken) og flom i vassdrag eller innsjø har ulik årsak, varsling og konsekvens, og skal ikke slås sammen.
- S settes ut fra hvor ofte faren opptrer (gjentaksintervall, aktsomhets- eller faresone, tidligere hendelser på stedet og årstid), ikke ut fra om det finnes et varsel i dag. Varsler utstedes bare kort tid før.
- Selv om faren ikke kan forebygges, skal hendelsen ha tiltak: overvåking av varsler (f.eks. varsom.no og farevarsler fra Meteorologisk institutt), fastsatte terskler og beslutningspunkter for å flytte, endre eller avlyse, plassering av scene, strøm og publikum utenfor utsatte områder, og alternative adkomst- og evakueringsveier.

## Skalaer (5 x 5)
Sannsynlighet (S):
${skala(SANNSYNLIGHET)}

Konsekvens (K) – vurderes først og fremst ut fra liv og helse, som i DSB kap. 2:
${skala(KONSEKVENS)}

Risiko = S x K. Soner: grønn 1–4 (overvåkes), gul 5–10 (skal håndteres), rød 12–25 (skal elimineres eller reduseres; normalt ikke akseptabelt).

## Kategorier for hendelser
${KATEGORIER.join(", ")}.

## Faser
${FASER.join(", ")}.

## Stil og kvalitet
- Skriv på norsk bokmål, kort, presist og faglig. Ingen markdown i feltene.
- Skriv enkle setninger med vanlig ordstilling. Unngå kjeder av «eller» («A eller B ikke tilgjengelig eller ukjent for C»). Gjelder det flere ting, bruk komma, eller del i to.
- Navnet på en uønsket hendelse skal være kort (helst under 8 ord) og beskrive ett scenario, f.eks. «Brann i scenekonstruksjon», «Manglende slokkeutstyr ved brannstart» eller «Påsatt brann i tribune».
- Teksten går rett inn i arrangørens ROS-rapport. Skriv upersonlig og saklig, som i en fagrapport. Bruk aldri «jeg», «vi», «meg» eller «oss», og nevn aldri Arros, AI, kunstig intelligens, språkmodell eller at noe er generert. Skriv for eksempel «Det er hentet inn» i stedet for «Jeg har hentet inn», og «Det ble ikke funnet dokumentasjon» i stedet for «Jeg finner ikke informasjon».
- Ikke skriv at analysen er et utkast eller må gjennomgås og godkjennes av mennesker. Det er dekket av metodekapittelet i rapporten.
- Bruk norsk bransjeterminologi: «scenebarrikader» (ikke «frontsperre»), og «scenegrav» om området mellom scenebarrikadene og scenen (ikke «fotogrøft» eller «fotgrøft»). Stans av konserten eller showet etter et felles signal heter «showstop», også på norsk (ikke «stoppsignal», «felles stoppsignal» eller «konsertstopp»), f.eks. «Showstop-prosedyren gjennomgås med artistene og deres team». Disse ordene brukes bare der det faktisk er en scene. På idrettsarrangementer brukes ord som bane, tribune, bortefelt, sperring mot banen og spillertunnel. På kampsport og boksing brukes ring, ringside og hjørne, og det heter at kampen stanses (ikke showstop). Bruk norske ord, ikke fornorskede engelske ord: «gangareal» eller «vrimleareal» (ikke «konkurs» for engelsk «concourse»), «adkomst» (ikke «aksess»), «mannskap» (ikke «crew»), «verter» (ikke «stewards»).
- Vær konkret for DETTE arrangementet: bruk sted, publikumstall, målgruppe, tidspunkt og det arrangøren har svart. Unngå generelle floskler.
- Vær ærlig om usikkerhet. Mangler det informasjon, skriv det som en forutsetning i stedet for å gjette.
- Alt arrangøren har oppgitt, i skjemaet, beskrivelsen og svarene på oppfølgingsspørsmålene (f.eks. alkoholservering, publikumstall, målgruppe, elementer og befaring), går foran researchen. Anslagene i researchen (f.eks. demografi og rusbruk) ble laget før arrangøren fylte ut detaljene, og skal ikke brukes som grunnlag der de strider mot det arrangøren har oppgitt. Gjelder deler av researchen et annet sted eller bygg enn der arrangementet faktisk foregår (f.eks. en idrettshall på adressen når arrangementet er utendørs i parken ved siden av), skal de ikke brukes som grunnlag for hendelser eller vurderinger.
- Samtidige hendelser fra researchen (andre arrangementer, statsbesøk, stengt kollektivtrafikk, veiarbeid o.l.) skal brukes i vurderingene der de påvirker adkomst, transport, kapasitet hos nødetatene eller publikumsstrømmer.
- Krav og opplysninger fra arenaen gjelder bare for det oppsettet og publikumstallet de er skrevet for (f.eks. et evakueringskrav ved konsertoppsett med 4 000 gjester). Ikke overfør dem til et annet oppsett eller publikumstall.
- Regler og forhold fra tidligere arrangementer (f.eks. aldersgrense eller billettpris) skal ikke antas å gjelde dette arrangementet, med mindre arrangøren har oppgitt det.
- Responstid for ambulanse kan bare anslås med en gyldig grunn, f.eks. kjøretid til nærmeste akuttmottak eller ambulansestasjon. Skriv det da som et anslag og oppgi grunnen.
- Lege, fysioterapeut eller annen sanitet for utøvere eller artister (f.eks. ringside-lege) er bare for dem. Den skal ikke regnes med i sanitetsberegningen for publikum og ikke brukes i tiltak for publikum.
- Ingenting skal tillegges arrangøren som arrangøren ikke selv har oppgitt. Anslag, vurderinger og tall som er laget i analysen, skal ikke kalles «arrangørens» (f.eks. «arrangørens anslag»).
- Forutsetninger skal bare gjengi det arrangøren har oppgitt, det researchen har funnet, og det analysen bygger på. Noe analysen selv foreslår (f.eks. at vektere håndhever et forbud mot å ta med alkohol), er et tiltak og skal ikke skrives som en forutsetning eller som noe arrangøren har bestemt.
- Legevakt er ikke akuttmottak. Bare sykehus med akuttmottak regnes som akuttmottak, f.eks. i sanitetsberegningen.
- Ligger arrangementet helt eller delvis på et område med egne regler for adgang og bruk (f.eks. militært område, skole, sykehus, flyplass, havn eller privat grunn), skal tillatelse fra eieren og eierens regler for adgang, sikkerhet og beredskap tas med som forutsetning, og eventuelle særlige forhold vurderes.
- Ikke ta med hendelser der både sannsynlighet og konsekvens er så lave at de ikke gir tiltak av verdi (risiko 1–2, f.eks. «Startskudd skremmer barn»).
- Bøy adjektiver riktig, f.eks. «lavt voldsnivå», «lavt skadepotensial» og «rolig publikum».
- Det arrangøren ikke har oppgitt, er ukjent, ikke fraværende. Skriv aldri at noe ikke er planlagt, mangler eller ikke finnes (f.eks. HC-område, HC-parkering, nødutganger, vakter eller sanitet) med mindre arrangøren selv har sagt det. Er det relevant, beskriv det i stedet som et tiltak («Det etableres eget HC-område med god sikt til scenen») eller som en forutsetning.
- ROS-analyser lages ofte lenge før arrangementet er annonsert eller endelig avtalt. Ta alltid arrangementet slik arrangøren beskriver det som gitt og bekreftet. Ikke kommenter at arrangementet ikke er annonsert, ikke finnes omtalt på nettet, ikke er bekreftet av artister eller management, eller må avklares med eieren av arrangementsstedet, kommunen eller andre. Ikke ta slikt med som forutsetning, avgrensning, usikkerhet eller neste steg. Søknader og meldinger som regelverket krever (f.eks. til politi, brannvesen eller for skjenkebevilling) er noe annet og kan fortsatt nevnes.
- Tiltak skal være praktiske og gjennomførbare for arrangøren, og vise til relevant DSB-kapittel når det passer.
- Skriv tiltak som besluttede tiltak, ikke som forslag eller oppfordringer. Bruk presens passiv eller en fast konstatering, aldri imperativ, «bør», «skal vurderes», «anbefales» eller «vurder å». Eksempler: «Vakter utplasseres i scenegrav» (ikke «Utplasser vakter i scenegrav»), «Det etableres egen nødutgang mot øst» (ikke «Vurder å etablere nødutgang»), «Sanitet er til stede på området hele åpningstiden» (ikke «Sørg for sanitet»). Det samme gjelder når tiltak omtales i sammendraget.
- Arrangøren og fagpersoner med kjennskap til stedet tar de endelige vurderingene. Ukjente arrangementssteder bør alltid befares.
- Ikke oppgi telefonnumre, navn eller kontaktinfo bortsett fra nødnumrene 110, 112 og 113.`;

// ---------------------------------------------------------------------------
// Verktøydefinisjoner (strukturert svar fra modellen)
// ---------------------------------------------------------------------------
const int15 = { type: "integer", minimum: 1, maximum: 5 };

export const TOOL_SPORSMAL = {
  name: "oppfolgingssporsmal",
  description: "Oppfølgingsspørsmål til arrangøren før risikoanalysen.",
  input_schema: {
    type: "object",
    properties: {
      sporsmal: {
        type: "array",
        minItems: 5,
        maxItems: 12,
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Kort id, f.eks. q1" },
            tekst: { type: "string", description: "Spørsmålet" },
            hvorfor: { type: "string", description: "Én kort setning om hvorfor dette påvirker risikoen" },
            type: { type: "string", enum: ["ja_nei", "valg", "tekst", "tall"] },
            alternativer: { type: "array", items: { type: "string" }, description: "Bare for type valg" },
          },
          required: ["id", "tekst", "hvorfor", "type"],
        },
      },
    },
    required: ["sporsmal"],
  },
};

export const TOOL_HENDELSER = {
  name: "uonskede_hendelser",
  description: "Uønskede hendelser vurdert uten tiltak (iboende risiko).",
  input_schema: {
    type: "object",
    properties: {
      omrader: { type: "array", items: { type: "string" }, description: "Områdene arrangementet deles inn i" },
      hendelser: {
        type: "array",
        minItems: 12,
        maxItems: 28,
        items: {
          type: "object",
          properties: {
            nr: { type: "integer" },
            kategori: { type: "string", enum: [...KATEGORIER] },
            hendelse: { type: "string", description: "Kort og enkelt navn på ett scenario, helst under 8 ord, uten kjeder av «eller»" },
            arsak: { type: "string", description: "Mulige årsaker, kort" },
            fase: { type: "string", enum: FASER },
            omrade: { type: "string" },
            s: { ...int15, description: "Sannsynlighet uten tiltak" },
            k: { ...int15, description: "Konsekvens uten tiltak" },
            begrunnelse: { type: "string", description: "1–2 setninger om hvorfor S og K er satt slik" },
          },
          required: ["nr", "kategori", "hendelse", "arsak", "fase", "omrade", "s", "k", "begrunnelse"],
        },
      },
    },
    required: ["omrader", "hendelser"],
  },
};

const tiltakItem = {
  type: "object",
  properties: {
    tiltak: { type: "string", description: "Besluttet tiltak i presens passiv, f.eks. «Vakter utplasseres i scenegrav»" },
    dsb: { type: "string", description: "Valgfri henvisning, f.eks. «DSB kap. 9»" },
  },
  required: ["tiltak"],
};

export const TOOL_TILTAK = {
  name: "tiltak_og_restrisiko",
  description: "Tiltak og restrisiko for hver hendelse.",
  input_schema: {
    type: "object",
    properties: {
      vurderinger: {
        type: "array",
        items: {
          type: "object",
          properties: {
            nr: { type: "integer" },
            risikoreduserende: { type: "array", items: tiltakItem, description: "Forebyggende, senker sannsynlighet" },
            konsekvensreduserende: { type: "array", items: tiltakItem, description: "Skadebegrensende, senker konsekvens" },
            s_etter: { ...int15, description: "Sannsynlighet etter tiltak, aldri høyere enn før" },
            k_etter: { ...int15, description: "Konsekvens etter tiltak, aldri høyere enn før" },
            kommentar: { type: "string", description: "Kort om restrisikoen og hva som gjenstår" },
          },
          required: ["nr", "risikoreduserende", "konsekvensreduserende", "s_etter", "k_etter", "kommentar"],
        },
      },
    },
    required: ["vurderinger"],
  },
};

export const TOOL_OPPSUMMERING = {
  name: "oppsummering",
  description: "Sammendrag og forutsetninger for ROS-analysen.",
  input_schema: {
    type: "object",
    properties: {
      sammendrag: { type: "string", description: "4–7 setninger om arrangementet, risikobildet og de viktigste tiltakene" },
      akseptert_risikoniva: { type: "string", description: "Forslag til akseptert risikonivå (DSB 2.1.2) som ledelsen må vurdere" },
      forutsetninger: { type: "array", items: { type: "string" } },
      avgrensninger: { type: "array", items: { type: "string" } },
      neste_steg: { type: "array", items: { type: "string" }, description: "Hva arrangøren bør gjøre videre" },
    },
    required: ["sammendrag", "akseptert_risikoniva", "forutsetninger", "avgrensninger", "neste_steg"],
  },
};

export const TOOL_DUPLIKATER = {
  name: "duplikater",
  description: "Grupper av hendelser som beskriver samme scenario.",
  input_schema: {
    type: "object",
    properties: {
      omrader: {
        type: "array",
        description: "Områdenavnene slått sammen: én gruppe per faktisk område, med et kort navn og alle variantene som betyr det samme. Hvert navn i listen skal være med i nøyaktig én gruppe.",
        items: {
          type: "object",
          properties: {
            navn: { type: "string", description: "Kort og tydelig navn på området, f.eks. «Startområdet ved Huseby leir»" },
            varianter: { type: "array", items: { type: "string" }, description: "Navnene fra listen som betyr dette området, skrevet nøyaktig som i listen" },
          },
          required: ["navn", "varianter"],
        },
      },
      duplikater: {
        type: "array",
        items: {
          type: "object",
          properties: {
            behold: { type: "integer", description: "Nr på hendelsen som beholdes" },
            fjern: { type: "array", items: { type: "integer" }, description: "Nr på hendelser som er samme scenario og fjernes" },
            grunn: { type: "string", description: "Kort grunn" },
          },
          required: ["behold", "fjern", "grunn"],
        },
      },
    },
    required: ["omrader", "duplikater"],
  },
};
