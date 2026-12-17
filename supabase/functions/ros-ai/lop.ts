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
  { id: "malsted", navn: "Målområde" },
  { id: "trase", navn: "Hvor traseen går" },
  { id: "vei", navn: "Offentlig vei i traseen" },
  { id: "tidsgrense", navn: "Tidsgrense" },
  { id: "matestasjoner", navn: "Antall matestasjoner" },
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
      { id: "hoydemeter", navn: "Høydemeter og høyeste punkt" },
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
      { id: "scooter", navn: "Scooter eller løypemaskin i løypa" },
      { id: "temperatur", navn: "Forventet laveste temperatur" },
    ],
    research: "Søk etter tidligere utgaver av rennet: avlysning eller avkorting på grunn av vær, nedkjøling, frostskader, hjertestans og redningsaksjoner. " +
      "Søk også etter typisk vær og vind i løypeområdet på denne tiden.",
    scenarier: "nedkjøling og frostskader; værskifte og dårlig sikt på snaufjellet; fall i utforkjøringer; deltaker som blir borte i dårlig vær; " +
      "hjertestans langt fra vei; kollisjon med scooter eller løypemaskin; evakuering med scooter i dårlig vær; avlysning eller avkorting midt i rennet",
    faktorA: "Klassisk musikk (klassisk). Faktor B: Utendørs for øvrig (ute_ovrig)",
    regler: "Kulde og vind skal vurderes sammen (vindavkjøling).",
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
    regler: "Drukning eller nesten-drukning i svømmeetappen skal alltid være en egen hendelse.",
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
  linjer.push("", "Regler for denne typen arrangement:");
  linjer.push("- Hjertestans hos deltaker skal alltid være en egen uønsket hendelse.");
  if (u.scenarier) linjer.push(`- Disse scenariene skal alltid vurderes som egne hendelser når de kan forekomme her: ${u.scenarier}.`);
  if (u.regler) linjer.push(`- ${u.regler}`);
  linjer.push(
    `- Fasene for denne typen arrangement er: ${FASER_LOP.join(", ")}. «Start» er oppstilling og start, «Målgang og tømming» er målgang og når deltakere og publikum forlater området.`,
    "- Tilleggsløp (f.eks. barneløp eller kortere distanser) skal vurderes med egne hendelser der de har egen trasé, eget start- eller målområde eller andre deltakere, og de skal dekkes av deltakersaniteten.",
    "- Arrangementet foregår langs en trasé. Vurder hendelser både i startområdet, langs løypa, ved matestasjonene og i målområdet, og bruk dem som områder.",
    "- Bruk kategorien «Deltakere og løype» for skade, kollaps og sykdom hos deltakere (også varme, kulde og drukning), deltakere som blir borte eller går feil, " +
      "kollisjoner mellom deltakere, feil i løypemerkingen og deltakere som må tas ut av løypa.",
    "- Bruk kategorien «Trafikk, adkomst og transport» for veistenging, kryssinger, kjøretøy inn i løypa, publikum som krysser løypa, " +
      "nødetatenes framkommelighet når veier er stengt, og transport av deltakere til og fra start.",
    "- Kategoriene «Utøvere og konkurranse» og «Supportere og rivalisering» brukes ikke.",
    "- Kategorien «Scene og artister» brukes bare når det er scene, konsert eller underholdning med artister.",
    "- Bruk fagord som løype eller trasé, startområde, målområde, matestasjon, løypevakter, funksjonærer, tidtaking, tidsgrense, brutt løp og " +
      "følgekjøretøy bak siste deltaker. Scene-ord som scenegrav og scenebarrikader brukes bare der det faktisk er en scene.",
    "- Særforbundets regler (f.eks. Friidrettsforbundet, Sykkelforbundet, Skiforbundet eller Triatlonforbundet) og tillatelse fra politi og vegeier " +
      "for bruk av offentlig vei er forutsetninger; nevn dem uten å gjengi detaljene.",
    "- Tiltak viser til løypevakter og funksjonærer, samband langs løypa, oversikt over hvem som er ute i løypa (tidtaking og startnummer), " +
      "og samarbeid med politi, vegeier, AMK og andre nødetater der det passer.",
    "- Sanitet for deltakerne vurderes for seg (deltakersanitet). DSB-sanitetsberegningen gjelder bare publikum, og deltakerne telles ikke med i publikumstallet.",
    `- Sanitetsberegningen for publikum, faktor A og B (DSB-tabellen har ingen løpsvalg): ${u.faktorA}.`,
  );
  return linjer;
}
