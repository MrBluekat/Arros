// Byfest, messe og marked: undertyper og felter i steg 1. Ny arrangementstype? Se MALER.md.
// Id-ene må stemme med supabase/functions/ros-ai/bmm.ts. Bruker samme skjemaboks som idrett og løp i ny-ros.html.
// «Nivå» i skjemaboksen brukes til inngang (åpent eller med billett), siden det avgjør hvor sikkert publikumstallet er.
(function () {
  const JNV = ["Ja", "Nei", "Vet ikke"];
  const UNDERTYPER = [
    { id: "byfest", tid: "F.eks. åpent 12:00–23:00, konserter fra 18:00", navn: "Byfest og gatefest", gren: "F.eks. bydelsfest i sentrum, gatefest i Storgata",
      info: "Åpne fester i gater, parker og på torg, ofte med scener og boder", felter: [
      { id: "scener", navn: "Scener og underholdning", type: "tekst", ph: "F.eks. to scener, konserter om kvelden" },
      { id: "gater", navn: "Stengte gater", type: "tekst", ph: "F.eks. Storgata og Torggata stengt 10:00–24:00" },
      { id: "kjoretoysperrer", navn: "Sperrer mot kjøretøy", type: "valg", valg: JNV },
      { id: "tog", navn: "Tog eller opptog", type: "tekst", ph: "F.eks. barnetog kl. 11 fra skolen til torget" },
    ] },
    { id: "messe", tid: "F.eks. åpent 09:00–17:00, opprigg dagen før", navn: "Messe og utstilling", gren: "F.eks. bilmesse, bryllupsmesse, fagmesse",
      info: "Messer, utstillinger og stands, som oftest innendørs i hall", felter: [
      { id: "lokale", navn: "Hall eller lokale", type: "tekst", ph: "F.eks. hall A og B i messesenteret" },
      { id: "eksponater", navn: "Tunge eksponater eller kjøretøy i hallen", type: "valg", valg: JNV },
      { id: "demonstrasjoner", navn: "Demonstrasjoner med maskiner, varme eller åpen flamme", type: "tekst", ph: "F.eks. matlaging på scenen, sveising" },
      { id: "etasjer", navn: "Stands i flere etasjer", type: "valg", valg: JNV },
    ] },
    { id: "marked", tid: "F.eks. åpent 11:00–19:00 alle helger i desember", navn: "Marked og julemarked", gren: "F.eks. julemarked på torget, bondens marked",
      info: "Markeder med salgsboder, som oftest utendørs", felter: [
      { id: "matboder", navn: "Matboder med gass eller åpen flamme", type: "valg", valg: JNV },
      { id: "strom", navn: "Strøm til bodene", type: "tekst", ph: "F.eks. fra aggregat, eller fra kommunens uttak" },
      { id: "underlag", navn: "Underlag", type: "valg", valg: ["Asfalt eller brostein", "Gress eller grus", "Snø og is", "Blandet"] },
      { id: "tivoli", navn: "Tivoli eller karusell", type: "valg", valg: JNV },
    ] },
    { id: "annen", tid: "F.eks. åpent 10:00–18:00", navn: "Annen byfest, messe eller marked", gren: "F.eks. loppemarked, festival i parken", info: "Typer som ikke passer over", felter: [] },
  ];
  const NIVAER = ["Åpent og gratis", "Billett eller inngangspenger", "Blandet"];
  window.Bmm = { TYPE: "Byfest, messe og marked", UNDERTYPER, NIVAER, finn: (id) => UNDERTYPER.find((u) => u.id === id) };
})();
