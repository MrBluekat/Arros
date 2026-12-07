// Gjør om en lagret ROS-analyse til HTML. Brukes av ros.html (og senere eksempelanalysen).
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S_NAVN = ["", "Usannsynlig", "Lite sannsynlig", "Mindre sannsynlig", "Sannsynlig", "Svært sannsynlig"];
  const K_NAVN = ["", "Ufarlig", "En viss fare", "Farlig", "Kritisk", "Katastrofalt"];
  const sone = (s, k) => (s * k >= 12 ? "rød" : s * k >= 5 ? "gul" : "grønn");
  const tag = (s, k) => `<span class="rtag z-${sone(s, k)}" title="S${s} × K${k}">${s * k}</span>`;
  const list = (xs) => (xs?.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="muted">–</p>');
  const dato = (d) => (d ? new Date(d + (d.length === 10 ? "T12:00" : "")).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" }) : "");
  const tiltakList = (xs) => (xs?.length
    ? `<ul>${xs.map((t) => `<li>${esc(t.tiltak)}${t.dsb ? ` <span class="dsb">${esc(t.dsb)}</span>` : ""}</li>`).join("")}</ul>`
    : '<span class="muted">–</span>');

  function matrix(hs, etter) {
    let html = "";
    for (let s = 5; s >= 1; s--) {
      html += `<div class="ax" title="${S_NAVN[s]}">${s}</div>`;
      for (let k = 1; k <= 5; k++) {
        const here = hs.filter((h) => (etter ? h.s_etter : h.s) === s && (etter ? h.k_etter : h.k) === k);
        html += `<div class="c z-${sone(s, k)}" title="S${s} × K${k}">${here.map((h) => `<span title="${esc(h.hendelse)}">${h.nr}</span>`).join("")}</div>`;
      }
    }
    html += '<div></div>' + [1, 2, 3, 4, 5].map((k) => `<div class="ax" title="${K_NAVN[k]}">${k}</div>`).join("");
    return `<div class="rmatrix">${html}</div><div class="axis-title">Konsekvens → · ↑ Sannsynlighet</div>`;
  }

  function counts(hs, etter) {
    const c = { rød: 0, gul: 0, grønn: 0 };
    hs.forEach((h) => c[etter ? h.sone_etter : h.sone]++);
    return c;
  }

  function byCategory(hs) {
    const groups = new Map();
    hs.forEach((h) => { if (!groups.has(h.kategori)) groups.set(h.kategori, []); groups.get(h.kategori).push(h); });
    return groups;
  }

  function report(row) {
    const e = row.event || {};
    const r = row.result || {};
    const hs = r.hendelser || [];
    const before = counts(hs, false), after = counts(hs, true);
    const storste = (r.storste_risikoer || []).map((n) => hs.find((h) => h.nr === n)).filter(Boolean);
    const b = r.beredskap || {};
    const typeTxt = e.arrtype ? (e.arrtype === "Musikkarrangement" ? "Musikkarrangement" : e.annen_type || "Arrangement") : e.type;
    const stedTxt = e.adresse?.tekst || e.sted || "";
    const res = row.research || {};
    const resDel = [["arrangement", e.arrtype === "Musikkarrangement" ? "Artister og publikum" : "Arrangementstypen"], ["lokasjon", "Stedet"], ["dato", "Dato, årstid og vær"]]
      .filter(([k]) => res[k]?.tekst);
    const resText = (t) => esc(String(t || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#+\s*/gm, "")).split(/\n+/).map((l) => l.trim()).filter(Boolean)
      .map((l) => l.startsWith("- ") ? `<li>${l.slice(2)}</li>` : `<p>${l}</p>`).join("")
      .replace(/(<li>.*?<\/li>)+/gs, (m) => `<ul>${m}</ul>`);
    const periode = e.dato_til && e.dato_til !== e.dato_fra ? `${dato(e.dato_fra)} – ${dato(e.dato_til)}` : dato(e.dato_fra);

    // Hendelsestabell uten tiltak
    let rowsA = "";
    for (const [kat, list] of byCategory(hs)) {
      rowsA += `<tr class="cat-row"><td colspan="8">${esc(kat)}</td></tr>`;
      rowsA += list.map((h) => `<tr>
        <td class="n">${h.nr}</td><td><strong>${esc(h.hendelse)}</strong><div class="small">${esc(h.begrunnelse)}</div></td>
        <td>${esc(h.arsak)}</td><td>${esc(h.fase)}<div class="small">${esc(h.omrade)}</div></td>
        <td class="n">${h.s}</td><td class="n">${h.k}</td><td>${tag(h.s, h.k)}</td></tr>`).join("");
    }

    // Tiltak og restrisiko
    const rowsB = hs.map((h) => `<tr>
      <td class="n">${h.nr}</td><td><strong>${esc(h.hendelse)}</strong></td>
      <td>${tiltakList(h.risikoreduserende)}</td><td>${tiltakList(h.konsekvensreduserende)}</td>
      <td>${tag(h.s, h.k)}</td><td>${tag(h.s_etter, h.k_etter)}<div class="small mono">S${h.s_etter}×K${h.k_etter}</div></td>
      <td class="small">${esc(h.kommentar)}</td></tr>`).join("");

    // Handlingsplan (DSB 2.1.10)
    const plan = [];
    hs.forEach((h) => {
      (h.risikoreduserende || []).forEach((t) => plan.push({ nr: h.nr, type: "Risikoreduserende", t }));
      (h.konsekvensreduserende || []).forEach((t) => plan.push({ nr: h.nr, type: "Konsekvensreduserende", t }));
    });
    const rowsC = plan.map((p) => `<tr><td class="n">${p.nr}</td><td>${esc(p.t.tiltak)}</td><td class="small">${p.type}</td>
      <td class="blank"></td><td class="blank"></td><td class="blank"></td></tr>`).join("");

    const roller = (b.roller || []).map((x) => `<tr><td><strong>${esc(x.rolle)}</strong></td><td>${esc(x.oppgave)}</td></tr>`).join("");
    const generert = r.generert ? new Date(r.generert).toLocaleString("nb-NO", { dateStyle: "long", timeStyle: "short" }) : "";

    return `
    <div class="report-head">
      <div>
        <div class="small mono">ROS-ANALYSE · UTKAST LAGET MED ARROS</div>
        <h1>${esc(row.title)}</h1>
        <div class="small">${esc(typeTxt)} · ${esc(stedTxt)} · ${esc(periode)}</div>
      </div>
      <div class="row no-print">
        <button type="button" onclick="window.print()">Skriv ut / lagre som PDF</button>
      </div>
    </div>

    <div class="panel disclaimer" style="margin-bottom:1.2rem">
      <div class="disclaimer-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg></div>
      <div><p style="margin:0"><strong>Dette er et utkast.</strong> Arros har gjort grovarbeidet. Alle vurderinger av sannsynlighet, konsekvens og tiltak må gjennomgås, justeres og godkjennes av personer med kjennskap til arrangementet og stedet. Ukjente arrangementssteder bør alltid befares. Analysen kan ikke brukes ukritisk, og ansvaret for sikkerheten ligger hos arrangøren.</p></div>
    </div>

    <section>
      <h2><span class="mono">01</span>Arrangementet</h2>
      <div class="facts">
        <div class="panel fact"><span class="small">Type</span><strong>${esc(typeTxt)}</strong></div>
        <div class="panel fact"><span class="small">Dato</span><strong>${esc(periode)}</strong></div>
        <div class="panel fact"><span class="small">Sted</span><strong>${esc(stedTxt)}</strong>${e.adresse?.kommune ? `<div class="small">${esc(e.adresse.kommune)} kommune</div>` : ""}</div>
        <div class="panel fact"><span class="small">Publikum (maks samtidig)</span><strong>${Number(e.publikum || 0).toLocaleString("nb-NO")}</strong></div>
        <div class="panel fact"><span class="small">Miljø</span><strong>${esc(e.miljo)}</strong></div>
        ${e.malgruppe ? `<div class="panel fact"><span class="small">Målgruppe</span><strong>${esc(e.malgruppe)}</strong></div>` : ""}
        ${e.alkohol ? `<div class="panel fact"><span class="small">Alkohol</span><strong>${esc(e.alkohol)}</strong></div>` : ""}
        ${e.befaring ? `<div class="panel fact"><span class="small">Befaring</span><strong>${esc(e.befaring)}</strong></div>` : ""}
      </div>
      ${e.artister?.length ? `<p class="small" style="margin-top:0.7rem">Artister: ${e.artister.map(esc).join(" · ")}</p>` : ""}
      ${r.omrader?.length ? `<p class="small" style="margin-top:0.7rem">Områder i analysen: ${r.omrader.map(esc).join(" · ")}</p>` : ""}
    </section>

    <section>
      <h2><span class="mono">02</span>Sammendrag</h2>
      <div class="panel"><div class="panel-body">
        <p>${esc(r.sammendrag)}</p>
        <div class="stat-row">
          <div class="panel stat"><span class="small">Uønskede hendelser</span><div class="num">${hs.length}</div></div>
          <div class="panel stat"><span class="small">Røde uten tiltak</span><div class="num" style="color:var(--danger)">${before.rød}</div></div>
          <div class="panel stat"><span class="small">Røde etter tiltak</span><div class="num" style="color:var(--danger)">${after.rød}</div></div>
          <div class="panel stat"><span class="small">Tiltak foreslått</span><div class="num">${plan.length}</div></div>
        </div>
        <h3>Forslag til akseptert risikonivå <span class="small">(DSB 2.1.2 – må fastsettes av arrangementsledelsen)</span></h3>
        <p>${esc(r.akseptert_risikoniva)}</p>
        ${storste.length ? `<h3>De største risikoene</h3><ul>${storste.map((h) => `<li>${tag(h.s, h.k)} <strong>${h.nr}. ${esc(h.hendelse)}</strong> → etter tiltak ${tag(h.s_etter, h.k_etter)}</li>`).join("")}</ul>` : ""}
      </div></div>
    </section>

    ${resDel.length ? `<section>
      <h2><span class="mono">03</span>Research fra nettsøk</h2>
      <p class="small">Arros har søkt på nettet om ${resDel.map(([, t]) => t.toLowerCase()).join(", ")}. Kontroller opplysningene mot kildene.</p>
      <div class="two-col">${resDel.map(([k, t]) => `<div class="panel"><div class="panel-body"><h3>${t}</h3>${resText(res[k].tekst)}
        ${res[k].kilder?.length ? `<p class="small" style="margin-top:0.6rem">Kilder: ${res[k].kilder.filter((c) => /^https?:\/\//i.test(c.url || "")).map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener nofollow">${esc(c.title || c.url)}</a>`).join(" · ")}</p>` : ""}
      </div></div>`).join("")}</div>
    </section>` : ""}

    <section>
      <h2><span class="mono">04</span>Risikomatrise</h2>
      <div class="matrices">
        <div class="panel"><div class="panel-head"><span>Uten tiltak</span><span class="small">${before.rød} røde · ${before.gul} gule · ${before.grønn} grønne</span></div><div class="panel-body">${matrix(hs, false)}</div></div>
        <div class="panel"><div class="panel-head"><span>Etter tiltak (restrisiko)</span><span class="small">${after.rød} røde · ${after.gul} gule · ${after.grønn} grønne</span></div><div class="panel-body">${matrix(hs, true)}</div></div>
      </div>
    </section>

    <section>
      <h2><span class="mono">05</span>Uønskede hendelser uten tiltak</h2>
      <p class="small">Iboende risiko før tiltak. S = sannsynlighet, K = konsekvens, R = risiko (S × K).</p>
      <div class="table-wrap"><table class="rt">
        <thead><tr><th>Nr</th><th>Hendelse</th><th>Årsak</th><th>Fase / område</th><th>S</th><th>K</th><th>R</th></tr></thead>
        <tbody>${rowsA}</tbody></table></div>
    </section>

    <section>
      <h2><span class="mono">06</span>Tiltak og restrisiko</h2>
      <p class="small"><strong>Risikoreduserende tiltak</strong> er forebyggende og senker sannsynligheten. <strong>Konsekvensreduserende tiltak</strong> er skadebegrensende og senker konsekvensen hvis hendelsen likevel skjer.</p>
      <div class="table-wrap"><table class="rt">
        <thead><tr><th>Nr</th><th>Hendelse</th><th>Risikoreduserende</th><th>Konsekvensreduserende</th><th>Før</th><th>Etter</th><th>Kommentar</th></tr></thead>
        <tbody>${rowsB}</tbody></table></div>
    </section>

    <section>
      <h2><span class="mono">07</span>Beredskap</h2>
      <p class="small">Bygger på DSB kap. 20 «Beredskap for alvorlige hendelser».</p>
      ${roller ? `<div class="table-wrap" style="margin-bottom:1rem"><table class="rt"><thead><tr><th>Rolle</th><th>Oppgave</th></tr></thead><tbody>${roller}</tbody></table></div>` : ""}
      <div class="two-col">
        <div class="panel"><div class="panel-body"><h3>Varsling</h3><p class="small">Nødnumre: 110 brann · 112 politi · 113 ambulanse/AMK</p>${list(b.varsling)}</div></div>
        <div class="panel"><div class="panel-body"><h3>Evakuering</h3>${list(b.evakuering)}</div></div>
        <div class="panel"><div class="panel-body"><h3>Brann</h3>${list(b.brann)}</div></div>
        <div class="panel"><div class="panel-body"><h3>Sanitet og helse</h3>${list(b.sanitet)}</div></div>
      </div>
      <div class="panel" style="margin-top:1rem"><div class="panel-body"><h3>Kommunikasjon, media og pårørende</h3>${list(b.kommunikasjon)}</div></div>
    </section>

    <section>
      <h2><span class="mono">08</span>Handlingsplan</h2>
      <p class="small">Fyll inn ansvarlig, frist og status for hvert tiltak (DSB 2.1.10).</p>
      <div class="table-wrap"><table class="rt">
        <thead><tr><th>Hendelse</th><th>Tiltak</th><th>Type</th><th>Ansvarlig</th><th>Frist</th><th>Status</th></tr></thead>
        <tbody>${rowsC}</tbody></table></div>
    </section>

    <section>
      <h2><span class="mono">09</span>Forutsetninger, avgrensninger og neste steg</h2>
      <div class="two-col">
        <div class="panel"><div class="panel-body"><h3>Forutsetninger</h3>${list(r.forutsetninger)}</div></div>
        <div class="panel"><div class="panel-body"><h3>Avgrensninger</h3>${list(r.avgrensninger)}</div></div>
      </div>
      <div class="panel" style="margin-top:1rem"><div class="panel-body"><h3>Neste steg</h3>${list(r.neste_steg)}</div></div>
    </section>

    <section>
      <h2><span class="mono">10</span>Metode og kilder</h2>
      <div class="panel"><div class="panel-body">
        <p>Analysen følger metodikken i DSBs <em>Veileder for sikkerhet ved store arrangementer</em> (Direktoratet for samfunnssikkerhet og beredskap, 2017), kap. 2 «Risikovurdering og sikkerhetsplanlegging». Hendelsene er først vurdert uten tiltak. Deretter er tiltak delt i risikoreduserende og konsekvensreduserende, og restrisiko er vurdert.</p>
        <div class="two-col">
          <div><h3>Sannsynlighet (S)</h3><ol style="padding-left:1.2rem">${S_NAVN.slice(1).map((n) => `<li>${n}</li>`).join("")}</ol></div>
          <div><h3>Konsekvens (K)</h3><ol style="padding-left:1.2rem">${K_NAVN.slice(1).map((n) => `<li>${n}</li>`).join("")}</ol></div>
        </div>
        <p class="small">Risiko = S × K. Grønn 1–4: overvåkes. Gul 5–10: skal håndteres. Rød 12–25: skal elimineres eller reduseres, normalt ikke akseptabelt.</p>
        <p class="small">Kilde: <a href="https://www.dsb.no/siteassets/rapporter-og-publikasjoner/veileder/veileder-for-sikkerhet-ved-store-arrangementer.pdf" target="_blank" rel="noopener">DSB – Veileder for sikkerhet ved store arrangementer (PDF)</a></p>
        <p class="small mono">Generert ${esc(generert)} · Mal ${esc(row.template_version)} · Modell ${esc(row.model)}</p>
      </div></div>
    </section>`;
  }

  window.RosRender = { report };
})();
