// ============================================================================
// BYFEST, MESSE OG MARKED – undertyper med egne felter, research, scenarier og regler.
// Ny arrangementstype? Se sjekklisten i MALER.md.
// Feltene må stemme med js/bmm.js (skjemaet i steg 1).
// Data lagres i event.bmm med samme form som event.idrett (undertype, gren, utovere = boder/stands/utstillere,
// niva = inngang, program, ekstra). Profilen er bare publikumsprofil (ingen artist-, lag- eller deltakerprofil).
// ============================================================================

export const BMM_TYPE = "Byfest, messe og marked";

export type BmmFelt = { id: string; navn: string };
export type BmmUndertype = {
  id: string; navn: string; felter: BmmFelt[];
  research: string; scenarier: string; faktorA: string; regler?: string;
};

// Brukes som «nivå» i skjemaet: om arrangementet er åpent eller har billett.
export const INNGANG = ["Åpent og gratis", "Billett eller inngangspenger", "Blandet"];

export const UNDERTYPER: BmmUndertype[] = [
  {
    id: "byfest", navn: "Byfest og gatefest",
    felter: [
      { id: "scener", navn: "Scener og underholdning" },
      { id: "gater", navn: "Stengte gater" },
      { id: "kjoretoysperrer", navn: "Sperrer mot kjøretøy" },
      { id: "tog", navn: "Tog eller opptog" },
    ],
    research: "Søk etter tidligere utgaver av festen og lignende byfester i byen: trengsel, vold og slåsskamper, knivstikking, barn som ble borte, " +
      "skader, avbrudd på grunn av vær, og hvordan gatene har vært stengt og sikret mot kjøretøy før.",
    scenarier: "trengsel i smale gater og ved scenene; kjøretøy som kjører inn i folkemengden, med vilje eller ved uhell; vold og slåsskamper sent på kvelden " +
      "når mange er beruset; barn som kommer bort fra foresatte; brann i boder eller gass til matsalg; nødetatene kommer ikke fram i stengte gater; " +
      "telt og boder som blåser over; publikum som strømmer til uten at noen vet hvor mange som er der",
    faktorA: "Musikkfestival (festival) når det er scener og konserter, ellers Klassisk musikk (klassisk) ved spredt og rolig publikum. Faktor B: Gatearrangement (gate)",
    regler: "Området er ofte åpent uten billett, så publikumstallet er usikkert. Tiltak skal beskrive hvordan antall personer følges med på underveis " +
      "(telling, observasjon eller kamera) og hvordan tilstrømningen reguleres når det blir for fullt. Kjøretøy inn i folkemengden skal alltid være " +
      "en egen hendelse når gater med mye folk er stengt, og tiltakene skal beskrive sperrer mot kjøretøy og hvordan nødetatene likevel kommer inn.",
  },
  {
    id: "messe", navn: "Messe og utstilling",
    felter: [
      { id: "lokale", navn: "Hall eller lokale" },
      { id: "eksponater", navn: "Tunge eksponater eller kjøretøy i hallen" },
      { id: "demonstrasjoner", navn: "Demonstrasjoner med maskiner, varme eller åpen flamme" },
      { id: "etasjer", navn: "Stands i flere etasjer" },
    ],
    research: "Søk etter lokalet eller hallen (godkjent antall personer, rømningsveier, tidligere hendelser) og tidligere utgaver av messen: " +
      "brann, evakuering, skader under opprigg og nedrigg, trengsel og tyveri.",
    scenarier: "brann i stand, dekorasjon eller elektrisk utstyr; gasslekkasje eller CO-forgiftning når det brukes gass i hallen; rømning fra full hall der gangene mellom standene er smale; trengsel i gangene og ved populære stands; " +
      "ulykker under opprigg og nedrigg når mange utstillere, trucker og lifter jobber samtidig; fallende gjenstander fra stands og rigg; overbelastede strømkurser; " +
      "skader fra eksponater, maskiner eller demonstrasjoner; tyveri fra stands; hjertestans hos publikum eller utstiller",
    faktorA: "Klassisk musikk (klassisk) ved rolig publikum som går rundt. Faktor B: Innendørs (innendors), eller Midlertidig bygning utendørs (midl_bygning) i telt",
    regler: "Opprigg og nedrigg med mange utstillere og leverandører samtidig skal ha egne HMS-hendelser. Brannkrav til stands (brennbare materialer, " +
      "dekorasjon og bredden på gangene som rømningsvei) og hallens godkjente antall personer er forutsetninger, og samarbeid med brannvesenet " +
      "og eieren av lokalet skal nevnes der det passer.",
  },
  {
    id: "marked", navn: "Marked og julemarked",
    felter: [
      { id: "matboder", navn: "Matboder med gass eller åpen flamme" },
      { id: "strom", navn: "Strøm til bodene" },
      { id: "underlag", navn: "Underlag" },
      { id: "tivoli", navn: "Tivoli eller karusell" },
    ],
    research: "Søk etter tidligere utgaver av markedet og lignende markeder i byen: brann i boder, gasslekkasjer, fall på glatt føre, boder som blåste over, " +
      "matforgiftning, lommetyveri og trengsel.",
    scenarier: "brann eller eksplosjon i gass i matbod; brann som sprer seg fra én bod til nabobodene; fall på glatt underlag; bod eller telt som blåser over; " +
      "gasslekkasje eller CO-forgiftning når matboder med gass står innendørs; matforgiftning; kjøretøy som kjører inn i markedsområdet; trengsel i smale passasjer mellom bodene; elektriske ulykker og strømbrudd; " +
      "barn som kommer bort; lommetyveri",
    faktorA: "Klassisk musikk (klassisk) ved spredt og rolig publikum, eller Musikkfestival (festival) når det går over flere dager med scener. " +
      "Faktor B: Gatearrangement (gate) i gater og på torg, ellers Utendørs for øvrig (ute_ovrig)",
    regler: "Avstanden mellom boder med gass eller åpen flamme, oppbevaring av gassflasker og slokkeutstyr i hver matbod skal være med i tiltakene. " +
      "På vintermarkeder skal glatt underlag, kulde og mørke vurderes.",
  },
  {
    id: "annen", navn: "Annen byfest, messe eller marked",
    felter: [],
    research: "Søk etter kjente risikoer og typiske hendelser ved denne typen arrangement.",
    scenarier: "",
    faktorA: "det valget som ligner mest i publikumsatferd, med begrunnelse",
  },
];

export const undertype = (id: string) => UNDERTYPER.find((u) => u.id === id);

// Tekst om arrangementet til konteksten (vises i alle steg).
export function bmmKontekst(b: any): string[] {
  const u = undertype(b?.undertype);
  if (!u) return [];
  const linjer = [
    "", `## Mal for byfest, messe og marked: ${u.navn}`,
    `Spesifisert: ${b.gren}`,
    `Antall boder, stands eller utstillere: ${b.utovere || "ikke oppgitt"}`,
    `Inngang: ${b.niva}`,
  ];
  if (b.program) linjer.push(`Program: ${b.program}`);
  for (const f of b.ekstra ?? []) if (f.verdi) linjer.push(`${f.navn}: ${f.verdi}`);
  linjer.push("", "Regler for denne typen arrangement:");
  if (u.scenarier) linjer.push(`- Disse scenariene skal alltid vurderes som egne hendelser når de kan forekomme her: ${u.scenarier}.`);
  if (u.regler) linjer.push(`- ${u.regler}`);
  linjer.push(
    b.niva === "Åpent og gratis" || b.niva === "Blandet"
      ? "- Arrangementet er helt eller delvis åpent uten billett. Publikumstallet er et anslag, og det kan komme langt flere enn ventet. Det skal vurderes som egen hendelse."
      : "- Arrangementet har billett eller inngangspenger. Tiltak kan vise til billettkontroll og telling ved inngangene.",
    "- Boder, stands, telt og scener hører under «Midlertidige konstruksjoner». Gass, strøm og aggregat til boder og stands hører under " +
      "«Brann og eksplosjon» eller «Infrastruktur, strøm og samband», etter hva som er hovedrisikoen.",
    "- Utstillere, bodholdere og deres ansatte regnes som mannskap. Skader hos dem under opprigg og nedrigg hører under " +
      "«HMS under opprigg, avvikling og nedrigg», ellers under «Personell og frivillige».",
    "- Kategorien «Scene og artister» brukes bare når det er scene, konsert eller underholdning med artister.",
    "- Bruk fagord som bod, stand, utstiller, bodholder, gang mellom standene, hall, markedsområde, sperrer mot kjøretøy og publikumsflyt. " +
      "Scene-ord som scenegrav, scenebarrikader og showstop brukes bare der det faktisk er en scene med konsert.",
    "- Tillatelser fra kommunen og politiet for bruk av offentlig gate eller torg, skjenkebevilling og brannvesenets krav til boder og stands er forutsetninger; " +
      "nevn dem uten å gjengi detaljene.",
    "- Tiltak viser til verter, vakter, brannvakter, bodansvarlige og samarbeid med kommunen, politiet og brannvesenet der det passer.",
    `- Sanitetsberegningen, faktor A og B (DSB-tabellen har ingen valg for byfest, messe eller marked): ${u.faktorA}.`,
  );
  return linjer;
}
