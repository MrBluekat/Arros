// Idrettsarrangement: undertyper og ekstra felter i steg 1. Ny arrangementstype? Se MALER.md.
// Id-ene må stemme med supabase/functions/ros-ai/idrett.ts.
(function () {
  const JNV = ["Ja", "Nei", "Vet ikke"];
  const kjente = { id: "kjente", navn: "Kjente utøvere som trekker publikum", type: "tekst", ph: "Navn, eller «ingen spesielle»" };
  const UNDERTYPER = [
    { id: "kamp", navn: "Kamp i serie eller cup", gren: "F.eks. fotball, håndball, ishockey", info: "Fotball, håndball, ishockey, bandy, basket o.l. med voksne lag", felter: [
      { id: "lag", navn: "Lagene som møtes", type: "tekst", ph: "F.eks. Vålerenga – Lillestrøm" },
      { id: "kamptype", navn: "Hva står på spill", type: "valg", valg: ["Seriekamp", "Treningskamp", "Cupkamp", "Cupfinale", "Opprykk eller nedrykk", "Annet"] },
      { id: "bortesupportere", navn: "Forventet antall bortesupportere", type: "tall", ph: "Del av totalt publikum over" },
      { id: "bortefelt", navn: "Eget bortefelt", type: "valg", valg: JNV },
      { id: "bluss", navn: "Bluss tillatt etter avtale (Trygge rammer)", type: "valg", valg: JNV },
    ] },
    { id: "barn", navn: "Turnering eller cup for barn og unge", gren: "F.eks. fotball, håndball, innebandy", info: "Norway Cup-typen, også innendørs turneringer", felter: [
      { id: "aldersgrupper", navn: "Aldersgrupper", type: "tekst", ph: "F.eks. 10–16 år" },
      { id: "antall_lag", navn: "Antall lag", type: "tall" },
      { id: "overnatting", navn: "Overnatting", type: "valg", valg: ["Nei", "Ja, på skoler", "Ja, i telt", "Ja, i hall", "Ja, flere typer"] },
      { id: "ledere", navn: "Lagene har med egne voksne ledere", type: "valg", valg: ["Ja", "Delvis", "Nei", "Vet ikke"] },
    ] },
    { id: "innendors", navn: "Stevne eller mesterskap innendørs", gren: "F.eks. svømming, turn, bryting", info: "Svømming, turn, bryting, innendørs friidrett, dans o.l.", felter: [
      { id: "ovelser", navn: "Øvelser", type: "tekst", ph: "F.eks. 50 m fri, stup" }, kjente,
    ] },
    { id: "stadion", navn: "Stevne eller mesterskap på stadion utendørs", gren: "F.eks. friidrett", info: "Friidrett o.l.", felter: [
      { id: "ovelser", navn: "Øvelser (særlig kast)", type: "tekst", ph: "F.eks. spyd, slegge, 100 m" }, kjente,
    ] },
    { id: "kampsport", navn: "Kampsport- og boksegalla", gren: "F.eks. MMA, boksing, kickboksing", info: "MMA, boksing, kickboksing, bryteshow", felter: [
      { id: "kampkort", navn: "Kampkort (hovedkampene)", type: "tekst", ph: "F.eks. A mot B, C mot D" },
      { id: "ringside", navn: "Skjenking ved ringside", type: "valg", valg: JNV },
      { id: "kjente", navn: "Kjente navn eller influensere som deltar", type: "tekst" },
    ] },
    { id: "hopp_alpint", navn: "Hopp og alpint", gren: "F.eks. skihopp, utfor, slalåm", info: "Skihopp, alpint, freestyle i bakke", felter: [
      { id: "anlegg", navn: "Anlegg", type: "valg", valg: ["Hoppbakke", "Alpinbakke", "Begge", "Annet"] },
      { id: "publikumsplass", navn: "Hvor publikum står", type: "tekst", ph: "F.eks. i bakken, på tribune, ved målområdet" },
      { id: "transport", navn: "Transport opp og ned", type: "tekst", ph: "Heis, gondol, buss, til fots" },
    ] },
    { id: "hest", navn: "Travløp, galopp og ridestevne", gren: "F.eks. trav, galopp, sprangridning", info: "Trav- og galoppbaner, sprangridning, dressur", felter: [
      { id: "hester", navn: "Antall hester", type: "tall" },
      { id: "spill", navn: "Spill og totalisator", type: "valg", valg: JNV },
      { id: "avstand", navn: "Hvor nær publikum står hestene", type: "tekst", ph: "F.eks. bak gjerde langs banen" },
    ] },
    { id: "vann", navn: "Regatta, seiling, roing og padling", gren: "F.eks. seiling, roing, padling", info: "Konkurranser på vann", felter: [
      { id: "publikumsplass", navn: "Hvor publikum står", type: "tekst", ph: "Kai, brygge, båter på vannet" },
      { id: "publikumsbater", navn: "Publikumsbåter tillatt", type: "valg", valg: JNV },
      { id: "redning", navn: "Redningsressurser på vannet", type: "tekst", ph: "F.eks. 2 RIB-er med mannskap" },
    ] },
    { id: "ekstrem", navn: "Ekstremsport og action", gren: "F.eks. skate, BMX, big air", info: "Skate, BMX, freeski, big air", felter: [
      { id: "konstruksjoner", navn: "Konstruksjoner og hvem som bygger dem", type: "tekst", ph: "Ramper, hopp, stillas" },
      { id: "musikk", navn: "Musikk eller konsert i tillegg", type: "valg", valg: ["Nei", "Ja, DJ", "Ja, konserter"] },
    ] },
    { id: "esport", navn: "E-sport og gaming", gren: "F.eks. Counter-Strike, League of Legends, EA FC", info: "Turneringer, LAN, gamingmesser", felter: [
      { id: "lan", navn: "Publikum tar med egne maskiner (LAN)", type: "valg", valg: JNV },
      { id: "overnatting", navn: "Overnatting i lokalet", type: "valg", valg: JNV },
      { id: "spillere", navn: "Antall spillere", type: "tall" },
    ] },
    { id: "annen", navn: "Annen idrett", gren: "Skriv hvilken idrett det er", info: "Idretter som ikke passer over", felter: [] },
  ];
  const NIVAER = ["Bredde / mosjon", "Regionalt", "Nasjonalt", "Internasjonalt"];
  window.Idrett = { UNDERTYPER, NIVAER, finn: (id) => UNDERTYPER.find((u) => u.id === id) };
})();
