// Lager ROS-analysen som Word-fil (.docx) i nettleseren. Krever docx-biblioteket (global «docx»),
// som lastes først når kunden velger Word.
(function () {
  const S_NAVN = ["", "Usannsynlig", "Lite sannsynlig", "Mindre sannsynlig", "Sannsynlig", "Svært sannsynlig"];
  const K_NAVN = ["", "Ufarlig", "En viss fare", "Farlig", "Kritisk", "Katastrofalt"];
  const sone = (s, k) => (s * k >= 12 ? "rød" : s * k >= 5 ? "gul" : "grønn");
  const FARGE = { grønn: "CFEEDD", gul: "FBE7BF", rød: "F6C9CA" };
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

  function dataUrlTilBytes(url) {
    const b64 = url.split(",")[1] || "";
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const bildeStorrelse = (url) => new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok({ w: img.naturalWidth || 300, h: img.naturalHeight || 150 });
    img.onerror = () => ok({ w: 300, h: 150 });
    img.src = url;
  });

  async function lag(row, versjon, valg = {}) {
    const D = window.docx;
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType,
      AlignmentType, ImageRun, PageOrientation, Footer, PageNumber, BorderStyle, ExternalHyperlink, LevelFormat } = D;

    const font = valg.font || "Calibri";
    const medRammer = valg.rammer !== false;
    const medDsb = !!valg.dsb;
    const utenDsb = (t) => (medDsb ? t : String(t).replace(window.RosRender.DSB_RE, "").trim());
    const e = row.event || {};
    const r = row.result || {};
    const hs = r.hendelser || [];
    const dato = window.RosRender.dato;
    const periode = e.dato_til && e.dato_til !== e.dato_fra ? `${dato(e.dato_fra)} – ${dato(e.dato_til)}` : dato(e.dato_fra);
    const typeTxt = e.arrtype ? (e.arrtype === "Musikkarrangement" ? "Musikkarrangement" : e.arrtype === "Idrettsarrangement" ? `Idrett: ${e.idrett?.undertype_navn || ""}` : e.arrtype === "Løp, ritt og renn" ? `Løp: ${e.lop?.undertype_navn || ""}` : e.arrtype === "Byfest, messe og marked" ? e.bmm?.undertype_navn || "Byfest, messe og marked" : e.annen_type || "Arrangement") : e.type || "";
    const idag = new Date().toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" });

    // ---------- små hjelpere ----------
    const p = (tekst, o = {}) => new Paragraph({ spacing: { after: 120 }, ...o, children: [new TextRun({ text: String(tekst ?? ""), ...(o.run || {}) })] });
    const liten = (tekst) => p(tekst, { keepNext: true, run: { size: 18, color: "555555" } });
    // Tabeller holdes samlet på én side (hvert avsnitt i cellene er «hold med neste»).
    // Unntaket er den lange tiltakstabellen, som får dele seg mellom rader med gjentatt overskriftsrad.
    let holdSammen = true;
    let kap = 0;
    const h1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 360, after: 160 },
      children: [new TextRun({ text: `${String(++kap).padStart(2, "0")}  `, color: "2F6FB0" }), new TextRun(t)] });
    const h2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 200, after: 100 }, children: [new TextRun(t)] });
    const punkt = (t, hold = false) => new Paragraph({ numbering: { reference: "punkt", level: 0 }, keepNext: hold, spacing: { after: 60 }, children: [new TextRun(String(t))] });
    // Korte lister holdes samlet (alle punkter unntatt det siste er «hold med neste»).
    const punkter = (xs) => (xs?.length ? xs.map((x, i) => punkt(x, xs.length <= 12 && i < xs.length - 1)) : [p("–")]);
    // Uten rammer: bare tynne vannrette linjer mellom radene, ingen loddrette streker eller ramme rundt.
    const kant = { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB" };
    const ingen = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const kanter = medRammer ? { top: kant, bottom: kant, left: kant, right: kant }
      : { top: { ...kant, color: "D5D5D5" }, bottom: { ...kant, color: "D5D5D5" }, left: ingen, right: ingen };
    const celle = (innhold, o = {}) => new TableCell({
      borders: kanter, margins: { top: 60, bottom: 60, left: 90, right: 90 },
      shading: o.fyll ? { type: ShadingType.CLEAR, color: "auto", fill: o.fyll } : undefined,
      width: o.bredde ? { size: o.bredde, type: WidthType.PERCENTAGE } : undefined,
      columnSpan: o.span,
      verticalAlign: o.vAlign,
      children: Array.isArray(innhold) ? (innhold.length ? innhold : [new Paragraph("")])
        : [new Paragraph({ keepNext: o.hold ?? holdSammen, alignment: o.midt ? AlignmentType.CENTER : undefined, children: [new TextRun({ text: String(innhold ?? ""), bold: o.fet, size: o.str })] })],
    });
    const hode = (titler, bredder) => new TableRow({ tableHeader: true, cantSplit: true,
      children: titler.map((t, i) => celle(t, { fet: true, fyll: "E8EDF3", bredde: bredder?.[i], str: 18 })) });
    const tabell = (rader) => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: rader });
    const risiko = (s, k) => celle(`${s * k}`, { fyll: FARGE[sone(s, k)], midt: true, fet: true });
    const tiltakCelle = (xs) => celle((xs || []).map((t) => new Paragraph({ numbering: { reference: "punkt", level: 0 }, spacing: { after: 40 },
      children: [new TextRun({ text: utenDsb(t.tiltak), size: 18 }), ...(medDsb && t.dsb ? [new TextRun({ text: `  ${t.dsb}`, size: 16, color: "777777" })] : [])] })));

    // ---------- forside ----------
    const forside = [];
    forside.push(new Paragraph({ spacing: { before: 2400 } }));
    if (row.logo_data) {
      const { w, h } = await bildeStorrelse(row.logo_data);
      const skala = Math.min(1, 380 / w, 190 / h);
      const type = /image\/png/.test(row.logo_data) ? "png" : "jpg";
      forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
        children: [new ImageRun({ type, data: dataUrlTilBytes(row.logo_data), transformation: { width: Math.round(w * skala), height: Math.round(h * skala) } })] }));
    }
    forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: e.navn || row.title || "", bold: true, size: 56 })] }));
    if (!row.logo_data && e.arrtype === "Musikkarrangement" && e.artister?.length && e.artister.join(" · ") !== e.navn)
      forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: e.artister.join(" · "), size: 28, color: "444444" })] }));
    forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300, after: 400 }, children: [new TextRun({ text: "Risiko- og sårbarhetsanalyse", size: 36 })] }));
    const meta = [[e.adresse?.tekst, periode], [e.ansvarlig_selskap, e.ansvarlig_person]].map((x) => x.filter(Boolean).join(" · ")).filter(Boolean);
    meta.forEach((m) => forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: m, size: 22, color: "444444" })] })));
    forside.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900 }, children: [new TextRun({ text: `Versjon ${versjon} · ${idag}`, size: 22, color: "444444" })] }));

    // ---------- innhold ----------
    const inn = [];
    // Arrangementet
    inn.push(h1("Arrangementet"));
    const fakta = [
      ["Ansvarlig selskap", e.ansvarlig_selskap], ["Ansvarlig person", e.ansvarlig_person], ["Type", typeTxt], ["Dato", periode],
      ["Sted", [e.adresse?.tekst, e.omrade, e.adresse?.kommune ? e.adresse.kommune + " kommune" : ""].filter(Boolean).join(", ")],
      ["Publikum (maks samtidig)", e.publikum ? Number(e.publikum).toLocaleString("nb-NO") : ""], ["Miljø", e.miljo],
      ["Målgruppe", e.malgruppe], ["Aldersgrense", e.aldersgrense], ["Alkoholservering", e.alkohol], ["Befaring", e.befaring],
      ["Artister", e.artister?.length ? e.artister.join(", ") : ""],
      ...((sp) => sp ? [[e.lop ? "Løpet" : e.bmm ? "Arrangementet" : "Idrett eller gren", sp.gren],
        [e.lop ? "Deltakere" : e.bmm ? "Boder, stands eller utstillere" : "Utøvere / deltakere", e.bmm && !sp.utovere ? "" : Number(sp.utovere || 0).toLocaleString("nb-NO")],
        [e.bmm ? "Inngang" : "Nivå", sp.niva], ["Program", sp.program], ...(sp.ekstra || []).map((f) => [f.navn, f.verdi])] : [])(e.idrett || e.lop || e.bmm),
    ].filter(([, v]) => v);
    inn.push(tabell(fakta.map(([k, v]) => new TableRow({ cantSplit: true, children: [celle(k, { fet: true, bredde: 28, fyll: "F4F6F8" }), celle(v, { bredde: 72 })] }))));
    // Stedsprofil fra «Mine steder», slik den var da analysen ble laget.
    const spRader = RosRender.stedRader(e.sted_profil);
    if (spRader.length) {
      inn.push(h2(`Stedsprofil: ${e.sted_profil.navn}`));
      inn.push(p("Beskrivelsen av stedet er lagret av arrangøren og brukt i analysen.", { run: { italics: true, size: 18 } }));
      inn.push(tabell(spRader.map(([k, v]) => new TableRow({ cantSplit: true, children: [celle(k, { fet: true, bredde: 28, fyll: "F4F6F8" }), celle(v, { bredde: 72 })] }))));
    }

    // Sammendrag
    const teller = (etter) => { const c = { rød: 0, gul: 0, grønn: 0 }; hs.forEach((h) => c[etter ? sone(h.s_etter, h.k_etter) : sone(h.s, h.k)]++); return c; };
    const f = teller(false), a = teller(true);
    const antallTiltak = hs.reduce((n, h) => n + (h.risikoreduserende || []).length + (h.konsekvensreduserende || []).length, 0);
    inn.push(h1("Sammendrag"));
    inn.push(p(r.sammendrag));
    inn.push(tabell([
      hode(["Uønskede hendelser", "Røde uten tiltak", "Røde etter tiltak", "Tiltak iverksatt"]),
      new TableRow({ cantSplit: true, children: [hs.length, f.rød, a.rød, antallTiltak].map((x) => celle(String(x), { midt: true, fet: true, str: 28 })) }),
    ]));
    inn.push(h2("Forslag til akseptert risikonivå"));
    inn.push(liten(medDsb ? "DSB 2.1.2 – må fastsettes av arrangementsledelsen" : "Må fastsettes av arrangementsledelsen"));
    inn.push(p(r.akseptert_risikoniva));
    const storste = window.RosRender.storsteRisikoer(r);
    if (storste.length) {
      inn.push(h2("De største risikoene"));
      storste.forEach((h) => inn.push(punkt(`${h.nr}. ${h.hendelse} – uten tiltak ${h.s * h.k}, etter tiltak ${h.s_etter * h.k_etter}`)));
    }

    // Metode
    inn.push(h1("Metode og kilder"));
    inn.push(p("Analysen følger metodikken i DSBs Veileder for sikkerhet ved store arrangementer (Direktoratet for samfunnssikkerhet og beredskap, 2017), kap. 2 «Risikovurdering og sikkerhetsplanlegging». Hendelsene er først vurdert uten tiltak. Deretter er tiltak delt i risikoreduserende og konsekvensreduserende, og restrisiko er vurdert."));
    inn.push(p(`Kunstig intelligens (AI) er brukt til å hente inn data og gjøre research, blant annet om ${e.arrtype === "Musikkarrangement" ? "artistene" : e.arrtype === "Idrettsarrangement" ? "idretten og deltakerne" : e.arrtype === "Løp, ritt og renn" ? "løpet, traseen og deltakerne" : e.arrtype === "Byfest, messe og marked" ? "arrangementet og publikum" : "arrangementstypen"}, arrangementsstedet og datoen, og til å sette opp forslag til uønskede hendelser, vurderinger og tiltak. Alle vurderinger av sannsynlighet, konsekvens, tiltak og restrisiko er gjennomlest og vedtatt av mennesker.`));
    inn.push(tabell([hode(["", "Sannsynlighet (S)", "Konsekvens (K)"], [10, 45, 45]),
      ...[1, 2, 3, 4, 5].map((i) => new TableRow({ cantSplit: true, children: [celle(String(i), { midt: true, fet: true }), celle(S_NAVN[i]), celle(K_NAVN[i])] }))]));
    inn.push(liten("Risiko = S × K. Grønn 1–4: overvåkes. Gul 5–10: skal håndteres. Rød 12–25: skal elimineres eller reduseres, normalt ikke akseptabelt."));
    inn.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "Kilde: ", size: 18 }), new ExternalHyperlink({
      link: "https://www.dsb.no/siteassets/rapporter-og-publikasjoner/veileder/veileder-for-sikkerhet-ved-store-arrangementer.pdf",
      children: [new TextRun({ text: "DSB – Veileder for sikkerhet ved store arrangementer (PDF)", style: "Hyperlink", size: 18 })] })] }));

    // Research
    const res = row.research || {};
    const deler = [["arrangement", e.arrtype === "Musikkarrangement" ? "Artister og publikum" : e.arrtype === "Idrettsarrangement" ? "Idretten og deltakerne" : e.arrtype === "Løp, ritt og renn" ? "Løpet og deltakerne" : e.arrtype === "Byfest, messe og marked" ? "Arrangementet og publikum" : "Arrangementstypen"], ["lokasjon", "Stedet"], ["dato", "Dato, årstid og vær"], ["samtidig", "Samtidige hendelser"]]
      .filter(([k]) => res[k]?.tekst);
    if (deler.length) {
      inn.push(h1("Research fra nettsøk"));
      inn.push(liten(`Det er søkt på nettet om ${deler.map(([, t]) => t.toLowerCase()).join(", ")}. Kontroller opplysningene mot kildene.`));
      for (const [k, t] of deler) {
        inn.push(h2(t));
        String(res[k].tekst).replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#+\s*/gm, "").split(/\n+/).map((l) => l.trim()).filter(Boolean)
          .forEach((l) => inn.push(l.startsWith("- ") ? punkt(l.slice(2)) : p(l)));
        const kilder = (res[k].kilder || []).filter((c) => /^https?:\/\//i.test(c.url || ""));
        if (kilder.length) inn.push(new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: "Kilder: ", size: 18 }),
          ...kilder.flatMap((c, i) => [...(i ? [new TextRun({ text: " · ", size: 18 })] : []),
            new ExternalHyperlink({ link: c.url, children: [new TextRun({ text: c.title || c.url, style: "Hyperlink", size: 18 })] })])] }));
      }
    }

    // Oppdateringer (ny research etter at analysen ble laget)
    const opp = (row.result?.oppdateringer || []).slice().reverse();
    if (opp.length) {
      inn.push(h1("Oppdateringer"));
      inn.push(liten("Analysen er oppdatert med ny research etter at den ble laget. Hendelser som ble påvirket, er vurdert på nytt."));
      const hsAlle = row.result?.hendelser || [];
      const navnNr = (n) => hsAlle.find((h) => h.nr === n)?.hendelse || "";
      for (const o of opp) {
        const dato = new Date(o.tidspunkt).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" });
        inn.push(h2(`Oppdatert ${dato}${typeof o.dager_til === "number" && o.dager_til >= 0 ? ` (${o.dager_til} dager før arrangementet)` : ""}`));
        if (o.oppsummering) inn.push(p(o.oppsummering));
        if (o.artister?.lagt_til?.length) inn.push(p(`Artister lagt til: ${o.artister.lagt_til.join(", ")}.`));
        if (o.artister?.fjernet?.length) inn.push(p(`Artister fjernet: ${o.artister.fjernet.join(", ")}.`));
        if ((o.endret || []).length) { inn.push(p("Vurdert på nytt:")); o.endret.forEach((n) => inn.push(punkt(`${n}. ${navnNr(n)}${o.hvorfor?.[n] ? ` – ${o.hvorfor[n]}` : ""}`))); }
        else inn.push(p("Ingen hendelser ble endret."));
        if ((o.lagt_til || []).length) { inn.push(p("Nye hendelser:")); o.lagt_til.forEach((n) => inn.push(punkt(`${n}. ${navnNr(n)}`))); }
        String(o.funn?.tekst || "").replace(/\*\*(.+?)\*\*/g, "$1").split(/\n+/).map((l) => l.trim()).filter(Boolean)
          .forEach((l) => inn.push(l.startsWith("- ") ? punkt(l.slice(2)) : p(l)));
      }
    }

    // Profiler
    const pp = row.profiler?.publikumsprofil;
    if (pp && Object.keys(pp).length) {
      const erLop = e.arrtype === "Løp, ritt og renn";
      const erIdrett = e.arrtype === "Idrettsarrangement";
      const erBmm = e.arrtype === "Byfest, messe og marked";
      inn.push(h1(erIdrett || erLop ? "Publikums- og deltakerprofil" : erBmm ? "Publikumsprofil" : "Publikums- og artistprofil"));
      inn.push(liten(erLop ? "Publikumsprofilen er etter DSB-veilederen, vedlegg 3. Deltakerprofilen er laget for løpet." : erIdrett ? "Publikumsprofilen er etter DSB-veilederen, vedlegg 3. Lag- og deltakerprofilene er laget for idrettsarrangementet."
        : erBmm ? "Etter DSB-veilederen, vedlegg 3."
        : "Etter DSB-veilederen, vedlegg 3 (publikumsprofil) og vedlegg 4 (artistprofil)."));
      const kv = (obj, skip = []) => tabell(Object.entries(obj || {}).filter(([k, v]) => !skip.includes(k) && v)
        .map(([k, v]) => new TableRow({ cantSplit: true, children: [celle(NAVN[k] || k, { fet: true, bredde: 32, fyll: "F4F6F8" }), celle(v, { bredde: 68 })] })));
      inn.push(h2("Publikumsprofil")); inn.push(kv(pp));
      for (const ap of row.profiler.artistprofiler || []) { inn.push(h2(`Artistprofil: ${ap.artist}`)); inn.push(kv(ap, ["artist"])); }
      for (const lp of row.profiler.lagprofiler || []) { inn.push(h2(`Lag- og supporterprofil: ${lp.navn}`)); inn.push(kv(lp, ["navn"])); }
      for (const dp of row.profiler.deltakerprofiler || []) { inn.push(h2(`Deltakerprofil: ${dp.navn}`)); inn.push(kv(dp, ["navn"])); }
    }

    // Risikomatrise
    const matrise = (etter) => {
      const rader = [];
      for (let s = 5; s >= 1; s--) {
        rader.push(new TableRow({ cantSplit: true, children: [celle(String(s), { fet: true, midt: true, bredde: 8, hold: true }),
          ...[1, 2, 3, 4, 5].map((k) => celle(hs.filter((h) => (etter ? h.s_etter : h.s) === s && (etter ? h.k_etter : h.k) === k).map((h) => h.nr).join(", "),
            { fyll: FARGE[sone(s, k)], midt: true, bredde: 18.4, str: 18, hold: true }))] }));
      }
      rader.push(new TableRow({ cantSplit: true, children: [celle("S / K", { midt: true, str: 16 }), ...[1, 2, 3, 4, 5].map((k) => celle(String(k), { fet: true, midt: true }))] }));
      return tabell(rader);
    };
    inn.push(h1("Risikomatrise"));
    inn.push(h2(`Uten tiltak (${f.rød} røde · ${f.gul} gule · ${f.grønn} grønne)`)); inn.push(matrise(false));
    inn.push(h2(`Etter tiltak – restrisiko (${a.rød} røde · ${a.gul} gule · ${a.grønn} grønne)`)); inn.push(matrise(true));
    inn.push(liten("Tallene i cellene er hendelsesnummer. Loddrett: sannsynlighet. Vannrett: konsekvens."));

    // Tiltak og restrisiko
    inn.push(h1("Tiltak og restrisiko"));
    inn.push(liten("Risikoreduserende tiltak er forebyggende og senker sannsynligheten. Konsekvensreduserende tiltak er skadebegrensende og senker konsekvensen hvis hendelsen likevel skjer."));
    holdSammen = false;
    inn.push(tabell([
      hode(["Nr", "Hendelse", "Risikoreduserende", "Konsekvensreduserende", "Før", "Etter", "Kommentar"], [5, 18, 24, 24, 7, 7, 15]),
      ...hs.map((h) => new TableRow({ cantSplit: true, children: [
        celle(String(h.nr), { midt: true }),
        celle([new Paragraph({ children: [new TextRun({ text: h.hendelse, bold: true, size: 18 })] }),
          new Paragraph({ children: [new TextRun({ text: [h.kategori, h.fase, h.omrade].filter(Boolean).join(" · "), size: 16, color: "666666" })] })]),
        tiltakCelle(h.risikoreduserende), tiltakCelle(h.konsekvensreduserende),
        risiko(h.s, h.k), risiko(h.s_etter, h.k_etter),
        celle(h.kommentar, { str: 16 }),
      ] })),
    ]));
    holdSammen = true;

    // Sanitet
    const san = row.sanitet;
    if (san && san.total !== undefined) {
      const an = san.anbefaling || {};
      inn.push(h1("Sanitetsberedskap"));
      inn.push(liten(`Beregnet etter DSB-veilederen, vedlegg 2, bilag B. Totalt ${san.total} poeng. Beregningen gjelder bare publikum. ${row.profiler?.deltakersanitet ? "Sanitet for deltakerne er vurdert for seg under. Sanitet for mannskap og frivillige kommer i tillegg." : "Sanitet for artister, utøvere, mannskap og frivillige kommer i tillegg og må vurderes for seg."}`));
      inn.push(tabell([hode(["Førstehjelpere / sanitet", "Ambulanser", "Leger", "Sykepleiere"]),
        new TableRow({ cantSplit: true, children: [an.forstehjelpere, an.ambulanser, an.leger, an.sykepleiere].map((x) => celle(String(x ?? ""), { midt: true, fet: true, str: 28 })) })]));
      const v = san.kundevalg;
      if (v) inn.push(p(v.valg === "anbefalt" ? "Arrangøren legger veilederens anbefaling til grunn."
        : `Arrangøren planlegger ${v.valg === "faerre" ? "færre" : "flere"} enn anbefalt: ${v.ambulanser !== undefined ? `${v.ambulanser} ambulanser, ${v.forstehjelpere} førstehjelpere, ${v.leger} leger og ${v.sykepleiere} sykepleiere` : `${v.antall} sanitetspersonell`}. Begrunnelse: ${v.begrunnelse}`, { keepNext: true, spacing: { before: 160, after: 120 } }));
      (san.merknader || []).forEach((m) => inn.push(punkt(m, true)));
      inn.push(tabell([hode(["", "Faktor", "Vurdering", "Poeng"], [6, 30, 54, 10]),
        ...(san.linjer || []).map((l) => new TableRow({ cantSplit: true, children: [celle(l.faktor, { midt: true }), celle(l.navn),
          celle([new Paragraph({ keepNext: holdSammen, children: [new TextRun({ text: window.RosRender.faktorTekst(l, e.arrtype), size: 18 })] }), new Paragraph({ keepNext: holdSammen, children: [new TextRun({ text: l.begrunnelse || "", size: 16, color: "666666" })] }),
            ...(l.faktor === "A" && e.arrtype && e.arrtype !== "Musikkarrangement" ? [new Paragraph({ keepNext: holdSammen, children: [new TextRun({ text: "DSB-tabellen har bare musikk- og festivaltyper under faktor A. Typen er derfor valgt ut fra publikumsatferd og risiko, og poengene følger DSB-valget i parentes.", size: 16, italics: true, color: "666666" })] })] : [])]),
          celle(String(l.poeng), { midt: true })] }))]));
    }
    // Egen sanitetsvurdering for deltakerne (løp, ritt og renn)
    const ds = row.profiler?.deltakersanitet;
    if (ds) {
      inn.push(h2("Sanitet for deltakerne"));
      inn.push(liten(`Egen vurdering, i tillegg til sanitet for publikum.${ds.grunnlag ? " " + ds.grunnlag : ""}`));
      inn.push(tabell([hode(["Førstehjelpere / sanitet", "Ambulanser", "Leger", "Sykepleiere"]),
        new TableRow({ cantSplit: true, children: [ds.forstehjelpere, ds.ambulanser, ds.leger, ds.sykepleiere].map((x) => celle(String(x ?? ""), { midt: true, fet: true, str: 28 })) })]));
      if (ds.poster?.length) inn.push(tabell([hode(["Post", "Bemanning", "Utstyr"], [30, 35, 35]),
        ...ds.poster.map((x) => new TableRow({ cantSplit: true, children: [celle(x.sted), celle(x.bemanning), celle(x.utstyr)] }))]));
      if (ds.begrunnelse) inn.push(p(ds.begrunnelse, { spacing: { before: 160, after: 120 } }));
      inn.push(p(window.RosRender.DS_MERKNAD, { run: { bold: true }, spacing: { before: 120, after: 120 } }));
      const kv = ds.kundevalg;
      if (kv) inn.push(p(kv.valg === "anbefalt" ? "Arrangøren legger anbefalingen til grunn."
        : `Arrangøren planlegger ${kv.valg === "faerre" ? "færre" : "flere"} enn anbefalt: ${kv.forstehjelpere} førstehjelpere, ${kv.sykepleiere} sykepleiere, ` +
          `${kv.leger} leger og ${kv.ambulanser} ambulanser. Begrunnelse: ${kv.begrunnelse}`, { spacing: { before: 120, after: 120 } }));
    }

    // Forutsetninger
    // «Neste steg» er bare til arrangøren og eksporteres ikke.
    inn.push(h1("Forutsetninger og avgrensninger"));
    inn.push(h2("Forutsetninger")); inn.push(...punkter(r.forutsetninger));
    inn.push(h2("Avgrensninger")); inn.push(...punkter(r.avgrensninger));

    // Konklusjon
    inn.push(h1("Konklusjon"));
    window.RosRender.konklusjon(row).split(/\n+/).filter(Boolean).forEach((l) => inn.push(p(l)));

    const fot = new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
      new TextRun({ text: `ROS-analyse – ${e.navn || row.title} · Versjon ${versjon} · Side `, size: 16, color: "777777" }),
      new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "777777" }),
    ] })] });

    const doc = new Document({
      creator: e.ansvarlig_selskap || "", title: `ROS-analyse – ${e.navn || row.title}`, description: `Versjon ${versjon}`,
      styles: { default: { document: { run: { font, size: 21 } }, title: { run: { font } },
        heading1: { run: { font } }, heading2: { run: { font } }, heading3: { run: { font } } } },
      numbering: { config: [{ reference: "punkt", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] }] },
      sections: [
        { properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: forside },
        { properties: { page: { margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
          footers: { default: fot }, children: inn },
      ],
    });
    return Packer.toBlob(doc);
  }

  // Engelsk sammendrag på ett A4-ark (samme innhold som PDF-varianten i RosRender.engelskArk). x = et lagret sammendrag.
  async function engelsk(row, x, valg = {}) {
    const D = window.docx;
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType, ImageRun, BorderStyle } = D;
    const R = window.RosRender;
    const font = valg.font || "Calibri";
    const medRammer = valg.rammer !== false;
    const d = R.engelskData(row, x), t = d.tekst, rigg = d.type === "rigg";
    const SZ = 18; // 9 pt
    const run = (text, o = {}) => new TextRun({ text: String(text ?? ""), size: SZ, ...o });
    const para = (barn, o = {}) => new Paragraph({ spacing: { after: 60 }, ...o, children: Array.isArray(barn) ? barn : [run(barn)] });
    const h2 = (text) => new Paragraph({ keepNext: true, spacing: { before: 180, after: 60 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "999999", space: 1 } }, children: [run(text, { bold: true, size: 22 })] });
    const kant = medRammer ? { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" } : { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const bunn = { style: BorderStyle.SINGLE, size: 4, color: medRammer ? "CCCCCC" : "DDDDDD" };
    const celle = (barn, o = {}) => new TableCell({ margins: { top: 40, bottom: 40, left: 80, right: 80 },
      borders: { top: kant, left: kant, right: kant, bottom: bunn }, ...o,
      children: Array.isArray(barn) ? barn : [para(barn, { spacing: { after: 0 } })] });
    const hode = (text) => celle([para([run(text, { bold: true, size: 16 })], { spacing: { after: 0 } })], { shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F1F1" } });
    const FARGE_EN = { grønn: "CFEEDD", gul: "FBE7BF", rød: "F6C9CA" };
    const risiko = (s, k) => celle([para([run(String(s * k), { bold: true }), run(`  L${s}×C${k}`, { size: 15, color: "555555" })],
      { alignment: AlignmentType.CENTER, spacing: { after: 0 } })], { shading: { type: ShadingType.CLEAR, color: "auto", fill: FARGE_EN[sone(s, k)] } });
    const midt = (v) => celle([para(String(v ?? "–"), { alignment: AlignmentType.CENTER, spacing: { after: 0 } })]);

    const inn = [];
    const topp = [para([run(R.ENGELSK_TYPE[d.type].over.toUpperCase(), { size: 15, color: "555555" })], { spacing: { after: 20 } }),
      para([run(d.tittel, { bold: true, size: 34 })], { spacing: { after: 80 } })];
    if (row.logo_data) {
      const { w, h } = await bildeStorrelse(row.logo_data);
      const skala = Math.min(170 / w, 68 / h, 1);
      const type = /image\/png/.test(row.logo_data) ? "png" : "jpg";
      const logo = new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ type, data: dataUrlTilBytes(row.logo_data),
        transformation: { width: Math.round(w * skala), height: Math.round(h * skala) } })] });
      const ingen = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
      const b = { top: ingen, bottom: ingen, left: ingen, right: ingen };
      inn.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [7000, 3200], rows: [new TableRow({ children: [
        new TableCell({ borders: b, children: topp }), new TableCell({ borders: b, children: [logo] })] })] }));
    } else inn.push(...topp);

    const fakta = R.engelskFakta(d);
    inn.push(para(fakta.flatMap(([k, v], i) => [run(`${k}: `, { bold: true }), run(v + (i < fakta.length - 1 ? "    " : ""))]), { spacing: { after: 60 } }));

    inn.push(h2(rigg ? "About the event and the site" : "About the event"), para(t.event_summary));
    if (t.omfang) inn.push(h2("Risk assessment at a glance"), para(R.engelskOmfang(t.omfang, d.type)));
    inn.push(h2(rigg ? "Key rigging risks and how they are managed" : "Key residual risks and how they are managed"));
    inn.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [450, 6950, 1400, 1400], rows: [
      new TableRow({ tableHeader: true, children: [hode("#"), hode("Event and key measures"), hode("Risk before measures"), hode("Risk after measures")] }),
      ...d.topp.map((h) => new TableRow({ cantSplit: true, children: [celle(String(h.nr)),
        celle([para([run(h.title, { bold: true })], { spacing: { after: 20 } }), para(h.explanation, { spacing: { after: 0 } })]),
        risiko(h.s, h.k), risiko(h.s_etter, h.k_etter)] })),
    ] }));
    inn.push(para([run(R.ENGELSK_SKALA, { size: 15, color: "444444" })], { spacing: { before: 40, after: 40 } }));

    if (rigg) {
      if (t.site_safety) inn.push(h2("Safety on site"), para(t.site_safety));
      inn.push(h2("In an emergency"), para([run(R.ENGELSK_NODNUMMER, { bold: true }), run(t.emergency ? " " + t.emergency : "")]));
    } else if (d.sanitet) {
      inn.push(h2("Medical cover"));
      const kol = ["", "Recommended¹", ...(d.sanitet.planlagt ? ["Planned"] : []), ...(d.deltakere ? ["Participants²"] : [])];
      const navn = ["Ambulances", "First aiders", "Doctors", "Nurses"];
      inn.push(new Table({ width: { size: 60, type: WidthType.PERCENTAGE }, rows: [
        new TableRow({ children: kol.map((k) => hode(k)) }),
        ...navn.map((n, i) => new TableRow({ children: [celle(n), midt(d.sanitet.anbefalt?.[i]),
          ...(d.sanitet.planlagt ? [midt(d.sanitet.planlagt[i])] : []), ...(d.deltakere ? [midt(d.deltakere[i])] : [])] })),
      ] }));
      inn.push(para(`${t.medical_summary}${d.sanitet.antall ? ` Planned medical staff in total: ${d.sanitet.antall}.` : ""}${d.sanitet.enhet ? " A dedicated medical unit with extra equipment is recommended." : ""}`,
        { spacing: { before: 80, after: 60 } }));
    }
    if (!rigg && t.security_organisation) inn.push(h2("Security organisation"), para(t.security_organisation));
    const fot = "Summary of the Norwegian risk and vulnerability analysis (ROS), prepared " + d.generert +
      " with Arros. The full Norwegian analysis is the governing document." +
      (!rigg && d.sanitet ? ` ¹ Recommended by the Norwegian DSB guide for major events (appendix 2, ${d.sanitet.poeng} points).` : "") +
      (!rigg && d.deltakere ? " ² Separate recommendation for participants." : "");
    inn.push(new Paragraph({ spacing: { before: 200 }, border: { top: { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC", space: 2 } },
      children: [run(fot, { size: 15, color: "444444" })] }));

    const doc = new Document({
      creator: d.arrangor, title: `${R.ENGELSK_TYPE[d.type].navn} safety summary – ${d.tittel}`,
      styles: { default: { document: { run: { font, size: SZ } } } },
      sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 794, bottom: 794, left: 794, right: 794 } } }, children: inn }],
    });
    return Packer.toBlob(doc);
  }

  window.RosWord = { lag, engelsk };
})();
