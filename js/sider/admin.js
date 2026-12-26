// Skriptet til admin.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const kr = (ore) => (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: ore % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " kr";
    const dato = (s) => s ? new Date(s).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" }) : "–";
    let mva = 25;

    async function kall(body) {
      const { data: { session } } = await sb.auth.getSession();
      const res = await fetch(ARROS_CONFIG.supabaseUrl + "/functions/v1/betaling", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: ARROS_CONFIG.supabaseKey, Authorization: "Bearer " + session.access_token },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Noe gikk galt.");
      return j;
    }
    function melding(t, type) { const n = $("a-notice"); n.className = "notice " + (type || ""); n.textContent = t; }

    const gir = (k) => k.type === "gratis" ? "Gratis analyse" : k.type === "prosent" ? `${k.verdi} %` : `${kr(k.verdi)} eks. mva`;
    const STATUS = { betalt: ["Betalt", "success"], opprettet: ["Påbegynt", "warn"], avbrutt: ["Avbrutt", ""], refundert: ["Refundert", ""] };
    const LEV = { stripe: "Kort", vipps: "Vipps", gratis: "Gratis (kode)" };

    async function last() {
      const o = await kall({ action: "admin_oversikt" });
      mva = o.innstillinger.mva_prosent;
      $("pris-kr").value = Math.round(o.innstillinger.pris_ore_eks_mva / 100);
      visInkl();
      $("s-stripe").innerHTML = o.stripe ? '<span class="badge success">Satt opp</span>' : '<span class="badge warn">Mangler nøkkel</span>';
      $("k-antall").textContent = o.koder.length;
      alleKoder = o.koder;
      $("k-tabell").querySelector("tbody").innerHTML = o.koder.length ? o.koder.map((k) => {
        const utlopt = k.gyldig_til && Date.parse(k.gyldig_til) < Date.now();
        const oppbrukt = k.maks_bruk !== null && k.brukt >= k.maks_bruk;
        const merke = !k.aktiv ? ' <span class="badge">Av</span>' : utlopt ? ' <span class="badge">Utløpt</span>' : oppbrukt ? ' <span class="badge">Brukt opp</span>' : "";
        return `<tr class="${k.aktiv ? "" : "inaktiv"}"><td class="mono"><strong>${esc(k.kode)}</strong>${merke}</td><td>${esc(gir(k))}</td>
          <td class="n">${k.brukt}${k.maks_bruk !== null ? " / " + k.maks_bruk : ""}${k.maks_per_bruker > 1 ? `<div class="small">${k.maks_per_bruker} per bruker</div>` : ""}</td>
          <td class="n">${k.gyldig_til ? dato(k.gyldig_til) : "–"}</td><td class="small">${esc(k.notat || "")}</td>
          <td style="white-space:nowrap"><button type="button" class="small-btn btn" data-aktiv="${k.id}" data-ny="${!k.aktiv}">${k.aktiv ? "Deaktiver" : "Aktiver"}</button>
          <button type="button" class="small-btn btn" data-endre="${k.id}">Endre</button>
          ${k.brukt === 0 ? `<button type="button" class="small-btn btn fare" data-slett="${k.id}">Slett</button>` : ""}</td></tr>`;
      }).join("") : '<tr><td colspan="6" class="muted">Ingen rabattkoder ennå.</td></tr>';
      const betalt = o.kjop.filter((k) => k.status === "betalt");
      $("kj-sum").textContent = `${betalt.length} betalt · ${kr(betalt.reduce((s, k) => s + k.total_ore, 0))}`;
      alleKjop = o.kjop;
      visKjop();
    }

    // ---------- Kjøp: filter og eksport ----------
    let alleKjop = [];
    const tid = (k) => k.betalt_at || k.created_at;
    const osloDag = (s) => new Date(s).toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" }); // ÅÅÅÅ-MM-DD
    const tidspunkt = (s) => {
      const d = new Date(s), o = { timeZone: "Europe/Oslo" };
      return d.toLocaleDateString("nb-NO", { ...o, day: "2-digit", month: "2-digit", year: "numeric" }) + " kl. " + d.toLocaleTimeString("nb-NO", { ...o, hour: "2-digit", minute: "2-digit" });
    };
    function filtrert() {
      const fra = $("f-fra").value, til = $("f-til").value, st = $("f-status").value, lev = $("f-lev").value;
      const sok = $("f-sok").value.trim().toLowerCase();
      return alleKjop.filter((k) => {
        const d = osloDag(tid(k));
        if (fra && d < fra) return false;
        if (til && d > til) return false;
        if (st && k.status !== st) return false;
        // «Skjul kjøp som ikke er fullført» gjelder bare når det ikke er valgt en bestemt status.
        if (!st && $("f-skjul-ufullfort").checked && (k.status === "opprettet" || k.status === "avbrutt")) return false;
        if (lev && k.leverandor !== lev) return false;
        if (sok && ![k.navn, k.epost, k.organisasjon, k.rabattkode].some((v) => String(v || "").toLowerCase().includes(sok))) return false;
        return true;
      });
    }
    function visKjop() {
      const liste = filtrert();
      const betalt = liste.filter((k) => k.status === "betalt");
      const sum = betalt.reduce((s, k) => s + k.total_ore, 0), mvaSum = betalt.reduce((s, k) => s + k.mva_ore, 0);
      $("kj-utvalg").textContent = `${liste.length} av ${alleKjop.length} kjøp vises. Betalt i utvalget: ${betalt.length} kjøp, ${kr(sum)} inkl. mva (${kr(sum - mvaSum)} + ${kr(mvaSum)} mva).`;
      $("kj-tabell").querySelector("tbody").innerHTML = liste.length ? liste.map((k) => {
        const [st, cls] = STATUS[k.status] || [k.status, ""];
        return `<tr><td class="n">${tidspunkt(tid(k))}</td><td>${esc(k.navn || "")} <span class="kunde-epost">· ${esc(k.epost || "Slettet konto")}${k.organisasjon ? " · " + esc(k.organisasjon) : ""}</span></td>
          <td class="n">${k.produkt === "engelsk" ? `<span title="Tillegg: engelske sammendrag på kontoen">${10 * (k.antall ?? 1)} eng. sammendrag</span>` : k.produkt === "oppdatering" ? `<span title="Tillegg: oppdatering av analyse">${k.antall ?? 1} oppdatering</span>` : k.antall ?? 1}</td><td class="n" title="${k.rabatt_ore ? "Rabatt " + kr(k.rabatt_ore) : ""}">${kr(k.total_ore)}${k.rabatt_ore ? ` <span class="kunde-epost">(−${kr(k.rabatt_ore)})</span>` : ""}${k.refundert_ore ? `<div class="refundert">Refundert ${kr(k.refundert_ore)}${k.analyser_trukket ? ` · ${k.analyser_trukket} ${k.produkt === "engelsk" ? "sammendrag" : k.produkt === "oppdatering" ? "oppdatering" + (k.analyser_trukket > 1 ? "er" : "") : "analyse" + (k.analyser_trukket > 1 ? "r" : "")} trukket tilbake` : ""}</div>` : ""}</td><td class="mono">${esc(k.rabattkode || "–")}</td>
          <td>${LEV[k.leverandor] || k.leverandor}</td><td><span class="badge ${cls}">${st}</span></td></tr>`;
      }).join("") : `<tr><td colspan="7" class="muted">${alleKjop.length ? "Ingen kjøp passer filteret." : "Ingen kjøp ennå."}</td></tr>`;
    }
    ["f-fra", "f-til", "f-status", "f-lev"].forEach((id) => $(id).addEventListener("change", visKjop));
    // Valget huskes i nettleseren.
    try { $("f-skjul-ufullfort").checked = localStorage.getItem("arros-skjul-ufullfort") === "1"; } catch (e) {}
    $("f-skjul-ufullfort").addEventListener("change", () => {
      try { localStorage.setItem("arros-skjul-ufullfort", $("f-skjul-ufullfort").checked ? "1" : "0"); } catch (e) {}
      visKjop();
    });
    $("f-sok").addEventListener("input", visKjop);
    $("f-nullstill").onclick = () => { ["f-fra", "f-til", "f-status", "f-lev", "f-sok"].forEach((id) => ($(id).value = "")); visKjop(); };

    // Excel: lastes først når den trengs. Tid i norsk tid, beløp i kroner som tall.
    function lastXlsx() {
      if (window.XLSX) return Promise.resolve(window.XLSX);
      return new Promise((ok, feil) => {
        const sc = document.createElement("script");
        sc.src = "js/vendor/xlsx-0.18.5.js";
        sc.onload = () => ok(window.XLSX); sc.onerror = () => feil(new Error("Kunne ikke laste Excel-verktøyet."));
        document.head.appendChild(sc);
      });
    }
    function excelTid(s) {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(s)).map((x) => [x.type, x.value]));
      return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Date.UTC(1899, 11, 30)) / 864e5;
    }
    $("f-eksport").onclick = async () => {
      const liste = filtrert();
      if (!liste.length) return melding("Ingen kjøp å eksportere med dette filteret.", "error");
      try {
        const X = await lastXlsx();
        const hode = ["Tidspunkt (norsk tid)", "Kjøps-ID", "Kunde", "E-post", "Organisasjon", "Produkt", "Antall analyser", "Pris eks. mva", "Rabatt", "Netto eks. mva", "Mva", "Totalt inkl. mva", "Refundert", "Rabattkode", "Betalt med", "Status", "Betalingsreferanse"];
        const rader = liste.map((k) => {
          const netto = k.total_ore - k.mva_ore;
          return [excelTid(tid(k)), k.id, k.navn || "", k.epost || "Slettet konto", k.organisasjon || "",
            k.produkt === "engelsk" ? `${10 * (k.antall ?? 1)} engelske sammendrag` : k.produkt === "oppdatering" ? `${k.antall ?? 1} oppdatering` : "ROS-analyse", k.produkt === "analyse" || !k.produkt ? k.antall ?? 1 : 0,
            (netto + k.rabatt_ore) / 100, k.rabatt_ore / 100, netto / 100, k.mva_ore / 100, k.total_ore / 100, (k.refundert_ore || 0) / 100,
            k.rabattkode || "", LEV[k.leverandor] || k.leverandor, (STATUS[k.status] || [k.status])[0], k.betaling_ref || ""];
        });
        const betalt = liste.filter((k) => k.status === "betalt");
        const s = (f) => betalt.reduce((a, k) => a + f(k), 0) / 100;
        const sumRad = ["Sum betalt", "", "", "", "", "", betalt.reduce((a, k) => a + (k.produkt === "analyse" || !k.produkt ? k.antall ?? 1 : 0), 0),
          s((k) => k.total_ore - k.mva_ore + k.rabatt_ore), s((k) => k.rabatt_ore), s((k) => k.total_ore - k.mva_ore), s((k) => k.mva_ore), s((k) => k.total_ore), s((k) => k.refundert_ore || 0), "", "", "", ""];
        const ark = X.utils.aoa_to_sheet([hode, ...rader, [], sumRad]);
        const n = rader.length;
        for (let i = 1; i <= n; i++) { const c = ark[X.utils.encode_cell({ r: i, c: 0 })]; c.t = "n"; c.z = "dd.mm.yyyy hh:mm"; }
        for (let i = 1; i <= n + 2; i++) for (let c = 7; c <= 12; c++) { const cel = ark[X.utils.encode_cell({ r: i, c })]; if (cel && cel.t === "n") cel.z = "#,##0.00"; }
        ark["!cols"] = [18, 38, 22, 28, 22, 24, 10, 13, 11, 14, 11, 15, 11, 14, 13, 11, 30].map((w) => ({ wch: w }));
        ark["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: n, c: hode.length - 1 } }) };
        const bok = X.utils.book_new();
        X.utils.book_append_sheet(bok, ark, "Kjøp");
        const fra = $("f-fra").value, til = $("f-til").value;
        const navn = fra || til ? `Arros kjøp ${fra || "start"} til ${til || osloDag(new Date())}.xlsx` : `Arros kjøp ${osloDag(new Date())}.xlsx`;
        X.writeFile(bok, navn);
      } catch (e) { melding(e.message, "error"); }
    };

    function visInkl() {
      const ore = Math.round(Number($("pris-kr").value || 0) * 100);
      $("pris-inkl").textContent = `Kunden betaler ${kr(ore + Math.round(ore * mva / 100))} inkl. ${mva} % mva.`;
    }
    $("pris-kr").addEventListener("input", visInkl);
    $("pris-skjema").addEventListener("submit", async (e) => {
      e.preventDefault(); $("pris-feil").textContent = "";
      try { await kall({ action: "admin_pris", pris_ore_eks_mva: Math.round(Number($("pris-kr").value) * 100) }); melding("Prisen er lagret.", "success"); await last(); }
      catch (err) { $("pris-feil").textContent = err.message; }
    });

    function typeEndret() {
      const t = $("k-type").value;
      $("k-verdi-felt").hidden = t === "gratis";
      $("k-verdi-label").textContent = t === "prosent" ? "Prosent" : "Kroner eks. mva";
      $("k-verdi").max = t === "prosent" ? 100 : "";
    }
    $("k-type").addEventListener("change", typeEndret);
    // Endring: skjemaet over tabellen brukes både til nye og endrede koder.
    let alleKoder = [], endrerId = null;
    function nullstillSkjema() {
      endrerId = null; $("ny-kode").reset(); $("k-per").value = 1; $("k-kode").readOnly = false; $("k-kode").title = "";
      $("k-send").textContent = "Lag kode"; $("k-avbryt").hidden = true; $("k-endrer").hidden = true; $("k-feil").textContent = "";
      typeEndret();
    }
    function startEndring(id) {
      const k = alleKoder.find((x) => x.id === id);
      if (!k) return;
      endrerId = id;
      $("k-kode").value = k.kode;
      $("k-kode").readOnly = k.brukt > 0;
      $("k-kode").title = k.brukt > 0 ? "Koden er brukt og kan ikke få nytt navn." : "";
      $("k-type").value = k.type; typeEndret();
      $("k-verdi").value = k.type === "belop" ? k.verdi / 100 : k.type === "prosent" ? k.verdi : "";
      $("k-maks").value = k.maks_bruk ?? "";
      $("k-per").value = k.maks_per_bruker ?? 1;
      $("k-til").value = k.gyldig_til ? new Date(k.gyldig_til).toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" }) : "";
      $("k-notat").value = k.notat || "";
      $("k-send").textContent = "Lagre endringer"; $("k-avbryt").hidden = false;
      $("k-endrer").hidden = false; $("k-endrer").textContent = `Endrer ${k.kode}` + (k.brukt > 0 ? ` (brukt ${k.brukt} ganger, endringen gjelder bare nye kjøp)` : "");
      $("k-feil").textContent = "";
      $("ny-kode").scrollIntoView({ behavior: "smooth", block: "center" });
      $("k-verdi-felt").hidden ? $("k-maks").focus() : $("k-verdi").focus();
    }
    $("k-avbryt").addEventListener("click", nullstillSkjema);
    $("ny-kode").addEventListener("submit", async (e) => {
      e.preventDefault(); $("k-feil").textContent = "";
      const t = $("k-type").value;
      const v = Number($("k-verdi").value);
      try {
        await kall({ action: endrerId ? "admin_endre_kode" : "admin_ny_kode", id: endrerId || undefined, kode: $("k-kode").value, type: t,
          verdi: t === "belop" ? Math.round(v * 100) : v, maks_bruk: $("k-maks").value, maks_per_bruker: $("k-per").value || 1,
          gyldig_til: $("k-til").value, notat: $("k-notat").value });
        const varEndring = !!endrerId;
        nullstillSkjema();
        melding(varEndring ? "Endringene er lagret." : "Rabattkoden er laget.", "success"); await last();
      } catch (err) { $("k-feil").textContent = err.message; }
    });
    $("k-tabell").addEventListener("click", async (e) => {
      const a = e.target.closest("[data-aktiv]"), s = e.target.closest("[data-slett]"), en = e.target.closest("[data-endre]");
      if (en) { startEndring(en.dataset.endre); return; }
      try {
        if (a) await kall({ action: "admin_kode_aktiv", id: a.dataset.aktiv, aktiv: a.dataset.ny === "true" });
        else if (s) { if (!confirmSlett()) return; await kall({ action: "admin_slett_kode", id: s.dataset.slett }); if (endrerId === s.dataset.slett) nullstillSkjema(); }
        else return;
        await last();
      } catch (err) { melding(err.message, "error"); }
    });
    // Enkel bekreftelse uten nettleserdialog: andre klikk innen 3 sekunder sletter.
    let slettKlar = 0;
    function confirmSlett() { if (Date.now() - slettKlar < 3000) return true; slettKlar = Date.now(); melding("Trykk «Slett» én gang til for å slette koden.", ""); return false; }

    // ---------- Brukere ----------
    let alleBrukere = [];
    const INNLOGGING = { email: "E-post", google: "Google" };
    function siden(s) {
      if (!s) return "";
      // Kalenderdager i norsk tid, ikke hele døgn: i går kl. 23 er «i går» også kl. 01 i dag.
      const dag = (t) => Date.parse(new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" }) + "T00:00:00Z");
      const dager = Math.round((dag(Date.now()) - dag(Date.parse(s))) / 864e5);
      return dager <= 0 ? "i dag" : dager === 1 ? "i går" : dager < 30 ? `${dager} dager siden` : dager < 365 ? `${Math.floor(dager / 30)} mnd. siden` : `${Math.floor(dager / 365)} år siden`;
    }
    function visBrukere() {
      const sok = $("b-sok").value.trim().toLowerCase();
      const liste = alleBrukere.filter((u) => !sok || [u.navn, u.epost, u.organisasjon].some((v) => String(v || "").toLowerCase().includes(sok)));
      const aktive = alleBrukere.filter((u) => u.sist_innlogget && Date.now() - Date.parse(u.sist_innlogget) < 30 * 864e5).length;
      $("b-antall").textContent = alleBrukere.length;
      $("b-utvalg").textContent = `${liste.length} av ${alleBrukere.length} brukere vises. ${aktive} har vært innlogget de siste 30 dagene.`;
      $("b-tabell").querySelector("tbody").innerHTML = liste.length ? liste.map((u) => `<tr>
          <td>${esc(u.navn || "–")}${u.admin ? ' <span class="badge">Admin</span>' : ""}<div class="kunde-epost">${esc(u.epost)}${u.organisasjon ? " · " + esc(u.organisasjon) : ""}${u.bekreftet ? "" : " · ikke bekreftet"}</div></td>
          <td>${esc(u.innlogging.map((x) => INNLOGGING[x] || x).join(", ") || "–")}</td>
          <td class="n">${dato(u.opprettet)}</td>
          <td class="n">${u.sist_innlogget ? `${tidspunkt(u.sist_innlogget)}<div class="kunde-epost">${siden(u.sist_innlogget)}</div>` : '<span class="muted">Aldri</span>'}</td>
          <td class="n">${u.analyser}</td><td class="n">${u.til_gode}</td></tr>`).join("")
        : `<tr><td colspan="6" class="muted">${alleBrukere.length ? "Ingen brukere passer søket." : "Ingen brukere ennå."}</td></tr>`;
    }
    // Kvalitetsfunn fra den automatiske sjekken i ros-ai.
    async function lastKvalitet() {
      const { analyser } = await Auth.ros("admin_kvalitet");
      const medFunn = analyser.filter((a) => (a.funn || []).some((f) => !/rettet automatisk/.test(f))).length;
      $("q-antall").textContent = `${medFunn} av ${analyser.length} med funn`;
      $("q-tabell").querySelector("tbody").innerHTML = analyser.map((a) => `<tr>
        <td><a href="ros.html?id=${esc(a.id)}">${esc(a.title)}</a></td><td>${dato(a.created_at)}</td><td>${a.antall}</td>
        <td>${a.kostnad_usd != null ? "$" + Number(a.kostnad_usd).toFixed(2) : "–"}</td>
        <td>${a.funn === null ? '<span class="muted">Ikke sjekket (eldre analyse)</span>' : a.funn.length ? `<ul class="small" style="margin:0;padding-left:1.1rem">${a.funn.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : '<span class="badge success">Ingen funn</span>'}</td>
      </tr>`).join("") || '<tr><td colspan="5" class="muted">Ingen ferdige analyser.</td></tr>';
    }
    async function lastBrukere() { alleBrukere = (await kall({ action: "admin_brukere" })).brukere || []; visBrukere(); }
    $("b-sok").addEventListener("input", visBrukere);

    // ---------- Trafikk ----------
    const SIDENAVN = { "/": "Forsiden", "/logg-inn.html": "Logg inn", "/panel.html": "Kontrollpanel", "/ny-ros.html": "Ny analyse",
      "/ros.html": "Analyse", "/personvern.html": "Personvern", "/vilkar.html": "Vilkår" };
    const tall = (n) => Number(n || 0).toLocaleString("nb-NO");
    const varighet = (s) => { s = Math.round(Number(s) || 0); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`; };
    function graf(per) {
      if (!per.length) return "";
      const W = 720, H = 170, L = 34, B = 22, T = 8, max = Math.max(1, ...per.map((d) => d.visninger));
      let steg = Math.pow(10, Math.floor(Math.log10(max))); if (max / steg < 3) steg /= 2; const topp = Math.ceil(max / steg) * steg;
      const bw = (W - L) / per.length, y = (v) => T + (H - T - B) * (1 - v / topp);
      const hver = Math.ceil(per.length / 8);
      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sidevisninger og unike besøkende over tid">`;
      for (const v of [0, topp / 2, topp]) svg += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="t-akse"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end" class="t-lbl">${tall(v)}</text>`;
      per.forEach((d, i) => {
        const x = L + i * bw + bw * 0.15, w = Math.max(1, bw * 0.7);
        const dt = d.time
          ? "kl. " + new Date(d.time).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Oslo" })
          : new Date(d.dag + "T12:00:00Z").toLocaleDateString("nb-NO", { day: "numeric", month: "short", timeZone: "Europe/Oslo" });
        svg += `<g><title>${dt}: ${tall(d.visninger)} visninger, ${tall(d.unike)} unike</title>` +
          `<rect x="${x}" y="${y(d.visninger)}" width="${w}" height="${y(0) - y(d.visninger)}" class="t-vis"/>` +
          `<rect x="${x}" y="${y(d.unike)}" width="${w}" height="${y(0) - y(d.unike)}" class="t-uni"/></g>`;
        if (i % hver === 0) svg += `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle" class="t-lbl">${dt}</text>`;
      });
      return svg + `</svg><div class="small muted t-forklaring"><span class="t-prikk t-vis"></span>Sidevisninger <span class="t-prikk t-uni"></span>Unike besøkende</div>`;
    }
    async function lastTrafikk() {
      const t = await kall({ action: "admin_trafikk", dager: Number($("t-dager").value) });
      const kort = (navn, verdi, hint) => `<div class="panel stat"><span class="small">${navn}</span><div class="num">${verdi}</div>${hint ? `<span class="small muted">${hint}</span>` : ""}</div>`;
      $("t-tall").innerHTML = kort("Sidevisninger", tall(t.visninger)) + kort("Unike besøkende", tall(t.unike), t.dager === 1 ? "siste 24 timer" : "per døgn, summert") +
        kort("Besøk", tall(t.okter), `${String(t.snitt_sider_okt ?? 0).replace(".", ",")} sider per besøk`) +
        kort("Tid per besøk", varighet(t.snitt_sekunder_okt), "snitt") + kort("Så bare én side", `${t.enkeltside_andel ?? 0} %`, "av besøkene");
      $("t-graf").innerHTML = graf(t.per_time || t.per_dag || []);
      const tom = (n) => `<tr><td colspan="${n}" class="muted">Ingen besøk i perioden.</td></tr>`;
      $("t-sider").querySelector("tbody").innerHTML = (t.sider || []).map((r) => `<tr><td>${esc(SIDENAVN[r.sti] || r.sti)}<div class="kunde-epost">${esc(r.sti)}</div></td><td class="n">${tall(r.visninger)}</td><td class="n">${tall(r.unike)}</td><td class="n">${varighet(r.snitt_sekunder)}</td></tr>`).join("") || tom(4);
      $("t-ref").querySelector("tbody").innerHTML = (t.henvisninger || []).map((r) => `<tr><td>${esc(r.kilde)}</td><td class="n">${tall(r.visninger)}</td></tr>`).join("") || tom(2);
      const sumE = (t.enheter || []).reduce((a, r) => a + r.visninger, 0) || 1;
      $("t-enhet").querySelector("tbody").innerHTML = (t.enheter || []).map((r) => `<tr><td>${esc(r.enhet)}</td><td class="n">${Math.round(100 * r.visninger / sumE)} %</td></tr>`).join("") || tom(2);
    }
    $("t-dager").addEventListener("change", () => lastTrafikk().catch((e) => melding(e.message, "error")));

    $("logout-btn").onclick = () => Auth.logout();
    (async () => {
      const user = await Auth.requireUser();
      if (!user) return;
      const p = await Auth.loadProfile();
      await Auth.syncTheme();
      if (p?.role !== "admin") { location.replace(Auth.url("panel.html")); return; }
      $("user-name").textContent = p.full_name || user.email;
      $("user-org").textContent = p.organization || "";
      typeEndret();
      try { localStorage.setItem("arros-ikke-tell", "1"); } catch (e) {}
      try { await Promise.all([last(), lastBrukere(), lastTrafikk(), lastKvalitet()]); } catch (e) { melding(e.message, "error"); }
      document.body.classList.remove("loading");
    })();
  
