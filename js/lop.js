// Løp, ritt og renn: undertyper og felter i steg 1. Ny arrangementstype? Se MALER.md.
// Id-ene må stemme med supabase/functions/ros-ai/lop.ts. Bruker samme skjemaboks som idrett i ny-ros.html.
(function () {
  const JNV = ["Ja", "Nei", "Vet ikke"];
  const FELLES = [
    { id: "distanser", navn: "Distanser", type: "tekst", ph: "F.eks. 42 km, 21 km og 5 km" },
    { id: "lengste", navn: "Lengste distanse (km)", type: "tall" },
    { id: "start", navn: "Start", type: "valg", valg: ["Fellesstart", "Puljer eller bølger", "Intervallstart", "Blandet"] },
    // Start, mål og trasé fylles inn under «Lokasjon» i steg 1 (lokasjon: true), så stedet bare skrives én gang.
    { id: "startsted", navn: "Startområde", type: "sted", lokasjon: true },
    { id: "flere_start", navn: "Andre startsteder", type: "tekst", lokasjon: true },
    { id: "malsted", navn: "Målområde", type: "sted", lokasjon: true },
    { id: "trase", navn: "Hvor traseen går", type: "tekst", lokasjon: true },
    { id: "vei", navn: "Offentlig vei i traseen", type: "valg", valg: ["Ikke på offentlig vei", "Helt stengt for trafikk", "Delvis stengt", "Åpen for trafikk", "Blandet"] },
    { id: "tidsgrense", navn: "Tidsgrense", type: "tekst", ph: "F.eks. 6 timer, eller tidsgrense ved 30 km" },
    { id: "matestasjoner", navn: "Antall matstasjoner", type: "tall" },
    { id: "tillegg", navn: "Tilleggsløp (barneløp, kortere distanser)", type: "tekst", ph: "F.eks. barneløp 2 km med ca. 200 barn, fra start til Majorstuen" },
  ];
  const UNDERTYPER = [
    { id: "gatelop", tid: "F.eks. startområdet åpner 08:00, start 10:00, målgang stenger 15:00", navn: "Gateløp og maraton", gren: "F.eks. maraton, halvmaraton og 10 km", info: "Løp på vei og gate, fra 5 km til maraton", felter: [
      { id: "kjente", navn: "Kjente løpere som trekker publikum", type: "tekst", ph: "Navn, eller «ingen spesielle»" },
    ] },
    { id: "terreng", tid: "F.eks. start 06:00, tidsgrense 18 timer, målgang stenger 24:00", navn: "Terreng-, ultra- og fjelløp", gren: "F.eks. ultraløp 100 km, fjelløp 25 km", info: "Lange løyper i terreng eller fjell, ofte langt fra vei", felter: [
      { id: "hoydemeter", navn: "Høydemeter", type: "tekst", ph: "F.eks. 2500 høydemeter" },
      { id: "hoyeste", navn: "Høyeste punkt", type: "sted", ph: "Søk etter fjelltopp eller sted" },
      { id: "bilvei", navn: "Lengste avstand fra bilvei", type: "tekst", ph: "F.eks. 8 km" },
      { id: "utstyr", navn: "Obligatorisk utstyr", type: "tekst", ph: "F.eks. vindjakke, hodelykt, førstehjelpspakke" },
      { id: "morke", navn: "Løp i mørket", type: "valg", valg: JNV },
    ] },
    { id: "sykkel", tid: "F.eks. start 09:00, siste rytter i mål ca. 15:00", navn: "Sykkelritt", gren: "F.eks. landeveisritt 150 km, terrengsykkelritt", info: "Landevei og terreng (MTB)", felter: [
      { id: "underlag", navn: "Underlag", type: "valg", valg: ["Landevei", "Terreng (MTB)", "Begge"] },
      { id: "folgekjoretoy", navn: "Følgekjøretøy (biler, motorsykler)", type: "tekst", ph: "F.eks. 4 motorsykler og 2 biler" },
      { id: "utfor", navn: "Bratte utforkjøringer eller tekniske partier", type: "tekst", ph: "Hvor, og hvor bratt" },
    ] },
    { id: "ski", tid: "F.eks. start 08:00 i puljer, målgang stenger 16:00", navn: "Skirenn og turrenn", gren: "F.eks. turrenn 54 km klassisk", info: "Langrenn, turrenn og skirenn i løype", felter: [
      { id: "fjell", navn: "Løypa går over snaufjell", type: "valg", valg: JNV },
      { id: "hoyeste", navn: "Høyeste punkt", type: "sted", ph: "Søk etter fjelltopp eller sted" },
      { id: "scooter", navn: "Scooter eller løypemaskin i løypa", type: "valg", valg: JNV },
      { id: "temperatur", navn: "Forventet laveste temperatur", type: "tekst", ph: "F.eks. −15 °C" },
    ] },
    { id: "triatlon", tid: "F.eks. skifteområdet åpner 06:30, start 08:00, målgang stenger 15:00", navn: "Triatlon og multisport", gren: "F.eks. olympisk triatlon, swimrun", info: "Triatlon, swimrun og multisport med svømming", felter: [
      { id: "svom", navn: "Svømmeetappe (lengde og hvor)", type: "tekst", ph: "F.eks. 1500 m i havnebassenget" },
      { id: "vanntemp", navn: "Forventet vanntemperatur", type: "tekst", ph: "F.eks. 16 °C" },
      { id: "redning", navn: "Redningsressurser på vannet", type: "tekst", ph: "F.eks. 3 RIB-er og 10 kajakker" },
      { id: "skifte", navn: "Skifteområde", type: "tekst", ph: "Hvor, og hvor stort" },
    ] },
    { id: "annen", tid: "F.eks. start 10:00, målgang stenger 14:00", navn: "Annet løp, ritt eller renn", gren: "F.eks. orientering, hinderløp, turmarsj", info: "Typer som ikke passer over", felter: [] },
  ];
  const NIVAER = ["Mosjon", "Mosjon og konkurranse", "Konkurranse", "Elite eller internasjonalt"];
  window.Lop = { TYPE: "Løp, ritt og renn", FELLES, UNDERTYPER, NIVAER, finn: (id) => UNDERTYPER.find((u) => u.id === id) };
})();
