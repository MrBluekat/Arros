// ============================================================================
// LØP, RITT OG RENN – undertyper med egne felter, research, profil og scenarier.
// Ny arrangementstype? Se sjekklisten i MALER.md.
// Feltene må stemme med js/lop.js (skjemaet i steg 1).
// Data lagres i event.lop med samme form som event.idrett (undertype, gren, utovere = deltakere, niva, program, ekstra).
// Sanitet: DSB-beregningen gjelder publikum. Deltakerne får en egen vurdering (deltakersanitet i profilsteget).
// ============================================================================

import { FASER_LOP } from "./mal.ts";

export const LOP_TYPE = "Løp, ritt og renn";

export type LopFelt = { id: string; navn: string };
export type LopUndertype = {
  id: string; navn: string; felter: LopFelt[];
  research: string; scenarier: string; faktorA: string; regler?: string;
};

export const NIVAER = ["Mosjon", "Mosjon og konkurranse", "Konkurranse", "Elite eller internasjonalt"];

// Felles felter for alle undertypene (vises først i steg 1).
export const FELLES: LopFelt[] = [
  { id: "distanser", navn: "Distanser" },
  { id: "lengste", navn: "Lengste distanse (km)" },
  { id: "start", navn: "Start" },
  { id: "startsted", navn: "Startområde" },
  { id: "flere_start", navn: "Andre startsteder" },
  { id: "malsted", navn: "Målområde" },
  { id: "trase", navn: "Hvor traseen går" },
  { id: "vei", navn: "Offentlig vei i traseen" },
  { id: "tidsgrense", navn: "Tidsgrense" },
  { id: "matestasjoner", navn: "Antall matstasjoner" },
  { id: "tillegg", navn: "Tilleggsløp (barneløp, kortere distanser)" },
];

export const UNDERTYPER: LopUndertype[] = [
  {
    id: "gatelop", navn: "Gateløp og maraton",
    felter: [
      { id: "kjente", navn: "Kjente løpere som trekker publikum" },
    ],
    research: "Søk etter tidligere utgaver av løpet eller lignende løp i byen: kollaps, hjertestans, heteslag, avbrudd og avlysninger, " +
      "antall deltakere som fikk behandling, og hvordan traseen og veistengingen har vært løst før.",
    scenarier: "hjertestans hos løper; heteslag og overoppheting; væskeforgiftning (for lavt natrium) ved mye drikke; kollaps nær mål; " +
      "kjøretøy inn i løypa der veien ikke er helt stengt; publikum som krysser løypa; trengsel i startområdet og ved målgang; " +
      "nødetatene kommer ikke fram på grunn av stengte veier; kjøretøy brukt som våpen mot løpere eller publikum langs løypa",
    faktorA: "Klassisk musikk (klassisk) når publikum er spredt langs løypa; Musikkfestival (festival) når det er folkefest med mye publikum ved start og mål. Faktor B: Gatearrangement (gate)",
  },
  {
    id: "terreng", navn: "Terreng-, ultra- og fjelløp",
    felter: [
      { id: "hoydemeter", navn: "Høydemeter" },
      { id: "hoyeste", navn: "Høyeste punkt" },
      { id: "bilvei", navn: "Lengste avstand fra bilvei" },
      { id: "utstyr", navn: "Obligatorisk utstyr" },
      { id: "morke", navn: "Løp i mørket" },
    ],
    research: "Søk etter tidligere utgaver av løpet: skader, deltakere som ble borte, redningsaksjoner, avbrudd og endret løype på grunn av vær. " +
      "Søk også etter terrenget og typisk vær i området på denne tiden (fjellvær, temperatur, tåke).",
    scenarier: "løper som blir borte eller går seg vill; fall og skader langt fra vei, med lang tid før hjelp når fram; nedkjøling og værskifte i fjellet; " +
      "heteslag; lyn og torden i åpent terreng; hjertestans langt fra hjertestarter; utmattelse og lavt blodsukker; kryssing av elv eller bratte partier; " +
      "evakuering med helikopter",
    faktorA: "Klassisk musikk (klassisk). Faktor B: Utendørs for øvrig (ute_ovrig)",
    regler: "Tiden det tar før hjelp når fram til skadde langt fra vei, skal veie tungt i K. Tiltak skal beskrive hvordan skadde hentes ut av løypa " +
      "(helikopter, ATV, båt eller til fots) og hvordan man vet hvem som er ute i løypa.",
  },
  {
    id: "sykkel", navn: "Sykkelritt",
    felter: [
      { id: "underlag", navn: "Underlag" },
      { id: "folgekjoretoy", navn: "Følgekjøretøy (biler, motorsykler)" },
      { id: "utfor", navn: "Bratte utforkjøringer eller tekniske partier" },
    ],
    research: "Søk etter tidligere utgaver av rittet: velt, massevelt, kollisjoner med kjøretøy eller publikum, og hvordan veien har vært stengt eller sikret.",
    scenarier: "velt i høy fart og massevelt i feltet; kollisjon med kjøretøy eller følgekjøretøy; kollisjon med publikum langs veien; hodeskade; " +
      "fall i tekniske partier i terrenget; deltaker som blir borte i terrenget; regn og glatt vei",
    faktorA: "Klassisk musikk (klassisk). Faktor B: Gatearrangement (gate) på vei, Utendørs for øvrig (ute_ovrig) i terrenget",
  },
  {
    id: "ski", navn: "Skirenn og turrenn",
    felter: [
      { id: "fjell", navn: "Løypa går over snaufjell" },
      { id: "hoyeste", navn: "Høyeste punkt" },
      { id: "scooter", navn: "Scooter eller løypemaskin i løypa" },
      { id: "temperatur", navn: "Forventet laveste temperatur" },
    ],
    research: "Søk etter tidligere utgaver av rennet: avlysning eller avkorting på grunn av vær, nedkjøling, frostskader, hjertestans og redningsaksjoner. " +
      "Søk også etter typisk vær og vind i løypeområdet på denne tiden.",
    scenarier: "nedkjøling og frostskader; værskifte og dårlig sikt på snaufjellet; fall i utforkjøringer; deltaker som blir borte i dårlig vær; " +
      "hjertestans langt fra vei; kollisjon med scooter eller løypemaskin; evakuering med scooter i dårlig vær; avlysning eller avkorting midt i rennet",
    faktorA: "Klassisk musikk (klassisk). Faktor B: Utendørs for øvrig (ute_ovrig)",
    regler: "Kulde og vind skal vurderes sammen (vindavkjøling, effektiv temperatur). Terskler for kulde skal følge Skiforbundets regler for " +
      "konkurranser i kulde, og det skal fastsettes på forhånd ved hvilken temperatur og vind rennet utsettes, forkortes eller avlyses, og hvem som beslutter.",
  },
  {
    id: "triatlon", navn: "Triatlon og multisport",
    felter: [
      { id: "svom", navn: "Svømmeetappe (lengde og hvor)" },
      { id: "vanntemp", navn: "Forventet vanntemperatur" },
      { id: "redning", navn: "Redningsressurser på vannet" },
      { id: "skifte", navn: "Skifteområde" },
    ],
    research: "Søk etter tidligere utgaver av løpet og lignende triatlon: drukning og nesten-drukning, kaldt vann, avlyst svømmeetappe, " +
      "og ulykker på sykkeletappen. Søk også etter vannet (strøm, temperatur, vannkvalitet) og typisk vær.",
    scenarier: "drukning eller nesten-drukning i svømmeetappen; panikk og trengsel i vannet ved start; kaldt vann og nedkjøling; " +
      "hjertestans under svømmingen; velt og kollisjon på sykkeletappen; trafikk i sykkeltraseen; heteslag på løpeetappen; trengsel i skifteområdet",
    faktorA: "Klassisk musikk (klassisk). Faktor B: Utendørs for øvrig (ute_ovrig)",
    regler: "Drukning eller nesten-drukning i svømmeetappen skal alltid være en egen hendelse. Vanntemperaturen styrer bruk av våtdrakt og " +
      "om svømmingen forkortes eller avlyses, etter World Triathlon- og Triatlonforbundets regler; lufttemperaturen teller også. Som veiledning er laveste " +
      "anbefalte vanntemperatur for konkurranse om lag 12 °C med våtdrakt og 16 °C uten. Vanntemperaturen måles før start på flere steder i svømmeløypa.",
  },
  {
    id: "annen", navn: "Annet løp, ritt eller renn",
    felter: [],
    research: "Søk etter kjente risikoer og typiske hendelser ved denne typen løp, ritt eller renn.",
    scenarier: "",
    faktorA: "det valget som ligner mest i publikumsatferd, med begrunnelse",
  },
];

export const undertype = (id: string) => UNDERTYPER.find((u) => u.id === id);

const verdi = (l: any, id: string) => (l?.ekstra ?? []).find((f: any) => f.id === id)?.verdi ?? "";
const punkt = (l: any, id: string) => (l?.punkter ?? []).find((p: any) => p.id === id);

// Søk om stedet for løp: traseen, ikke konserter og festivaler på adressen.
export function lokasjonPrompt(e: any, felles: string): string {
  const l = e.lop;
  const start = punkt(l, "startsted")?.tekst || verdi(l, "startsted") || e.adresse.tekst;
  const mal = punkt(l, "malsted")?.tekst || verdi(l, "malsted");
  const hoy = punkt(l, "hoyeste")?.tekst || verdi(l, "hoyeste");
  const trase = verdi(l, "trase"), km = verdi(l, "lengste"), flere = verdi(l, "flere_start");
  return `Undersøk traseen for ${l.undertype_navn.toLowerCase()} (${l.gren}): start ${start}${flere ? ` (andre startsteder: ${flere})` : ""}${mal ? `, mål ${mal}` : ""}` +
    `${hoy ? `, høyeste punkt ${hoy}` : ""}${trase ? `, traseen går ${trase}` : ""}${km ? `, lengste distanse ${km} km` : ""}. ` +
    `Kommune: ${e.adresse.kommune || "ukjent"}. Søk etter: ` +
    `1) tidligere løp, ritt og renn i samme område eller på samme trasé, og hendelser der (hjertestans, kollaps, heteslag, ulykker, deltakere som ble borte, ` +
    `redningsaksjoner, avbrudd eller avlysning på grunn av vær). Søk på navnet på slike løp sammen med ord som «hjertestans», «kollaps», «avbrutt», «avlyst» og «savnet». ` +
    `2) Farer langs traseen: skred- og flomsoner (NVE), bratte partier, kryssing av elver og bekker, vann og sjø, kryssing av jernbane og sterkt trafikkerte veier, ` +
    `tunneler og bruer, og strekninger der traseen går langt fra bilvei. ` +
    `3) Mobildekning der traseen går i terreng eller fjell, hvis det er relevant. ` +
    `4) Nærmeste sykehus med akuttmottak, legevakt og ambulansestasjon fra start, mål og andre deler av traseen, med omtrentlig kjøretid. Legevakt er ikke akuttmottak. ` +
    `5) Adkomst for nødetater til traseen og til start- og målområdet. ` +
    `Ligger start, mål eller deler av traseen på et område med egne regler for adgang (f.eks. militært område, privat grunn eller naturvernområde), ta det med. ${felles}`;
}

// Tillegg til datosøket for løp: været kan være ulikt langs traseen.
export function datoTillegg(e: any): string {
  const l = e.lop;
  const hoy = punkt(l, "hoyeste")?.tekst || verdi(l, "hoyeste");
  const mal = punkt(l, "malsted")?.tekst || verdi(l, "malsted");
  const varme = l.undertype === "ski"
    ? "Beskriv også typisk vind, sikt, snøfokk og laveste temperatur, siden kulde og vind sammen avgjør faren for nedkjøling og frostskader, "
    : "Beskriv også typisk luftfuktighet, sol og vind, siden de avgjør varmebelastningen (WBGT), ";
  return ` Arrangementet er ${l.undertype_navn.toLowerCase()}, og deltakerne er ute i flere timer. ${varme}` +
    `og hvordan været kan være ulikt langs traseen${hoy ? `, særlig på høyeste punkt (${hoy})` : ""}` +
    `${mal ? ` og ved målet (${mal})` : ""}. Ta med typisk vanntemperatur hvis det er svømming, og typisk kulde og vind hvis det er vinter.`;
}
// Terskler for vær (veiledende). Kilde: flaggsystemet til American College of Sports Medicine (ACSM) for løp i varme og kulde,
// målt i WBGT (våttemperatur som tar med luftfuktighet, sol og vind). Nyere forskning tilsier at grensen for maraton kan ligge lavere enn 28 °C.
export const TERSKLER = "Fastsatte terskler for vær skal alltid være med, enten som egen hendelse eller som tiltak: målbare grenser og " +
  "beslutningspunkter for når løpet endres, forkortes, utsettes eller avlyses, når beslutningen tas, og hvem som tar den (f.eks. løpsleder sammen med " +
  "medisinsk ansvarlig, og politiet der veier er stengt). For varme brukes WBGT (våttemperatur som tar med luftfuktighet, sol og vind), ikke bare " +
  "lufttemperatur. Som veiledning brukes flaggsystemet fra American College of Sports Medicine (ACSM): grønt under 18 °C WBGT (lav risiko), " +
  "gult 18–23 °C (økt risiko, deltakerne varsles), rødt 23–28 °C (utsatte deltakere bør bryte, alle senker tempoet), svart over 28 °C (løpet avlyses " +
  "eller gjøres frivillig), og hvitt under 10 °C (økt fare for nedkjøling). Nyere forskning tilsier at grensen for maraton kan ligge lavere enn 28 °C. " +
  "Skriv at verdiene er veiledende og fastsettes av arrangøren og medisinsk ansvarlig.";

// Skirenn: kulde, vind og sikt i stedet for varme. FIS og Skiforbundet gjennomfører normalt ikke konkurranser når temperaturen
// på det kaldeste stedet i løypa er under −20 °C, og vind gjør den effektive temperaturen lavere.
export const TERSKLER_KULDE = "Fastsatte terskler for vær skal alltid være med, enten som egen hendelse eller som tiltak: målbare grenser og " +
  "beslutningspunkter for når rennet endres, forkortes, utsettes eller avlyses, når beslutningen tas, og hvem som tar den (f.eks. rennleder sammen med " +
  "medisinsk ansvarlig). Tersklene gjelder kulde, vind og sikt: temperatur målt på det kaldeste stedet i løypa, vindavkjøling (effektiv temperatur), " +
  "vindstyrke på snaufjellet og sikt mellom merkene. Som veiledning gjennomføres konkurranser normalt ikke når temperaturen på det kaldeste stedet " +
  "er under −20 °C (FIS og Skiforbundet), og grensen settes høyere ved sterk vind og for barn. Skriv at verdiene er veiledende og fastsettes av arrangøren " +
  "og medisinsk ansvarlig. Varmeterskler og WBGT brukes ikke for skirenn.";
export const tersklerFor = (undertypeId: string) => (undertypeId === "ski" ? TERSKLER_KULDE : TERSKLER);

// Alle felter for en undertype: felles først, så de som hører til undertypen.
export const alleFelter = (u: LopUndertype) => [...FELLES, ...u.felter];

// Tekst om løpet til konteksten (vises i alle steg).
export function lopKontekst(l: any): string[] {
  const u = undertype(l?.undertype);
  if (!u) return [];
  const linjer = [
    "", `## Mal for løp, ritt og renn: ${u.navn}`,
    `Spesifisert: ${l.gren}`,
    `Antall deltakere: ${l.utovere} (kommer i tillegg til publikum)`,
    `Nivå: ${l.niva}`,
  ];
  if (l.program) linjer.push(`Program: ${l.program}`);
  for (const f of l.ekstra ?? []) if (f.verdi) linjer.push(`${f.navn}: ${f.verdi}`);
  if (l.punkter?.length) linjer.push(`Punkter langs traseen: ${l.punkter.map((p: any) => `${p.navn}: ${p.tekst} (lat ${p.lat.toFixed(4)}, lon ${p.lon.toFixed(4)})`).join("; ")}`);
  linjer.push("", "Regler for denne typen arrangement:");
  linjer.push("- Hjertestans hos deltaker skal alltid være en egen uønsket hendelse.");
  linjer.push(`- ${tersklerFor(u.id)}`);
  if (u.scenarier) linjer.push(`- Disse scenariene skal alltid vurderes som egne hendelser når de kan forekomme her: ${u.scenarier}.`);
  if (u.regler) linjer.push(`- ${u.regler}`);
  linjer.push(
    `- Fasene for denne typen arrangement er: ${FASER_LOP.join(", ")}. «Start» er oppstilling og start, «Målgang og tømming» er målgang og når deltakere og publikum forlater området.`,
    "- Tilleggsløp (f.eks. barneløp eller kortere distanser) skal vurderes med egne hendelser der de har egen trasé, eget start- eller målområde eller andre deltakere, og de skal dekkes av deltakersaniteten.",
    "- Arrangementet foregår langs en trasé. Vurder hendelser både i startområdet, langs løypa, ved matstasjonene og i målområdet, og bruk dem som områder.",
    "- Bruk kategorien «Deltakere og løype» for skade, kollaps og sykdom hos deltakere (også varme, kulde og drukning), deltakere som blir borte eller går feil, " +
      "kollisjoner mellom deltakere, feil i løypemerkingen og deltakere som må tas ut av løypa.",
    "- Barn som DELTAR i et løp (f.eks. barneløp): alle hendelser for dem, også barn som blir borte i løypa eller ved målgang, hører under «Deltakere og løype». " +
      "Kategorien «Barn og sårbare grupper» brukes bare for barn og sårbare i PUBLIKUM, f.eks. barn som kommer bort fra foreldrene langs løypa eller i trengselen ved start og mål. " +
      "Samme scenario skal ikke stå i begge kategoriene.",
    "- Hver risiko skal stå i én kategori. Alt som rammer DELTAKERNE i løypa, hører under «Deltakere og løype»: også nedkjøling og frostskader, " +
      "hjertestans, utmattelse, skader på grunn av føre eller snødekke, og kollisjon med scooter, løypemaskin eller følgekjøretøy. " +
      "«Helse, rus og sanitet» brukes bare for publikum og mannskap, og for sanitetens egen kapasitet når den ikke gjelder en bestemt skade hos deltakere. " +
      "«Personell og frivillige» brukes bare for skader og belastning hos mannskap og frivillige selv. «Vær og klima» brukes for selve været og naturfarene " +
      "(uvær, snømangel, skred, flom), ikke for skadene de gir deltakerne. «Innganger, utganger og kø» og «Infrastruktur, strøm og samband» tar ikke med " +
      "skader hos deltakere. Samme scenario skal aldri stå i to kategorier.",
    "- Bruk kategorien «Trafikk, adkomst og transport» for veistenging, kryssinger, kjøretøy inn i løypa, publikum som krysser løypa, " +
      "nødetatenes framkommelighet når veier er stengt, og transport av deltakere til og fra start.",
    "- Kategoriene «Utøvere og konkurranse» og «Supportere og rivalisering» brukes ikke.",
    "- Kategorien «Scene og artister» brukes bare når det er scene, konsert eller underholdning med artister.",
    "- Bruk fagord som løype eller trasé, startområde, målområde, matstasjon, løypevakter, funksjonærer, tidtaking, tidsgrense, brutt løp og " +
      "følgekjøretøy bak siste deltaker. Scene-ord som scenegrav og scenebarrikader brukes bare der det faktisk er en scene. " +
      "Skriv alltid «matstasjon», også i områdenavn, aldri «matestasjon».",
    "- Særforbundets regler (f.eks. Friidrettsforbundet, Sykkelforbundet, Skiforbundet eller Triatlonforbundet) og tillatelse fra politi og vegeier " +
      "for bruk av offentlig vei er forutsetninger; nevn dem uten å gjengi detaljene.",
    "- Tiltak viser til løypevakter og funksjonærer, samband langs løypa, oversikt over hvem som er ute i løypa (tidtaking og startnummer), " +
      "og samarbeid med politi, vegeier, AMK og andre nødetater der det passer.",
    "- Sanitet for deltakerne vurderes for seg (deltakersanitet). DSB-sanitetsberegningen gjelder bare publikum, og deltakerne telles ikke med i publikumstallet.",
    `- Sanitetsberegningen for publikum, faktor A og B (DSB-tabellen har ingen løpsvalg): ${u.faktorA}.`,
  );
  return linjer;
}
