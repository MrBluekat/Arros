// Skriptet til index.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    document.getElementById("year").textContent = new Date().getFullYear();
    if (new URLSearchParams(location.search).get("slettet") === "1") {
      const n = document.createElement("div");
      n.className = "notice slettet-melding";
      n.textContent = "Kontoen din og alle analysene er slettet.";
      document.querySelector("main").prepend(n);
      history.replaceState(null, "", location.pathname);
    }

    // Risikomatrise: 5x5, sannsynlighet (rad) x konsekvens (kolonne)
    const m = document.getElementById("matrix");
    const marks = { "3-3": "R-03", "4-4": "R-07", "1-4": "R-11" };
    let html = "";
    for (let p = 5; p >= 1; p--) {
      html += `<div class="axis">${p}</div>`;
      for (let k = 1; k <= 5; k++) {
        const score = p * k;
        const cls = score >= 12 ? "r3" : score >= 5 ? "r2" : "r1";
        const mark = marks[`${p}-${k}`];
        html += `<div class="cell ${cls}">${mark ? `<span class="dot">${mark.slice(2)}</span>` : ""}</div>`;
      }
    }
    html += `<div></div>` + [1, 2, 3, 4, 5].map((k) => `<div class="axis">${k}</div>`).join("");
    m.innerHTML = html;

    // Kontaktskjema
    document.getElementById("kontakt").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.target, feil = document.getElementById("k-feil"), ok = document.getElementById("k-ok"), knapp = document.getElementById("k-send");
      feil.textContent = ""; ok.classList.add("hidden");
      const data = Object.fromEntries(new FormData(f));
      if (!data.navn.trim()) { feil.textContent = "Skriv navnet ditt."; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.epost.trim())) { feil.textContent = "Sjekk e-postadressen."; return; }
      if (data.melding.trim().length < 5) { feil.textContent = "Skriv en melding."; return; }
      knapp.disabled = true; knapp.textContent = "Sender …";
      try {
        const c = window.ARROS_CONFIG;
        const res = await fetch(c.supabaseUrl + "/functions/v1/kontakt", {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: c.supabaseKey },
          body: JSON.stringify(data),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "Kunne ikke sende meldingen. Prøv igjen senere.");
        f.reset(); ok.classList.remove("hidden");
      } catch (e) { feil.textContent = e.message; }
      finally { knapp.disabled = false; knapp.textContent = "Send melding"; }
    });

    // Innlogget? Bytt knappene i toppen til "Kontrollpanel".
    Auth.session().then((s) => {
      if (!s) return;
      const r = document.getElementById("nav-start");
      r.textContent = "Kontrollpanel";
      r.href = "panel.html";
    });
  
