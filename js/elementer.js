// Avkrysningslisten «Hva finnes på arrangementet?» i steg 2.
// Kort med `typer` vises bare for de arrangementstypene. Kort uten `typer` vises for alle.
// «Annet» får alle kortene. «Vis alle valg» henter fram kortene som hører til andre typer.
// Ny arrangementstype? Legg til et eget kort her (se MALER.md).
(function () {
  const KORT = [
    { ikon: "🎤", navn: "Scene og produksjon", typer: ["Musikkarrangement"], valg: [
      "Én scene", "Flere scener", "Storskjerm", "Høyt lydnivå / mye bass", "Pyroteknikk", "Røyk, CO2, konfetti eller laser",
      "Sceneshow med folk i publikum", "Scenebarrikader", "2nd barricade / bølgebryter", "Delaytårn",
      "Ståplass foran scenen", "Golden circle / avsperret front"] },
    { ikon: "🏟", navn: "Bane og konkurranse", typer: ["Idrettsarrangement"], valg: [
      "Bortefelt", "Sperring mot banen", "Spillertunnel", "Storskjerm", "Kampverter / verter", "Bluss eller pyro på tribunen",
      "Ståplasstribune", "Underholdning i pausen", "VIP / lounge"] },
    { ikon: "🏃", navn: "Løype og trasé", typer: ["Løp, ritt og renn"], valg: [
      "Startområde med fellesstart", "Målområde med målgang", "Matstasjoner / drikkestasjoner", "Løypevakter / funksjonærer",
      "Veisperringer / stengte veier", "Kryssinger med trafikk", "Elektronisk tidtaking / brikker", "Sporing av deltakere (GPS)",
      "Følgekjøretøy", "Skifteområde (triatlon / multisport)", "Garderobe og bagasjeoppbevaring", "Svømming i åpent vann", "Varmetelt eller kjølestasjon", "Speaker og musikk ved start og mål"] },
    { ikon: "🛍", navn: "Boder, stands og gater", typer: ["Byfest, messe og marked"], valg: [
      "Salgsboder", "Stands i hall", "Flere scener med underholdning", "Stengte gater", "Sperrer mot kjøretøy",
      "Tog eller opptog", "Tunge eksponater eller kjøretøy i hallen", "Demonstrasjoner med maskiner eller åpen flamme",
      "Julelys og dekorasjon med strøm", "Opprigg med mange utstillere samtidig"] },
    { ikon: "🏗", navn: "Konstruksjoner", valg: ["Telt", "Tribuner", "Midlertidige gjerder og sperringer", "Takoverbygg / overdekning"] },
    { ikon: "👥", navn: "Publikum og område", valg: ["Sitteplasser", "VIP / backstage", "Garderobe (publikum)", "Køområde ute"] },
    { ikon: "🎟", navn: "Adgang og kontroll", valg: ["Billettkontroll / inngangssluser", "Visitasjon / sikkerhetskontroll",
      "Aldersgrense / ID-kontroll", "Gjenåpning (publikum kan gå ut og inn)"] },
    { ikon: "🍔", navn: "Mat og drikke", valg: ["Matservering / foodtrucks", "Barer / skjenkesteder", "Matlaging med gass eller åpen flamme", "Gratis drikkevann"] },
    { ikon: "⚡", navn: "Energi og teknikk", valg: ["Aggregat", "Midlertidig strøm", "Gass / gasstanker", "Drivstofflager"] },
    { ikon: "🎡", navn: "Aktiviteter", valg: ["Barneaktiviteter", "Tivoli / fornøyelser", "Camping / overnatting", "Fyrverkeri", "Konkurranser / idrett"] },
    { ikon: "🗺", navn: "Omgivelser og adkomst", valg: ["Nær vann / sjø / elv", "Nær vei eller jernbane", "Parkering på eller ved området",
      "Shuttlebuss / kollektivknutepunkt"] },
  ];
  // Enkeltvalg som ikke gir mening for en type, skjules der (f.eks. «Konkurranser / idrett» på et løp).
  const SKJUL_FOR = { "Konkurranser / idrett": ["Idrettsarrangement", "Løp, ritt og renn"] };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function render(el) {
    el.innerHTML = KORT.map((k, i) => `<fieldset class="el-card" data-kort="${i}"${k.typer ? ` data-typer="${k.typer.join("|")}"` : ""}>` +
      `<legend><span class="el-ico" aria-hidden="true">${k.ikon}</span>${esc(k.navn)}<span class="el-count" hidden></span></legend>` +
      k.valg.map((v) => `<label class="el-opt"${SKJUL_FOR[v] ? ` data-skjul="${SKJUL_FOR[v].join("|")}"` : ""}><input type="checkbox" value="${esc(v)}"><span>${esc(v)}</span></label>`).join("") +
      "</fieldset>").join("");
  }

  // Viser kortene som hører til typen. Returnerer antall kort som er skjult (for «Vis alle valg»).
  function vis(el, type, alle) {
    let skjult = 0;
    el.querySelectorAll(".el-card").forEach((c) => {
      const typer = c.dataset.typer ? c.dataset.typer.split("|") : null;
      const passer = !typer || !type || type === "Annet" || typer.includes(type);
      c.hidden = !passer && !alle;
      if (!passer) skjult++;
    });
    el.querySelectorAll(".el-opt[data-skjul]").forEach((o) => { o.hidden = !alle && !!type && o.dataset.skjul.split("|").includes(type); });
    return skjult;
  }

  // Valgene som sendes til AI: bare avkryssede valg i kort som vises.
  const valgte = (el) => [...new Set([...el.querySelectorAll(".el-card:not([hidden]) .el-opt:not([hidden]) input:checked")].map((i) => i.value))];

  window.Elementer = { KORT, render, vis, valgte };
})();
