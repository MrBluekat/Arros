// Gjør om en lagret ROS-analyse til HTML. Brukes av ros.html (og senere eksempelanalysen).
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S_NAVN = ["", "Usannsynlig", "Lite sannsynlig", "Mindre sannsynlig", "Sannsynlig", "Svært sannsynlig"];
  const K_NAVN = ["", "Ufarlig", "En viss fare", "Farlig", "Kritisk", "Katastrofalt"];
  const sone = (s, k) => (s * k >= 12 ? "rød" : s * k >= 5 ? "gul" : "grønn");
  const tag = (s, k) => `<span class="rtag z-${sone(s, k)}" title="S${s} × K${k}">${s * k}</span>`;
  const list = (xs) => (xs?.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="muted">–</p>');
  const dato = (d) => (d ? new Date(d + (d.length === 10 ? "T12:00" : "")).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" }) : "");
  // DSB-henvisninger i tiltakene merkes med .dsb, så de kan tas ut av eksporten.
  const DSB_RE = /(?:,?\s*\(?(?:jf\.|se)(?=\s+DSB))?\s*\(?\bDSB(?:-veilederen)?,?\s+kap(?:ittel|\.)\s*\d+(?:\s*(?:,|og|–|-)\s*\d+)*\)?/g;
  const merkDsb = (tekst) => esc(tekst).replace(DSB_RE, (m) => `<span class="dsb dsb-inline">${m}</span>`);
  const tiltakList = (xs) => (xs?.length
    ? `<ul>${xs.map((t) => `<li>${merkDsb(t.tiltak)}${t.dsb ? ` <span class="dsb">${esc(t.dsb)}</span>` : ""}</li>`).join("")}</ul>`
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

  // Tall i sammendraget (skrevet av AI-en da analysen ble laget) som ikke lenger stemmer med hendelsene,
  // f.eks. etter at kunden har endret S og K, slettet eller lagt til hendelser. Samme sjekk som i kvalitetssjekken på serveren.
  const TALLORD = { ingen: 0, null: 0, én: 1, en: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10 };
  function sammendragAvvik(tekst, hs, before, after) {
    if (!tekst || !hs.length) return false;
    const tall = (x) => (/^\d+$/.test(x) ? Number(x) : TALLORD[x.toLowerCase()]);
    const soner = new Set([before.rød, before.gul, before.grønn, after.rød, after.gul, after.grønn]);
    const reSone = /\b(\d+|ingen|null|én|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti)\s+(?:hendelser?\s+)?(?:er\s+|ligger\s+)?(?:i\s+)?(rød|røde|gul|gule|grønn|grønne)\b/gi;
    for (const m of tekst.matchAll(reSone)) { const n = tall(m[1]); if (n !== undefined && !soner.has(n)) return true; }
    for (const m of tekst.matchAll(/\b(\d+)\s+(?:uønskede\s+)?hendelser\b/gi)) { const n = Number(m[1]); if (n !== hs.length && !soner.has(n)) return true; }
    return false;
  }

  // Stedsprofil fra «Mine steder» (kopiert inn i analysen). Samme felt og rekkefølge som js/steder.js.
  const STED_FELT = [["omrader", "Områder på stedet"], ["kapasitet", "Godkjent kapasitet per oppsett"], ["innganger", "Innganger, utganger og rømningsveier"],
    ["nodetater", "Adkomst for nødetatene"], ["tekniske", "Brannanlegg og tekniske anlegg"], ["ordninger", "Faste ordninger på stedet"],
    ["utfordringer", "Kjente utfordringer og tidligere hendelser"], ["annet", "Annet om stedet"]];
  function stedRader(sp) {
    if (!sp) return [];
    return [["Vanligvis", sp.miljo], ...STED_FELT.map(([id, navn]) => [navn, sp.felter?.[id]])].filter(([, v]) => v);
  }

  function byCategory(hs) {
    const groups = new Map();
    hs.forEach((h) => { if (!groups.has(h.kategori)) groups.set(h.kategori, []); groups.get(h.kategori).push(h); });
    return groups;
  }

  const NAVN = {
    alder: "Alder", kjonnsfordeling: "Kjønnsfordeling", gruppestorrelse: "Gruppestørrelse", fysikk: "Fysikk",
    situasjon: "Situasjon", oppforsel: "Oppførsel", vold: "Grad av vold", lovloshet: "Grad av lovløshet",
    rusmidler: "Rusmidler", berusningsgrad: "Berusningsgrad", ventede_hendelser: "Ventede hendelser",
    risiko_personskade: "Risiko for personskade", risiko_materiell_skade: "Risiko for materiell skade",
    generell_risiko: "Generell risiko", saerskilte_behov: "Særskilte behov / tiltak",
    erfaring_tidligere: "Erfaring fra tidligere opptredener", punktlighet: "Punktlighet",
    oppfordringer_til_publikum: "Oppfordringer til publikum", tidligere_ulykker: "Tidligere ulykker",
    budskap: "Kunstnerisk / politisk budskap", radikalitet: "Radikalitet", ut_i_publikum: "Går ut i publikum",
    publikum_pa_scenen: "Publikum på scenen", spesialeffekter: "Spesialeffekter", pyroteknikk: "Pyroteknikk",
    samarbeidsvillighet: "Samarbeidsvillighet om sikkerhet", eget_sikkerhetspersonale: "Eget sikkerhetspersonale",
    supportermiljo: "Supportermiljø", grupperinger: "Kjente grupperinger", pyro: "Bluss og pyro", rivalisering: "Rivalisering",
    tidligere_hendelser: "Tidligere hendelser", sikkerhetsapparat: "Eget sikkerhetsapparat / supporterkontakt", voldsniva: "Voldsnivå",
    antall: "Antall", alder_og_niva: "Alder og nivå", barn: "Barn blant utøverne", kjente_navn: "Kjente navn",
    fysisk_belastning: "Fysisk belastning", egen_sanitet: "Egen sanitet for utøverne",
  };
  const kv = (obj, skip = []) => `<dl class="kv">${Object.entries(obj || {}).filter(([k, v]) => !skip.includes(k) && v)
    .map(([k, v]) => `<dt>${esc(NAVN[k] || k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;

  // Faktor A for arrangementer som ikke er musikk: vis publikumsatferden, med DSB-valget i parentes.
  const A_TEKST = { klassisk: "Rolig publikum", pop_rock: "Engasjert, stående publikum", dans: "Svært aktivt publikum", festival: "Folkefest over lang tid", bal_fyrverkeri: "Bål og fyrverkeri" };
  const A_ID = { "Klassisk musikk": "klassisk", "Pop-/rockekonsert": "pop_rock", "Dansetilstelning": "dans", "Musikkfestival": "festival", "Bål og fyrverkeri": "bal_fyrverkeri" };
  function faktorTekst(l, arrtype) {
    if (l.faktor !== "A" || !arrtype || arrtype === "Musikkarrangement") return l.valg;
    const t = A_TEKST[l.id || A_ID[l.valg]];
    return t && t !== l.valg ? `${t} (DSB: ${l.valg})` : l.valg;
  }
  function sanitetHtml(san, arrtype) {
    if (!san || san.total === undefined) return "";
    const a = san.anbefaling || {};
    const v = san.kundevalg;
    const valgTxt = !v ? "" : v.valg === "anbefalt" ? "Arrangøren legger veilederens anbefaling til grunn."
      : `Arrangøren planlegger <strong>${v.valg === "faerre" ? "færre" : "flere"}</strong> enn anbefalt: ${v.ambulanser !== undefined
        ? `<strong>${esc(v.ambulanser)}</strong> ambulanser, <strong>${esc(v.forstehjelpere)}</strong> førstehjelpere, <strong>${esc(v.leger)}</strong> leger og <strong>${esc(v.sykepleiere)}</strong> sykepleiere`
        : `<strong>${esc(v.antall)}</strong> sanitetspersonell`}. Begrunnelse: ${esc(v.begrunnelse)}`;
    return `<div class="panel" style="margin-bottom:1rem"><div class="panel-head"><span>Anbefalt bemanning</span><span class="mono">${san.total} poeng</span></div>
      <div class="panel-body">
        <div class="sanitet-tall" style="margin-top:0">
          <div><span class="num">${esc(a.forstehjelpere)}</span><span>førstehjelpere / sanitet</span></div>
          <div><span class="num">${esc(a.ambulanser)}</span><span>ambulanser</span></div>
          <div><span class="num">${esc(a.leger)}</span><span>leger</span></div>
          <div><span class="num">${esc(a.sykepleiere)}</span><span>sykepleiere</span></div>
        </div>
        ${valgTxt ? `<p style="margin-top:0.7rem">${valgTxt}</p>` : ""}
          ${(SAN_M => SAN_M.length ? `<ul class="small sanitet-merk">${SAN_M.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "")(san.merknader || [])}
        <div class="table-wrap" style="margin-top:0.7rem"><table class="rt"><thead><tr><th></th><th>Faktor</th><th>Vurdering</th><th>Poeng</th></tr></thead><tbody>
          ${(san.linjer || []).map((l) => `<tr><td class="n">${esc(l.faktor)}</td><td>${esc(l.navn)}</td><td>${esc(faktorTekst(l, arrtype))}<div class="small">${esc(l.begrunnelse)}</div>${l.faktor === "A" && arrtype && arrtype !== "Musikkarrangement" ? `<div class="small"><em>DSB-tabellen har bare musikk- og festivaltyper under faktor A. Typen er derfor valgt ut fra publikumsatferd og risiko, og poengene følger DSB-valget i parentes.</em></div>` : ""}</td><td class="n">${l.poeng}</td></tr>`).join("")}
        </tbody></table></div>
      </div></div>`;
  }

  // Egen sanitetsvurdering for deltakerne (løp, ritt og renn). Ikke en DSB-beregning.
  const DS_MERKNAD = "Dette er en faglig vurdering, ikke en beregning. Den endelige saniteten for deltakerne må ta hensyn til terreng, vær, bebyggelse og avstand til vei langs hele traseen, og den skal samordnes med politiet og helsetjenesten (AMK og kommunen) før arrangementet.";
  function deltakerSanitetHtml(ds, opts = {}) {
    if (!ds) return "";
    return `<div class="panel" style="margin-bottom:1rem"><div class="panel-head"><span>Sanitet for deltakerne</span><span class="small">Egen vurdering ${redKnapp(opts, "deltakersanitet")}</span></div>
      <div class="panel-body">
        ${ds.grunnlag ? `<p class="small" style="margin-top:0">${esc(ds.grunnlag)}</p>` : ""}
        <div class="sanitet-tall">
          <div><span class="num">${esc(ds.forstehjelpere)}</span><span>førstehjelpere / sanitet</span></div>
          <div><span class="num">${esc(ds.ambulanser)}</span><span>ambulanser</span></div>
          <div><span class="num">${esc(ds.leger)}</span><span>leger</span></div>
          <div><span class="num">${esc(ds.sykepleiere)}</span><span>sykepleiere</span></div>
        </div>
        ${ds.poster?.length ? `<div class="table-wrap" style="margin-top:0.7rem"><table class="rt"><thead><tr><th>Post</th><th>Bemanning</th><th>Utstyr</th></tr></thead><tbody>
          ${ds.poster.map((x) => `<tr><td>${esc(x.sted)}</td><td>${esc(x.bemanning)}</td><td>${esc(x.utstyr)}</td></tr>`).join("")}</tbody></table></div>` : ""}
        ${ds.begrunnelse ? `<p class="small" style="margin-top:0.7rem">${esc(ds.begrunnelse)}</p>` : ""}
        <p class="small" style="margin-top:0.7rem"><strong>${esc(DS_MERKNAD)}</strong></p>
        ${(kv => !kv ? "" : `<p style="margin-top:0.7rem">${kv.valg === "anbefalt" ? "Arrangøren legger anbefalingen til grunn."
          : `Arrangøren planlegger <strong>${kv.valg === "faerre" ? "færre" : "flere"}</strong> enn anbefalt: <strong>${esc(kv.forstehjelpere)}</strong> førstehjelpere, ` +
            `<strong>${esc(kv.sykepleiere)}</strong> sykepleiere, <strong>${esc(kv.leger)}</strong> leger og <strong>${esc(kv.ambulanser)}</strong> ambulanser. ` +
            `Begrunnelse: ${esc(kv.begrunnelse)}`}</p>`)(ds.kundevalg)}
      </div></div>`;
  }

  const redKnapp = (opts, felt, indeks) => (opts.editable
    ? `<button type="button" class="btn-rediger no-print" data-tekst="${felt}"${indeks !== undefined ? ` data-indeks="${indeks}"` : ""}>Rediger</button>` : "");
  const tittel = (t, knapp) => `<div class="panel-tittel"><h3>${t}</h3>${knapp}</div>`;

  // «De største risikoene». Nye analyser (storste_auto): høyest restrisiko, ved likhet høyest konsekvens etter tiltak,
  // så høyest risiko før tiltak – regnet ut fra hendelsene slik de står nå. Ellers listen som er lagret (eldre analyser og kundens eget valg).
  function storsteRisikoer(r) {
    const hs = r?.hendelser || [];
    if (r?.storste_auto) return [...hs].sort((a, b) => (b.risiko_etter ?? 0) - (a.risiko_etter ?? 0) || (b.k_etter ?? 0) - (a.k_etter ?? 0) ||
      (b.risiko ?? 0) - (a.risiko ?? 0) || a.nr - b.nr).slice(0, 5);
    return (r?.storste_risikoer || []).map((n) => hs.find((h) => h.nr === n)).filter(Boolean);
  }

  // Merke på hendelser som er lagt til eller vurdert på nytt i en oppdatering (vises bare på skjerm).
  const kortDato = (t) => new Date(t).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
  const oppdMerke = (h) => h.kilde === "oppdatering" ? ` <span class="op-merke ny no-print" title="Lagt til i oppdateringen ${esc(kortDato(h.lagt_til))}">Ny</span>`
    : h.oppdatert_research ? ` <span class="op-merke no-print" title="Vurdert på nytt i oppdateringen ${esc(kortDato(h.oppdatert_research))}">Oppdatert</span>` : "";
  // «8 → 12» for risiko før og etter tiltak, ut fra lagrede S og K (f = før oppdateringen, n = nå).
  function risikoEndring(r) {
    if (!r) return "";
    const [fs, fk, fse, fke] = r.f, [ns, nk, nse, nke] = r.n;
    return `uten tiltak ${fs * fk} → ${ns * nk}, etter tiltak ${fse * fke} → ${nse * nke}`;
  }

  // Én oppdatering (result.oppdateringer[i]) som panel i rapporten.
  function oppdateringPanel(o, hs, resText) {
    const dato = new Date(o.tidspunkt).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" });
    const navn = (nr) => hs.find((h) => h.nr === nr)?.hendelse || "";
    const kilder = (xs) => (xs || []).filter((c) => /^https?:\/\//i.test(c.url || ""));
    const kildeliste = (xs) => kilder(xs).length ? `<details class="klapp" data-print-apen style="margin-top:0.4rem"><summary class="small">Kilder (${kilder(xs).length})</summary>
      <ul class="small kildeliste">${kilder(xs).map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener nofollow">${esc(c.title || c.url)}</a></li>`).join("")}</ul></details>` : "";
    return `<div class="panel oppdatering"><div class="panel-body">
      <h3>Oppdatert ${esc(dato)}${typeof o.dager_til === "number" && o.dager_til >= 0 ? ` <span class="small muted">(${o.dager_til} dager før arrangementet)</span>` : ""}</h3>
      ${o.oppsummering ? `<p>${esc(o.oppsummering)}</p>` : ""}
      ${o.artister && (o.artister.lagt_til.length || o.artister.fjernet.length) ? `<p class="small">${o.artister.lagt_til.length ? `<strong>Artister lagt til:</strong> ${esc(o.artister.lagt_til.join(", "))}. ` : ""}${o.artister.fjernet.length ? `<strong>Artister fjernet:</strong> ${esc(o.artister.fjernet.join(", "))}.` : ""}</p>` : ""}
      ${(o.endret || []).length ? `<p class="small" style="margin-bottom:0.2rem"><strong>Vurdert på nytt:</strong></p><ul class="small">${o.endret.map((n) => `<li><a href="#tiltak-${n}">${n}. ${esc(navn(n))}</a>${o.risiko?.[n] ? ` <span class="muted">(${esc(risikoEndring(o.risiko[n]))})</span>` : ""}${o.hvorfor?.[n] ? ` – ${esc(o.hvorfor[n])}` : ""}</li>`).join("")}</ul>` : '<p class="small">Ingen hendelser ble endret.</p>'}
      ${(o.lagt_til || []).length ? `<p class="small" style="margin-bottom:0.2rem"><strong>Nye hendelser:</strong></p><ul class="small">${o.lagt_til.map((n) => { const h = hs.find((x) => x.nr === n); return `<li><a href="#tiltak-${n}">${n}. ${esc(navn(n))}</a>${h ? ` <span class="muted">(uten tiltak ${h.s * h.k}, etter tiltak ${h.s_etter * h.k_etter})</span>` : ""}</li>`; }).join("")}</ul>` : ""}
      <details class="klapp" data-print-apen><summary class="small">Funn fra research</summary>
        ${resText(o.funn?.tekst || "")}${kildeliste(o.funn?.kilder)}
        ${o.artister?.tekst ? `<p class="small" style="margin-top:0.6rem"><strong>Nye artister</strong></p>${resText(o.artister.tekst)}${kildeliste(o.artister.kilder)}` : ""}
        ${o.varsel ? `<p class="small" style="margin-top:0.6rem;white-space:pre-line">${esc(o.varsel)}</p>` : ""}
      </details>
    </div></div>`;
  }

  function report(row, opts = {}) {
    const e = row.event || {};
    const r = row.result || {};
    const hs = r.hendelser || [];
    const before = counts(hs, false), after = counts(hs, true);
    const storste = storsteRisikoer(r);
    const typeTxt = e.arrtype ? (e.arrtype === "Musikkarrangement" ? "Musikkarrangement" : e.arrtype === "Idrettsarrangement" ? `Idrett: ${e.idrett?.undertype_navn || ""}` : e.arrtype === "Løp, ritt og renn" ? `Løp: ${e.lop?.undertype_navn || ""}` : e.arrtype === "Byfest, messe og marked" ? e.bmm?.undertype_navn || "Byfest, messe og marked" : e.annen_type || "Arrangement") : e.type;
    const stedTxt = e.adresse?.tekst || e.sted || "";
    const res = row.research || {};
    const resDel = [["arrangement", e.arrtype === "Musikkarrangement" ? "Artister og publikum" : e.arrtype === "Idrettsarrangement" ? "Idretten og deltakerne" : e.arrtype === "Løp, ritt og renn" ? "Løpet og deltakerne" : e.arrtype === "Byfest, messe og marked" ? "Arrangementet og publikum" : "Arrangementstypen"], ["lokasjon", "Stedet"], ["dato", "Dato, årstid og vær"], ["samtidig", "Samtidige hendelser"]]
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
    const rowsB = hs.map((h) => `<tr id="tiltak-${h.nr}" data-nr="${h.nr}" data-re="${h.risiko_etter ?? (h.s_etter * h.k_etter)}" data-rf="${h.risiko ?? (h.s * h.k)}">
      <td class="n">${h.nr}</td><td><strong>${esc(h.hendelse)}</strong>${oppdMerke(h)}<div class="small">${esc(h.fase)}${h.omrade ? " · " + esc(h.omrade) : ""}</div>
        ${opts.editable ? `<button type="button" class="btn-rediger no-print" data-rediger="${h.nr}">Rediger</button>` : ""}</td>
      <td>${tiltakList(h.risikoreduserende)}</td><td>${tiltakList(h.konsekvensreduserende)}</td>
      <td>${tag(h.s, h.k)}</td><td>${tag(h.s_etter, h.k_etter)}<div class="small mono">S${h.s_etter}×K${h.k_etter}</div></td>
      <td class="small">${esc(h.kommentar)}</td></tr>`).join("");

    const antallTiltak = hs.reduce((n, h) => n + (h.risikoreduserende || []).length + (h.konsekvensreduserende || []).length, 0);
    const generert = r.generert ? new Date(r.generert).toLocaleString("nb-NO", { dateStyle: "long", timeStyle: "short" }) : "";

    let n = 0;
    const nr = () => String(++n).padStart(2, "0");
    return `
    <div class="report-head">
      <div>
        <div class="small mono">ROS-ANALYSE</div>
        <h1>${esc(row.title)}</h1>
        <div class="small">${esc(typeTxt)} · ${esc(stedTxt)} · ${esc(periode)}</div>
      </div>
      <div class="row no-print">
        <button type="button" class="ghost" id="btn-oppdater" title="Ny research før arrangementet">Oppdater analysen</button>
        <button type="button" class="ghost" id="btn-engelsk" title="Ett A4-ark på engelsk">Engelsk sammendrag</button>
        <button type="button" class="primary" id="btn-eksport">Eksporter ROS-analyse</button>
      </div>
    </div>

    <div class="panel disclaimer no-print" style="margin-bottom:1.2rem">
      <div class="disclaimer-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg></div>
      <div><p style="margin:0"><strong>Til deg som arrangør (vises ikke ved utskrift):</strong> Alle vurderinger av sannsynlighet, konsekvens og tiltak må gjennomgås, justeres og godkjennes av personer med kjennskap til arrangementet og stedet. Ukjente arrangementssteder bør alltid befares. Analysen kan ikke brukes ukritisk, og ansvaret for sikkerheten ligger hos arrangøren.</p></div>
    </div>

    <section>
      <h2 class="h2-med-knapp"><span><span class="mono">${nr()}</span>Arrangementet</span>${redKnapp(opts, "arrangement")}</h2>
      <div class="facts">
        ${e.ansvarlig_selskap ? `<div class="panel fact"><span class="small">Ansvarlig selskap</span><strong>${esc(e.ansvarlig_selskap)}</strong></div>` : ""}
        ${e.ansvarlig_person ? `<div class="panel fact"><span class="small">Ansvarlig person</span><strong>${esc(e.ansvarlig_person)}</strong></div>` : ""}
        <div class="panel fact"><span class="small">Type</span><strong>${esc(typeTxt)}</strong></div>
        <div class="panel fact"><span class="small">Dato</span><strong>${esc(periode)}</strong></div>
        <div class="panel fact"><span class="small">Sted</span><strong>${esc(stedTxt)}</strong>${e.omrade ? `<div class="small">${esc(e.omrade)}</div>` : ""}${e.adresse?.kommune ? `<div class="small">${esc(e.adresse.kommune)} kommune</div>` : ""}</div>
        <div class="panel fact"><span class="small">Publikum (maks samtidig)</span><strong>${Number(e.publikum || 0).toLocaleString("nb-NO")}</strong></div>
        <div class="panel fact"><span class="small">Miljø</span><strong>${esc(e.miljo)}</strong></div>
        ${e.malgruppe ? `<div class="panel fact"><span class="small">Målgruppe</span><strong>${esc(e.malgruppe)}</strong></div>` : ""}
        ${e.aldersgrense ? `<div class="panel fact"><span class="small">Aldersgrense</span><strong>${esc(e.aldersgrense)}</strong></div>` : ""}
        ${e.alkohol ? `<div class="panel fact"><span class="small">Alkoholservering</span><strong>${esc(e.alkohol)}</strong></div>` : ""}
        ${e.befaring ? `<div class="panel fact"><span class="small">Befaring</span><strong>${esc(e.befaring)}</strong></div>` : ""}
      </div>
      ${e.artister?.length ? `<p class="small" style="margin-top:0.7rem">Artister: ${e.artister.map(esc).join(" · ")}</p>` : ""}
      ${(sp => sp ? `<div class="facts" style="margin-top:0.6rem">${[[e.lop ? "Løpet" : e.bmm ? "Arrangementet" : "Idrett eller gren", sp.gren],
        [e.lop ? "Deltakere" : e.bmm ? "Boder, stands eller utstillere" : "Utøvere / deltakere", e.bmm && !sp.utovere ? "" : Number(sp.utovere || 0).toLocaleString("nb-NO")],
        [e.bmm ? "Inngang" : "Nivå", sp.niva], ["Program", sp.program], ...(sp.ekstra || []).map((f) => [f.navn, f.verdi])].filter(([, v]) => v)
        .map(([k, v]) => `<div class="panel fact"><span class="small">${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("")}</div>` : "")(e.idrett || e.lop || e.bmm)}
      ${(rader => rader.length ? `<div class="panel stedsprofil" style="margin-top:0.7rem"><div class="panel-head"><span>Stedsprofil: ${esc(e.sted_profil.navn)}</span><span class="small">Lagret av arrangøren</span></div>
        <div class="panel-body"><dl class="kv">${rader.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div></div>` : "")(stedRader(e.sted_profil))}
      ${r.omrader?.length ? `<details class="klapp no-print" style="margin-top:0.7rem"><summary class="small">Områder i analysen (${r.omrader.length})</summary><p class="small">${r.omrader.map(esc).join(" · ")}</p></details>` : ""}
    </section>

    <section>
      <h2 class="h2-med-knapp"><span><span class="mono">${nr()}</span>Sammendrag</span>${redKnapp(opts, "sammendrag")}</h2>
      <div class="panel"><div class="panel-body">
        ${opts.editable && sammendragAvvik(r.sammendrag, hs, before, after) ? `<div class="notice no-print sammendrag-avvik">Tallene i sammendraget stemmer ikke lenger med hendelsene. Nå er det ${hs.length} hendelser: ${before.rød} røde, ${before.gul} gule og ${before.grønn} grønne uten tiltak, og ${after.rød} røde, ${after.gul} gule og ${after.grønn} grønne etter tiltak. Sjekk teksten og forslaget til akseptert risikonivå, og rediger dem om nødvendig.</div>` : ""}
        <p>${esc(r.sammendrag)}</p>
        <div class="stat-row">
          <div class="panel stat"><span class="small">Uønskede hendelser</span><div class="num">${hs.length}</div></div>
          <div class="panel stat"><span class="small">Røde uten tiltak</span><div class="num" style="color:var(--danger)">${before.rød}</div></div>
          <div class="panel stat"><span class="small">Røde etter tiltak</span><div class="num" style="color:var(--danger)">${after.rød}</div></div>
          <div class="panel stat"><span class="small">Tiltak iverksatt</span><div class="num">${antallTiltak}</div></div>
        </div>
        <h3>Forslag til akseptert risikonivå <span class="small">(<span class="dsb-ref">DSB 2.1.2 – </span>må fastsettes av arrangementsledelsen)</span></h3>
        <p>${esc(r.akseptert_risikoniva)}</p>
        ${storste.length ? `<h3>De største risikoene</h3><ul>${storste.map((h) => `<li>${tag(h.s, h.k)} <strong>${h.nr}. ${esc(h.hendelse)}</strong> → etter tiltak ${tag(h.s_etter, h.k_etter)}</li>`).join("")}</ul>` : ""}
      </div></div>
    </section>


    <section>
      <h2><span class="mono">${nr()}</span>Metode og kilder</h2>
      <div class="panel"><div class="panel-body">
        <p>Analysen følger metodikken i DSBs <em>Veileder for sikkerhet ved store arrangementer</em> (Direktoratet for samfunnssikkerhet og beredskap, 2017), kap. 2 «Risikovurdering og sikkerhetsplanlegging». Hendelsene er først vurdert uten tiltak. Deretter er tiltak delt i risikoreduserende og konsekvensreduserende, og restrisiko er vurdert.</p>
        <p>Kunstig intelligens (AI) er brukt til å hente inn data og gjøre research, blant annet om ${e.arrtype === "Musikkarrangement" ? "artistene" : e.arrtype === "Idrettsarrangement" ? "idretten og deltakerne" : e.arrtype === "Løp, ritt og renn" ? "løpet, traseen og deltakerne" : e.arrtype === "Byfest, messe og marked" ? "arrangementet og publikum" : "arrangementstypen"}, arrangementsstedet og datoen, og til å sette opp forslag til uønskede hendelser, vurderinger og tiltak. Alle vurderinger av sannsynlighet, konsekvens, tiltak og restrisiko er gjennomlest og vedtatt av mennesker.</p>
        <div class="two-col">
          <div><h3>Sannsynlighet (S)</h3><ol style="padding-left:1.2rem">${S_NAVN.slice(1).map((n) => `<li>${n}</li>`).join("")}</ol></div>
          <div><h3>Konsekvens (K)</h3><ol style="padding-left:1.2rem">${K_NAVN.slice(1).map((n) => `<li>${n}</li>`).join("")}</ol></div>
        </div>
        <p class="small">Risiko = S × K. Grønn 1–4: overvåkes. Gul 5–10: skal håndteres. Rød 12–25: skal elimineres eller reduseres, normalt ikke akseptabelt.</p>
        <p class="small">Kilde: <a href="https://www.dsb.no/siteassets/rapporter-og-publikasjoner/veileder/veileder-for-sikkerhet-ved-store-arrangementer.pdf" target="_blank" rel="noopener">DSB – Veileder for sikkerhet ved store arrangementer (PDF)</a></p>
        <p class="small mono">Generert ${esc(generert)} · Mal ${esc(row.template_version)}</p>
      </div></div>
    </section>

    ${resDel.length ? `<section>
      <h2><span class="mono">${nr()}</span>Research fra nettsøk</h2>
      <p class="small">Det er søkt på nettet om ${resDel.map(([, t]) => t.toLowerCase()).join(", ")}. Kontroller opplysningene mot kildene.</p>
      <div class="two-col">${resDel.map(([k, t]) => {
        const kilder = (res[k].kilder || []).filter((c) => /^https?:\/\//i.test(c.url || ""));
        return `<div class="panel"><div class="panel-body">${tittel(t, redKnapp(opts, "research." + k))}${resText(res[k].tekst)}
        ${kilder.length ? `<details class="klapp" data-print-apen style="margin-top:0.6rem"><summary class="small">Kilder (${kilder.length})</summary>
          <ul class="small kildeliste">${kilder.map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener nofollow">${esc(c.title || c.url)}</a></li>`).join("")}</ul></details>` : ""}
      </div></div>`;
      }).join("")}</div>
    </section>` : ""}

    ${(r.oppdateringer || []).length ? `<section>
      <h2><span class="mono">${nr()}</span>Oppdateringer</h2>
      <p class="small">Analysen er oppdatert med ny research etter at den ble laget. Hendelser som ble påvirket, er vurdert på nytt.</p>
      ${(r.oppdateringer || []).slice().reverse().map((o) => oppdateringPanel(o, hs, resText)).join("")}
    </section>` : ""}

    ${row.profiler?.publikumsprofil && Object.keys(row.profiler.publikumsprofil).length ? `<section>
      <h2><span class="mono">${nr()}</span>${e.arrtype === "Idrettsarrangement" || e.arrtype === "Løp, ritt og renn" ? "Publikums- og deltakerprofil" : e.arrtype === "Byfest, messe og marked" ? "Publikumsprofil" : "Publikums- og artistprofil"}</h2>
      <p class="small">${e.arrtype === "Løp, ritt og renn" ? "Publikumsprofilen er etter DSB-veilederen, vedlegg 3. Deltakerprofilen er laget for løpet." : e.arrtype === "Idrettsarrangement" ? "Publikumsprofilen er etter DSB-veilederen, vedlegg 3. Lag- og deltakerprofilene er laget for idrettsarrangementet." : e.arrtype === "Byfest, messe og marked" ? "Etter DSB-veilederen, vedlegg 3." : "Etter DSB-veilederen, vedlegg 3 (publikumsprofil) og vedlegg 4 (artistprofil)."}</p>
      <div class="two-col">
        <div class="panel"><div class="panel-body">${tittel("Publikumsprofil", redKnapp(opts, "publikumsprofil"))}${kv(row.profiler.publikumsprofil)}</div></div>
        ${(row.profiler.artistprofiler || []).map((a, i) => `<div class="panel"><div class="panel-body">${tittel(`Artistprofil: ${esc(a.artist)}`, redKnapp(opts, "artistprofil", i))}${kv(a, ["artist"])}</div></div>`).join("")}
        ${(row.profiler.lagprofiler || []).map((a, i) => `<div class="panel"><div class="panel-body">${tittel(`Lag- og supporterprofil: ${esc(a.navn)}`, redKnapp(opts, "lagprofil", i))}${kv(a, ["navn"])}</div></div>`).join("")}
        ${(row.profiler.deltakerprofiler || []).map((a, i) => `<div class="panel"><div class="panel-body">${tittel(`Deltakerprofil: ${esc(a.navn)}`, redKnapp(opts, "deltakerprofil", i))}${kv(a, ["navn"])}</div></div>`).join("")}
      </div>
    </section>` : ""}

    <section>
      <h2><span class="mono">${nr()}</span>Risikomatrise</h2>
      <div class="matrices">
        <div class="panel"><div class="panel-head"><span>Uten tiltak</span><span class="small">${before.rød} røde · ${before.gul} gule · ${before.grønn} grønne</span></div><div class="panel-body">${matrix(hs, false)}</div></div>
        <div class="panel"><div class="panel-head"><span>Etter tiltak (restrisiko)</span><span class="small">${after.rød} røde · ${after.gul} gule · ${after.grønn} grønne</span></div><div class="panel-body">${matrix(hs, true)}</div></div>
      </div>
    </section>

    <section class="no-print">
      <details class="uten-tiltak">
        <summary class="btn">Vis vurderingen av hendelsene uten tiltak (${hs.length})</summary>
        <h2>Uønskede hendelser uten tiltak</h2>
        <p class="small">Iboende risiko før tiltak, med årsak og begrunnelse. S = sannsynlighet, K = konsekvens, R = risiko (S × K). Denne delen er bare til eget bruk og kommer ikke med i PDF/utskrift. Tabellen under, «Tiltak og restrisiko», viser risiko før og etter tiltak.</p>
        <div class="table-wrap"><table class="rt">
          <thead><tr><th>Nr</th><th>Hendelse</th><th>Årsak</th><th>Fase / område</th><th>S</th><th>K</th><th>R</th></tr></thead>
          <tbody>${rowsA}</tbody></table></div>
      </details>
    </section>

    <section>
      <h2><span class="mono">${nr()}</span>Tiltak og restrisiko</h2>
      <p class="small"><strong>Risikoreduserende tiltak</strong> er forebyggende og senker sannsynligheten. <strong>Konsekvensreduserende tiltak</strong> er skadebegrensende og senker konsekvensen hvis hendelsen likevel skjer.</p>
      <div class="sorter no-print" role="radiogroup" aria-label="Rekkefølge på hendelsene"><span class="small">Vis etter:</span>
        <label><input type="radio" name="sorter-hendelser" value="nr" checked> Nummer</label>
        <label><input type="radio" name="sorter-hendelser" value="rest"> Restrisiko, høyest først</label></div>
      <div class="table-wrap"><table class="rt">
        <thead><tr><th>Nr</th><th>Hendelse</th><th>Risikoreduserende</th><th>Konsekvensreduserende</th><th>Før</th><th>Etter</th><th>Kommentar</th></tr></thead>
        <tbody id="tbody-tiltak">${rowsB}</tbody></table></div>
      ${opts.editable ? `<div class="row no-print" style="margin-top:0.8rem;gap:0.5rem"><button type="button" class="btn" id="btn-ny-hendelse">+ Legg til hendelse</button>${(row.questions || []).length ? '<button type="button" class="btn" id="btn-endre-svar">Endre svar på oppfølgingsspørsmål</button>' : ""}</div>` : ""}
    </section>

    ${row.sanitet?.total !== undefined ? `<section>
      <h2><span class="mono">${nr()}</span>Sanitetsberedskap</h2>
      <p class="small">Beregnet etter DSB-veilederen, vedlegg 2, bilag B. Beregningen gjelder bare publikum. ${row.profiler?.deltakersanitet
        ? "Sanitet for deltakerne er vurdert for seg under. Sanitet for mannskap og frivillige kommer i tillegg."
        : "Sanitet for artister, utøvere, mannskap og frivillige kommer i tillegg og må vurderes for seg."}</p>
      ${sanitetHtml(row.sanitet, row.event?.arrtype)}
      ${deltakerSanitetHtml(row.profiler?.deltakersanitet, opts)}
    </section>` : ""}


    <section>
      <h2><span class="mono">${nr()}</span>Forutsetninger og avgrensninger</h2>
      <div class="two-col">
        <div class="panel"><div class="panel-body">${tittel("Forutsetninger", redKnapp(opts, "forutsetninger"))}${list(r.forutsetninger)}</div></div>
        <div class="panel"><div class="panel-body">${tittel("Avgrensninger", redKnapp(opts, "avgrensninger"))}${list(r.avgrensninger)}</div></div>
      </div>
    </section>

    <section>
      <h2 class="h2-med-knapp"><span><span class="mono">${nr()}</span>Konklusjon</span>${redKnapp(opts, "konklusjon")}</h2>
      <div class="panel"><div class="panel-body">${konklusjon(row).split(/\n+/).filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("")}</div></div>
    </section>

    ${r.neste_steg?.length || opts.editable ? `<section class="no-print">
      <h2><span class="mono">${nr()}</span>Neste steg</h2>
      <p class="small eksport-merknad">Til deg som arrangør. Dette kapitlet kommer ikke med i PDF- eller Word-eksporten.</p>
      <div class="panel"><div class="panel-body">${tittel("Hva arrangøren bør gjøre videre", redKnapp(opts, "neste_steg"))}${list(r.neste_steg)}</div></div>
    </section>` : ""}
`;
  }

  // Konklusjon: arrangørens egen tekst, ellers en standardtekst som stadfester at restrisikoen er akseptabel.
  function konklusjon(row) {
    const r = row.result || {}, e = row.event || {};
    if (r.konklusjon) return r.konklusjon;
    const hs = r.hendelser || [];
    const c = counts(hs, true);
    const navn = e.navn || row.title || "arrangementet";
    const fordeling = `Etter tiltak ligger ${c.grønn} ${c.grønn === 1 ? "hendelse" : "hendelser"} i grønn sone, ${c.gul} i gul sone og ${c.rød} i rød sone.`;
    if (!c.rød) {
      return `Alle uønskede hendelser i denne analysen er vurdert, og tiltakene som er beskrevet er vurdert og vedtatt. ` +
        `Med disse tiltakene gjennomført ansees restrisikoen som akseptabel risiko for gjennomføringen av ${navn}.\n` + fordeling;
    }
    const rode = hs.filter((h) => sone(h.s_etter, h.k_etter) === "rød").map((h) => `${h.nr}. ${h.hendelse}`).join("; ");
    return `Alle uønskede hendelser i denne analysen er vurdert, og tiltakene som er beskrevet er vurdert og vedtatt. ` +
      `Med disse tiltakene gjennomført ansees restrisikoen som akseptabel risiko for gjennomføringen av ${navn}, ` +
      `med unntak av ${c.rød === 1 ? "hendelsen som fortsatt ligger" : "hendelsene som fortsatt ligger"} i rød sone: ${rode}.\n` +
      `Rød restrisiko er normalt ikke akseptabel. ${c.rød === 1 ? "Denne hendelsen" : "Disse hendelsene"} vurderes særskilt før gjennomføring, ` +
      `og det iverksettes ytterligere tiltak, eller risikoen aksepteres uttrykkelig av arrangementsledelsen.\n` + fordeling;
  }

  // Forside for eksport (PDF). Logo hvis lastet opp, ellers navnet på arrangementet/artisten.
  function forside(row, versjon) {
    const e = row.event || {};
    const navn = e.navn || row.title || "";
    const artister = e.arrtype === "Musikkarrangement" && e.artister?.length ? e.artister.join(" · ") : "";
    const periode = e.dato_til && e.dato_til !== e.dato_fra ? `${dato(e.dato_fra)} – ${dato(e.dato_til)}` : dato(e.dato_fra);
    return `<div class="forside">
      ${row.logo_data ? `<img class="forside-logo" src="${esc(row.logo_data)}" alt="">` : ""}
      <div class="forside-navn">${esc(navn)}</div>
      ${!row.logo_data && artister && artister !== navn ? `<div class="forside-artister">${esc(artister)}</div>` : ""}
      <div class="forside-tittel">Risiko- og sårbarhetsanalyse</div>
      <div class="forside-meta">${esc([e.adresse?.tekst, periode].filter(Boolean).join(" · "))}</div>
      ${e.ansvarlig_selskap || e.ansvarlig_person ? `<div class="forside-meta">${esc([e.ansvarlig_selskap, e.ansvarlig_person].filter(Boolean).join(" · "))}</div>` : ""}
      <div class="forside-versjon">Versjon ${esc(versjon)} · ${esc(new Date().toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" }))}</div>
    </div>`;
  }

  // ---------- Engelske sammendrag (ett A4-ark) ----------
  // Et lagret sammendrag (row.result.engelske[i]) har tekst, utvalg, risikotall og sanitetstall slik de var da det ble laget.
  // Typer: «avvikling» (artister, management, gjester) og «rigg» (opp- og nedrigg, riggcrew).
  const EN_TYPE = { "Musikkarrangement": "Music event", "Idrettsarrangement": "Sports event", "Løp, ritt og renn": "Running, cycling or ski race",
    "Byfest, messe og marked": "Town festival, fair or market" };
  const EN_MILJO = { "Utendørs": "Outdoors", "Innendørs": "Indoors", "Under tak": "Under a roof" };
  const datoEn = (d) => (d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");
  const sonePa = (s, k) => (s * k >= 12 ? "rød" : s * k >= 5 ? "gul" : "grønn");
  const ENGELSK_SKALA = "Risk score = likelihood (L) × consequence (C), each rated from 1 (lowest) to 5 (highest). Green 1–4: low · yellow 5–11: medium · red 12–25: high.";
  const ENGELSK_NODNUMMER = "Emergency numbers in Norway: ambulance 113 · fire 110 · police 112.";
  const ENGELSK_TYPE = { avvikling: { over: "Safety summary · During the event", navn: "Event operation" },
    rigg: { over: "Safety summary · Rigging and de-rigging", navn: "Rigging and de-rigging" } };
  const engelskOmfang = (o, type) => `${o.antall} hazards ${type === "rigg" ? "in the rigging and de-rigging phases " : "during the event "}assessed across ` +
    `${o.kategorier === 1 ? "1 category" : o.kategorier + " categories"}, using the method of the Norwegian Directorate for Civil Protection (DSB) guide for safety at major events. ` +
    `Before measures: ${o.for.rod} red, ${o.for.gul} yellow and ${o.for.gronn} green. After measures: ${o.etter.rod} red, ${o.etter.gul} yellow and ${o.etter.gronn} green. ` +
    `The ${Math.min(5, o.antall) === 1 ? "event" : Math.min(5, o.antall) + " events"} below ${Math.min(5, o.antall) === 1 ? "has" : "have"} the highest remaining risk after measures.`;
  function engelskData(row, x) {
    const e = row.event || {};
    return {
      type: x.type === "rigg" ? "rigg" : "avvikling",
      tittel: e.navn || row.title || "",
      arrtype: EN_TYPE[e.arrtype] || "Event",
      miljo: String(e.miljo || "").split(/\s*(?:,|\bog\b|\+)\s*/i).filter(Boolean)
        .map((m) => EN_MILJO[m.charAt(0).toUpperCase() + m.slice(1).toLowerCase()] || m).join(" and "),
      sted: e.adresse?.tekst || "",
      periode: e.dato_til && e.dato_til !== e.dato_fra ? `${datoEn(e.dato_fra)} – ${datoEn(e.dato_til)}` : datoEn(e.dato_fra),
      publikum: e.publikum ? Number(e.publikum).toLocaleString("en-GB") : "",
      arrangor: e.ansvarlig_selskap || "", ansvarlig: e.ansvarlig_person || "",
      tekst: x, topp: x.hendelser || [], sanitet: x.sanitet || null, deltakere: x.sanitet?.deltakere || null,
      generert: new Date(x.generert || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    };
  }
  function engelskFakta(d) {
    return d.type === "rigg"
      ? [["Event", `${d.arrtype}${d.miljo ? " · " + d.miljo : ""}`], ["Venue", d.sted], ["Event dates", d.periode], ["Expected attendance", d.publikum], ["Organiser", d.arrangor], ["Responsible", d.ansvarlig]].filter((x) => x[1])
      : [["Type", `${d.arrtype}${d.miljo ? " · " + d.miljo : ""}`], ["Venue", d.sted], ["Date", d.periode], ["Expected attendance", d.publikum], ["Organiser", d.arrangor], ["Responsible", d.ansvarlig]].filter((x) => x[1]);
  }
  function engelskArk(row, x) {
    const d = engelskData(row, x), t = d.tekst, rigg = d.type === "rigg";
    const pill = (s, k) => `<span class="en-risk z-${sonePa(s, k)}">${s * k}</span><span class="en-sk">L${s}×C${k}</span>`;
    const sanRader = [["Ambulances", 0], ["First aiders", 1], ["Doctors", 2], ["Nurses", 3]];
    return `<div class="en-ark">
      <header class="en-topp">
        <div><div class="en-over">${ENGELSK_TYPE[d.type].over}</div><h1>${esc(d.tittel)}</h1></div>
        ${row.logo_data ? `<img class="en-logo" src="${esc(row.logo_data)}" alt="">` : ""}
      </header>
      <dl class="en-fakta">${engelskFakta(d).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <h2>${rigg ? "About the event and the site" : "About the event"}</h2>
      <p>${esc(t.event_summary)}</p>
      <h2>Risk assessment at a glance</h2>
      <p>${t.omfang ? engelskOmfang(t.omfang, d.type) : ""}</p>
      <h2>${rigg ? "Key rigging risks and how they are managed" : "Key residual risks and how they are managed"}</h2>
      <table class="en-tabell">
        <thead><tr><th>#</th><th>Event and key measures</th><th>Risk before measures</th><th>Risk after measures</th></tr></thead>
        <tbody>${d.topp.map((h) => `<tr><td>${h.nr}</td><td><strong>${esc(h.title)}</strong><br>${esc(h.explanation)}</td>
          <td class="en-tall">${pill(h.s, h.k)}</td><td class="en-tall">${pill(h.s_etter, h.k_etter)}</td></tr>`).join("")}</tbody>
      </table>
      <p class="en-forklaring">${ENGELSK_SKALA}</p>
      ${rigg ? `${t.site_safety ? `<h2>Safety on site</h2><p>${esc(t.site_safety)}</p>` : ""}
      <h2>In an emergency</h2><p><strong>${ENGELSK_NODNUMMER}</strong>${t.emergency ? " " + esc(t.emergency) : ""}</p>` : ""}
      ${!rigg && d.sanitet ? `<h2>Medical cover</h2>
      <div class="en-san">
        <table class="en-tabell en-santab"><thead><tr><th></th><th>Recommended¹</th>${d.sanitet.planlagt ? "<th>Planned</th>" : ""}${d.deltakere ? "<th>Participants²</th>" : ""}</tr></thead>
          <tbody>${sanRader.map(([navn, i]) => `<tr><td>${navn}</td><td class="en-tall">${esc(d.sanitet.anbefalt?.[i] ?? "–")}</td>${d.sanitet.planlagt ? `<td class="en-tall">${esc(d.sanitet.planlagt[i])}</td>` : ""}${d.deltakere ? `<td class="en-tall">${esc(d.deltakere[i])}</td>` : ""}</tr>`).join("")}</tbody></table>
        <p>${esc(t.medical_summary)}${d.sanitet.antall ? ` Planned medical staff in total: ${esc(d.sanitet.antall)}.` : ""}${d.sanitet.enhet ? " A dedicated medical unit with extra equipment is recommended." : ""}</p>
      </div>` : ""}
      ${!rigg && t.security_organisation ? `<h2>Security organisation</h2><p>${esc(t.security_organisation)}</p>` : ""}
      <footer class="en-fot">
        Summary of the Norwegian risk and vulnerability analysis (ROS), prepared ${esc(d.generert)} with Arros. The full Norwegian analysis is the governing document.
        ${!rigg && d.sanitet ? `¹ Recommended by the Norwegian DSB guide for major events (appendix 2, ${esc(d.sanitet.poeng)} points).` : ""}${!rigg && d.deltakere ? " ² Separate recommendation for participants." : ""}
      </footer>
    </div>`;
  }

  window.RosRender = { report, forside, storsteRisikoer, risikoEndring, engelskArk, engelskData, engelskOmfang, engelskFakta, ENGELSK_SKALA, ENGELSK_NODNUMMER, ENGELSK_TYPE, dato, NAVN, konklusjon, DSB_RE, faktorTekst, DS_MERKNAD, stedRader };
})();
