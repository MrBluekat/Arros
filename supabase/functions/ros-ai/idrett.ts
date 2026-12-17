// ============================================================================
// IDRETTSARRANGEMENT – undertyper med egne felter, research, profil og scenarier.
// Ny arrangementstype? Se sjekklisten i MALER.md.
// Feltene må stemme med js/idrett.js (skjemaet i steg 1).
// Faktor A: DSB-tabellen har ingen idrettsvalg, så hver undertype har et fast nærmeste valg.
// ============================================================================

export type IdrettFelt = { id: string; navn: string };
export type Undertype = {
  id: string; navn: string; felter: IdrettFelt[];
  research: string; profil: ("lag" | "deltaker")[]; supportere: boolean;
  scenarier: string; faktorA: string; regler?: string;
};

export const NIVAER = ["Bredde / mosjon", "Regionalt", "Nasjonalt", "Internasjonalt"];

const kjente: IdrettFelt = { id: "kjente", navn: "Kjente utøvere eller navn som trekker publikum" };

export const UNDERTYPER: Undertype[] = [
  {
    id: "kamp", navn: "Kamp i serie eller cup",
    felter: [
      { id: "lag", navn: "Lagene som møtes" },
      { id: "kamptype", navn: "Hva står på spill" },
      { id: "bortesupportere", navn: "Forventet antall bortesupportere" },
      { id: "bortefelt", navn: "Eget bortefelt" },
      { id: "bluss", navn: "Bluss tillatt etter avtale (Trygge rammer)" },
    ],
    research: "Søk etter historikk og rivalisering mellom lagene, tidligere bråk, slåsskamper og avbrutte kamper mellom dem, " +
      "supportermiljøene til begge lag (størrelse, kjente grupperinger, bruk av bluss og pyro), tidligere hendelser på arenaen, " +
      "og om kampen omtales som en høyrisikokamp.",
    profil: ["lag"], supportere: true,
    scenarier: "sammenstøt mellom supportergrupper før, under og etter kamp; bluss eller pyro utenfor godkjent område; gjenstander kastet " +
      "på banen; banestorming; trengsel ved inngangene og ved samtidig tømming; supportermarsj til og fra arenaen; hjertestans hos utøver; " +
      "angrep på dommer eller spiller",
    faktorA: "Pop-/rockekonsert (pop_rock) ved stående og engasjert publikum; Klassisk musikk (klassisk) ved rolig kamp med sittende publikum",
  },
  {
    id: "barn", navn: "Turnering eller cup for barn og unge",
    felter: [
      { id: "aldersgrupper", navn: "Aldersgrupper" },
      { id: "antall_lag", navn: "Antall lag" },
      { id: "overnatting", navn: "Overnatting" },
      { id: "ledere", navn: "Lagene har med egne voksne ledere" },
    ],
    research: "Søk etter tidligere hendelser på denne turneringen (skader, sykdomsutbrudd, brann, barn som ble borte, overgrep), " +
      "forholdene ved overnattingsstedene, og typisk vær på tiden.",
    profil: ["deltaker"], supportere: false,
    scenarier: "barn som blir borte (skal alltid være en egen hendelse); overgrep og upassende kontakt; brann og rømning på overnattingsskoler; " +
      "matforgiftning og smitte (f.eks. omgangssyke); mange skader på mange baner samtidig; trafikk med foreldre som henter og bringer; " +
      "hetebølge eller regn uten ly",
    faktorA: "Musikkfestival (festival) når turneringen går over flere dager på mange baner, ellers Pop-/rockekonsert (pop_rock). Faktor D: Overveiende barn / tenåringer (barn_tenaringer)",
    regler: "Barn som blir borte skal alltid være en egen uønsket hendelse. Som tiltak oppfordres voksne som har ansvar for barn til å ha " +
      "politiattest, men det skal ikke skrives som et krav.",
  },
  {
    id: "innendors", navn: "Stevne eller mesterskap innendørs",
    felter: [{ id: "ovelser", navn: "Øvelser" }, kjente],
    research: "Søk etter hallen eller anlegget (kapasitet, rømning, tidligere hendelser) og kjente utøvere som deltar.",
    profil: ["deltaker"], supportere: false,
    scenarier: "rømning fra full hall; drukning eller nesten-drukning (svømming); klor- eller gasslekkasje i svømmehall; fall fra apparater; " +
      "glatte gulv; varmeslag og dårlig luft",
    faktorA: "Klassisk musikk (klassisk) ved sittende, rolig publikum",
  },
  {
    id: "stadion", navn: "Stevne eller mesterskap på stadion utendørs",
    felter: [{ id: "ovelser", navn: "Øvelser (særlig kast)" }, kjente],
    research: "Søk etter stadion (kapasitet, tidligere hendelser), kjente utøvere som deltar, og typisk vær på tiden.",
    profil: ["deltaker"], supportere: false,
    scenarier: "kastredskap (spyd, slegge, diskos, kule) som treffer funksjonær, utøver eller publikum; kollaps hos utøver i varme; " +
      "lyn og torden; publikum inn på banen",
    faktorA: "Klassisk musikk (klassisk); Pop-/rockekonsert (pop_rock) ved fullsatt stadion med stående publikum",
  },
  {
    id: "kampsport", navn: "Kampsport- og boksegalla",
    felter: [
      { id: "kampkort", navn: "Kampkort (hovedkampene)" },
      { id: "ringside", navn: "Skjenking ved ringside" },
      { id: "kjente", navn: "Kjente navn eller influensere som deltar" },
    ],
    research: "Søk etter kjente konflikter mellom utøvere, leirer eller fanmiljøer, tidligere bråk på galla med disse navnene, " +
      "og om arrangøren har hatt hendelser før.",
    profil: ["lag"], supportere: true,
    scenarier: "slåsskamp mellom leirer eller fanmiljøer i salen; kollaps eller hodeskade hos utøver (akuttberedskap ved ringen); " +
      "gjenstander kastet mot ringen; publikum inn i ringen; trusler mot utøvere; rus kombinert med sent tidspunkt",
    faktorA: "Pop-/rockekonsert (pop_rock). Faktor D: Blandet, med rivaliserende grupper (rivaliserende) når det er kjente konflikter",
  },
  {
    id: "hopp_alpint", navn: "Hopp og alpint",
    felter: [
      { id: "anlegg", navn: "Anlegg" },
      { id: "publikumsplass", navn: "Hvor publikum står" },
      { id: "transport", navn: "Transport opp og ned (heis, gondol, buss)" },
    ],
    research: "Søk etter anlegget, tidligere hendelser der, og typisk vær og vind på tiden.",
    profil: ["deltaker"], supportere: false,
    scenarier: "utøver faller i høy fart; publikum sklir eller faller i bratt terreng; kulde og nedkjøling; avlysning på grunn av vind " +
      "med mange folk på plass; stans i heis eller gondol; trengsel i bakken ved tømming",
    faktorA: "Musikkfestival (festival) ved flere dager, ellers Pop-/rockekonsert (pop_rock)",
  },
  {
    id: "hest", navn: "Travløp, galopp og ridestevne",
    felter: [
      { id: "hester", navn: "Antall hester" },
      { id: "spill", navn: "Spill og totalisator" },
      { id: "avstand", navn: "Hvor nær publikum står hestene" },
    ],
    research: "Søk etter banen eller anlegget og tidligere hendelser med løse hester, publikum eller ryttere.",
    profil: ["deltaker"], supportere: false,
    scenarier: "løs hest i publikum eller på parkeringen; kollisjon eller velt i løp; rytter eller kusk faller; hestetransport på området; " +
      "smitte mellom dyr; rus i kombinasjon med spill",
    faktorA: "Klassisk musikk (klassisk) ved sittende publikum, ellers Pop-/rockekonsert (pop_rock)",
  },
  {
    id: "vann", navn: "Regatta, seiling, roing og padling",
    felter: [
      { id: "publikumsplass", navn: "Hvor publikum står (kai, brygge, båter)" },
      { id: "publikumsbater", navn: "Publikumsbåter tillatt" },
      { id: "redning", navn: "Redningsressurser på vannet" },
    ],
    research: "Søk etter farvannet (strøm, vind, typiske forhold på tiden) og tidligere ulykker ved slike arrangementer på stedet.",
    profil: ["deltaker"], supportere: false,
    scenarier: "utøver i vannet eller kantring; publikum faller i vannet fra kai eller brygge; kollisjon mellom deltaker og publikumsbåt; " +
      "plutselig vær- eller vindskifte; kaldt vann og nedkjøling",
    faktorA: "Musikkfestival (festival) når publikum er spredt langs kai, ellers Klassisk musikk (klassisk)",
  },
  {
    id: "ekstrem", navn: "Ekstremsport og action",
    felter: [
      { id: "konstruksjoner", navn: "Konstruksjoner (ramper, hopp, stillas) og hvem som bygger dem" },
      { id: "musikk", navn: "Musikk eller konsert i tillegg" },
    ],
    research: "Søk etter tidligere arrangementer av samme type, kjente utøvere og publikumsgruppen, og eventuelle artister som opptrer.",
    profil: ["deltaker"], supportere: false,
    scenarier: "kollaps i konstruksjon, rampe eller hopp; utøver lander i eller skader publikum; trengsel ved sperringene; " +
      "ungt publikum med rus; vind eller is på konstruksjonen",
    faktorA: "Pop-/rockekonsert (pop_rock), eller Musikkfestival (festival) ved flere dager",
  },
  {
    id: "esport", navn: "E-sport og gaming",
    felter: [
      { id: "lan", navn: "Publikum tar med egne maskiner (LAN)" },
      { id: "overnatting", navn: "Overnatting i lokalet" },
      { id: "spillere", navn: "Antall spillere" },
    ],
    research: "Søk etter lokalet, tidligere arrangementer, og kjente lag eller strømmere som trekker publikum.",
    profil: ["lag", "deltaker"], supportere: true,
    scenarier: "brann i el-anlegg og overbelastede kurser; overnatting i lokale som ikke er godkjent for det; utmattelse, lite søvn og " +
      "energidrikk; barn som overnatter uten foresatte; tyveri av utstyr; trengsel ved kjente navn",
    faktorA: "Pop-/rockekonsert (pop_rock) ved scene og publikum, ellers Klassisk musikk (klassisk). Faktor D: Overveiende barn / tenåringer (barn_tenaringer) når det passer",
  },
  {
    id: "annen", navn: "Annen idrett",
    felter: [],
    research: "Søk etter kjente risikoer og typiske hendelser ved denne idretten og denne typen arrangement.",
    profil: ["deltaker"], supportere: false,
    scenarier: "",
    faktorA: "det valget som ligner mest i publikumsatferd, med begrunnelse",
  },
];

export const undertype = (id: string) => UNDERTYPER.find((u) => u.id === id);

// Tekst om idretten til konteksten (vises i alle steg).
export function idrettKontekst(i: any): string[] {
  const u = undertype(i?.undertype);
  if (!u) return [];
  const linjer = [
    "", `## Mal for idrettsarrangement: ${u.navn}`,
    `Idrett eller gren: ${i.gren}`,
    `Antall utøvere eller deltakere: ${i.utovere} (kommer i tillegg til publikum)`,
    `Nivå: ${i.niva}`,
  ];
  if (i.program) linjer.push(`Program: ${i.program}`);
  for (const f of i.ekstra ?? []) if (f.verdi) linjer.push(`${f.navn}: ${f.verdi}`);
  linjer.push("", "Regler for denne typen arrangement:");
  if (u.scenarier) linjer.push(`- Disse scenariene skal alltid vurderes som egne hendelser når de kan forekomme her: ${u.scenarier}.`);
  if (u.regler) linjer.push(`- ${u.regler}`);
  linjer.push(
    "- Bruk kategorien «Utøvere og konkurranse» for skade eller kollaps hos utøver, dommer eller funksjonær, publikum inn på konkurranseområdet, " +
      "angrep på utøvere eller dommere, og konkurranseutstyr som treffer publikum.",
    u.supportere ? "- Bruk kategorien «Supportere og rivalisering» for konflikter mellom supportere, leirer eller fanmiljøer."
      : "- Kategorien «Supportere og rivalisering» brukes ikke.",
    "- Særforbundets regler for arrangement og sikkerhet gjelder i tillegg; nevn dem som forutsetning, uten å gjengi detaljene.",
    "- Tiltak viser til samarbeid med særforbund, politi og eventuelle supporterkontakter der det passer, og til kampverter og verter.",
    "- Sanitet for utøverne vurderes for seg. Lege eller fysioterapeut for utøverne (f.eks. ringside-lege) regnes ikke som sanitet for publikum, verken i sanitetsberegningen eller i tiltak for publikum, og utøverne telles ikke med i publikumstallet.",
    "- Kategorien «Scene og artister» brukes bare når det er scene, konsert eller underholdning med artister. Angrep på utøvere og uvedkommende ved utøvernes garderober hører under «Utøvere og konkurranse».",
    `- Sanitetsberegningen, faktor A (DSB-tabellen har ingen idrettsvalg): ${u.faktorA}.`,
  );
  return linjer;
}
