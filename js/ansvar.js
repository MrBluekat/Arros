// Ansvarsfraskrivelse og samtykke før ny ROS-analyse. Brukes i kontrollpanelet og i steg 1 (ny-ros.html),
// slik at en bekreftelse som har gått ut på tid kan fornyes uten å forlate siden og miste det som er fylt inn.
// Serveren (ros-ai, «opprett») krever en bekreftelse av gjeldende versjon som er under en time gammel.
(function () {
  const DISCLAIMER_VERSION = "2026-12-07.2";
  // Samtykke til umiddelbar levering og bortfall av angrerett (angrerettloven § 22 n). Lagres sammen med bekreftelsen.
  const ANGRERETT_VERSION = "2026-12-11.1";
  const GYLDIG_MS = 60 * 60 * 1000;
  // Litt margin, så bekreftelsen ikke går ut mellom sjekken og at analysen startes.
  const MARGIN_MS = 2 * 60 * 1000;

  const HTML = `
  <dialog id="terms-dialog" class="wide" aria-labelledby="terms-title">
    <div class="panel-body">
      <h2 id="terms-title">Før du lager en ROS-analyse</h2>
      <p class="muted" id="terms-utlopt" style="margin:0 0 0.8rem" hidden>Bekreftelsen gjelder i en time og må gis på nytt. Det du har fylt inn, beholdes.</p>
      <p class="muted" style="margin:0 0 0.8rem">Arros er et verktøy som gjør grovarbeidet. Det er ikke en erstatning for faglig vurdering.</p>
      <ul class="terms-list">
        <li>Arros henter inn og strukturerer informasjon, foreslår uønskede hendelser og setter opp risikomatrise og tabeller over tiltak.</li>
        <li>Forslagene kan være ufullstendige eller feil. Arros kjenner ikke stedet, publikummet eller lokale forhold slik du gjør. Det oppfordres alltid til befaring av ukjent arrangementssted.</li>
        <li>Alle vurderinger av sannsynlighet, konsekvens og tiltak må gjennomgås og godkjennes av mennesker med kjennskap til arrangementet.</li>
        <li>Arros kan ikke brukes ukritisk. Ansvaret for sikkerheten ligger alltid hos arrangøren.</li>
      </ul>
      <label class="samtykke">
        <input type="checkbox" id="terms-angrerett">
        <span>Jeg samtykker til at analysen leveres med en gang den startes. Kjøper jeg som privatperson, bekrefter jeg at angreretten faller bort når analysen er startet (<a href="vilkar.html#angrerett" target="_blank">vilkårene punkt 5</a>).</span>
      </label>
      <div class="row" style="justify-content:flex-end">
        <button type="button" id="terms-cancel">Avbryt</button>
        <button type="button" class="primary" id="terms-accept" disabled>Jeg forstår</button>
      </div>
      <div id="terms-error" class="error-text" style="text-align:right"></div>
    </div>
  </dialog>`;

  let dlg = null;
  function lag() {
    if (dlg) return dlg;
    document.body.insertAdjacentHTML("beforeend", HTML);
    dlg = document.getElementById("terms-dialog");
    const boks = document.getElementById("terms-angrerett"), ok = document.getElementById("terms-accept");
    boks.onchange = () => { ok.disabled = !boks.checked; };
    return dlg;
  }

  // Åpner bekreftelsen. Gir true når den er lagret, false hvis brukeren avbryter.
  function apne({ utlopt = false } = {}) {
    lag();
    const boks = document.getElementById("terms-angrerett"), ok = document.getElementById("terms-accept");
    const feil = document.getElementById("terms-error");
    feil.textContent = ""; boks.checked = false; ok.disabled = true;
    document.getElementById("terms-utlopt").hidden = !utlopt;
    return new Promise((resolve) => {
      let ferdig = false;
      const avslutt = (v) => { if (ferdig) return; ferdig = true; dlg.close(); resolve(v); };
      document.getElementById("terms-cancel").onclick = () => avslutt(false);
      dlg.oncancel = (e) => { e.preventDefault(); avslutt(false); };
      ok.onclick = async () => {
        if (!boks.checked) return;
        ok.disabled = true;
        // Lagres som dokumentasjon på at brukeren har bekreftet (versjon + tidspunkt satt av serveren).
        const { error } = await sb.from("disclaimer_acceptances").insert([
          { version: DISCLAIMER_VERSION, context: "ny_ros" },
          { version: ANGRERETT_VERSION, context: "angrerett" },
        ]);
        ok.disabled = false;
        if (error) {
          console.warn("Kunne ikke lagre bekreftelse", error);
          feil.textContent = "Kunne ikke lagre bekreftelsen. Prøv igjen.";
          return;
        }
        avslutt(true);
      };
      dlg.showModal();
    });
  }

  // Er det en gyldig bekreftelse (med litt margin)?
  async function gyldig() {
    const grense = new Date(Date.now() - GYLDIG_MS + MARGIN_MS).toISOString();
    const { data, error } = await sb.from("disclaimer_acceptances").select("id")
      .eq("version", DISCLAIMER_VERSION).gte("accepted_at", grense).limit(1);
    if (error) return true; // Klarer vi ikke å sjekke, avgjør serveren.
    return !!data?.length;
  }

  // Sørger for gyldig bekreftelse før analysen startes. Gir false hvis brukeren avbryter.
  async function sikre() {
    if (await gyldig()) return true;
    return apne({ utlopt: true });
  }

  window.Ansvar = { DISCLAIMER_VERSION, apne, gyldig, sikre };
})();
