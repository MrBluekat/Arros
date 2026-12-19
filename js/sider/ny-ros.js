// Skriptet til ny-ros.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    let analysisId = new URLSearchParams(location.search).get("id");
    let questions = [];
    let sted = null;
    const artister = [];
    let researchPromise = null;

    function show(step) {
      [1, 2, 3, 4].forEach((n) => {
        $("step-" + n).classList.toggle("hidden", n !== step);
        $("st-" + n).classList.toggle("active", n === step);
        $("st-" + n).classList.toggle("done", n < step);
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    function globalError(msg) { const n = $("global-notice"); n.textContent = msg; n.classList.remove("hidden"); }

    // ---------- Steg 1: type ----------
    // Arrangementstypen for analysen som er åpen (fra steg 1, eller fra den lagrede analysen ved fortsettelse).
    let arrtypeNaa = "";
    // Valget «gjennomført før» tilpasses typen: artister for musikk, lag og utøvere for idrett.
    // Eksempel i feltet for tidspunkt: per undertype når den har et eget, ellers per type, ellers et nøytralt eksempel.
    // Ny type: legg inn eksempel i TID_EKSEMPEL, og «tid» per undertype i js-filen for typen.
    const TID_EKSEMPEL = {
      Musikkarrangement: "F.eks. dørene åpner 17:00, siste artist slutter 23:30",
      Idrettsarrangement: "F.eks. portene åpner 17:00, start 18:00",
      [Lop.TYPE]: "F.eks. startområdet åpner 08:00, start 10:00, målgang stenger 15:00",
      [Bmm.TYPE]: "F.eks. åpent 10:00–18:00 alle dager",
    };
    // Typer som bruker skjemaboksen for undertyper (#box-idrett), og registeret for hver av dem.
    const SPORT = { Idrettsarrangement: Idrett, [Lop.TYPE]: Lop, [Bmm.TYPE]: Bmm };
    function settTidEksempel() {
      const type = document.querySelector('input[name="arrtype"]:checked')?.value;
      const u = SPORT[type] ? SPORT[type].finn($("f-iu").value) : null;
      $("f-tid").placeholder = u?.tid || TID_EKSEMPEL[type] || "F.eks. åpent 10:00–18:00";
    }
    function settErfaringValg(type) {
      $("erf-andre").textContent = type === "Musikkarrangement" ? "Ja, men med andre artister"
        : type === "Idrettsarrangement" ? "Ja, men med andre lag eller utøvere"
        : type === Lop.TYPE ? "Ja, men med annen trasé eller andre distanser"
        : type === Bmm.TYPE ? "Ja, men med andre utstillere eller et annet program" : "Ja, men med andre aktører";
    }
    document.querySelectorAll('input[name="arrtype"]').forEach((r) => r.addEventListener("change", () => {
      if (!r.checked) return;
      settErfaringValg(r.value);
      arrtypeNaa = r.value; visElementer();
      $("box-artister").classList.toggle("hidden", r.value !== "Musikkarrangement");
      const sport = !!SPORT[r.value];
      $("box-idrett").classList.toggle("hidden", !sport);
      $("box-annen").classList.toggle("hidden", r.value !== "Annet");
      if (sport) oppsettSport(r.value);
      settLokasjon(r.value === Lop.TYPE);
      settMiljo(r.value === Bmm.TYPE);
      settTidEksempel();
      ({ Musikkarrangement: $("f-artist"), Idrettsarrangement: $("f-iu"), [Lop.TYPE]: $("f-iu"), [Bmm.TYPE]: $("f-iu"), Annet: $("f-annen") })[r.value].focus();
    }));

    // Byfest, messe og marked kan foregå både inne og ute, så der kan flere valg krysses av.
    function settMiljo(flere) {
      document.querySelectorAll('input[name="miljo"]').forEach((i) => {
        const type = flere ? "checkbox" : "radio";
        if (i.type === type) return;
        if (!flere) i.checked = false;
        i.type = type;
      });
      $("l-miljo").textContent = flere ? "Hvor foregår arrangementet? Velg alt som passer *" : "Hvor foregår arrangementet? *";
      $("h-miljo").classList.toggle("hidden", !flere);
    }
    const miljoVerdi = () => {
      const v = [...document.querySelectorAll('input[name="miljo"]:checked')].map((i) => i.value);
      return v.length ? v.map((x, i) => (i ? x.toLowerCase() : x)).join(v.length > 2 ? ", " : " og ").replace(/, ([^,]*)$/, " og $1") : undefined;
    };

    // For løp er stedet startområdet, og «Område på stedet» er traseen. Da skrives stedet bare én gang.
    const LOK = {
      vanlig: { sted: "Adresse eller sted *", stedPh: "Søk etter adresse, park, arena eller sted", stedHint: $("h-sted").textContent,
        omrade: "Område på stedet", omradePh: $("f-omrade").placeholder, omradeHint: $("h-omrade").textContent },
      lop: { sted: "Startområde *", stedPh: "Søk etter stedet der løpet starter, f.eks. Rådhusplassen", stedHint: "Velg fra listen, så Arros vet nøyaktig hvor løpet starter. Arros undersøker vær, terreng og kjente farer langs traseen.",
        omrade: "Hvor traseen går", omradePh: "Hovedtrekk, f.eks. rundt Nordmarka, eller langs fjorden og gjennom sentrum", omradeHint: "Valgfritt, men viktig. Arros bruker det til å finne tidligere løp og hendelser langs traseen." },
    };
    function settLokasjon(lop) {
      const t = lop ? LOK.lop : LOK.vanlig;
      $("l-sted").textContent = t.sted; $("f-sted").placeholder = t.stedPh; $("h-sted").textContent = t.stedHint;
      $("l-omrade").textContent = t.omrade; $("f-omrade").placeholder = t.omradePh; $("h-omrade").textContent = t.omradeHint;
      $("box-mal").classList.toggle("hidden", !lop);
    }
    let malSted = null;
    $("f-mal-samme").addEventListener("change", (e) => { $("box-mal-sok").classList.toggle("hidden", e.target.checked); if (!e.target.checked) $("f-malsted").focus(); });
    StedSok.attach($("f-malsted"), $("mal-list"), (s) => { malSted = s; });

    // Idrett og løp bruker samme skjemaboks. Undertype styrer de ekstra feltene; løp har i tillegg felles felter.
    let sportType = "";
    let punkter = {}; // stedsfelter med koordinater (løp)
    const sportReg = () => SPORT[sportType] || Idrett;
    function oppsettSport(type) {
      if (type === sportType) return;
      sportType = type;
      const lop = type === Lop.TYPE, bmm = type === Bmm.TYPE, reg = sportReg();
      $("l-iu").textContent = lop ? "Hva slags løp, ritt eller renn? *" : bmm ? "Hva slags byfest, messe eller marked? *" : "Hva slags idrettsarrangement? *";
      $("l-iutov").textContent = lop ? "Antall deltakere *" : bmm ? "Antall boder, stands eller utstillere" : "Antall utøvere eller deltakere *";
      $("f-iutov").placeholder = lop ? "Deltakere, ikke publikum" : bmm ? "Omtrentlig antall, 0 hvis ingen" : "Utøvere, ikke publikum";
      $("l-iniva").textContent = bmm ? "Inngang *" : "Nivå *";
      $("f-iprog").placeholder = lop ? "F.eks. start kl. 10, barneløp kl. 09, målgang til kl. 16"
        : bmm ? "F.eks. åpning kl. 12, konserter kl. 18–22" : "F.eks. én kamp kl. 18, eller heat 09–17 begge dager";
      $("f-iu").innerHTML = '<option value="">Velg …</option>' + reg.UNDERTYPER.map((u) => `<option value="${u.id}">${esc(u.navn)}</option>`).join("");
      $("f-iniva").innerHTML = '<option value="">Velg …</option>' + reg.NIVAER.map((n) => `<option>${esc(n)}</option>`).join("");
      $("f-iu").dispatchEvent(new Event("change"));
    }
    oppsettSport("Idrettsarrangement");
    $("f-iu").addEventListener("change", () => {
      const reg = sportReg();
      const u = reg.finn($("f-iu").value);
      $("f-iu-info").textContent = u ? u.info + "." : "Valget styrer hva Arros søker etter og hvilke risikoer som alltid vurderes.";
      $("f-igren").placeholder = u ? u.gren : "Velg type over først";
      settTidEksempel();
      const felter = (u ? (reg === Lop ? [...Lop.FELLES, ...u.felter] : u.felter) : []).filter((f) => !f.lokasjon);
      $("idrett-ekstra").innerHTML = felter.map((f) => `<div class="field"><label for="fi-${f.id}">${esc(f.navn)} <span class="small">(valgfritt)</span></label>` +
        (f.type === "valg" ? `<select id="fi-${f.id}" data-ifelt="${f.id}"><option value="">Velg …</option>${f.valg.map((v) => `<option>${esc(v)}</option>`).join("")}</select>`
          : f.type === "sted" ? `<div class="autocomplete"><input id="fi-${f.id}" data-ifelt="${f.id}" data-sted="1" maxlength="200" placeholder="${esc(f.ph || "")}" role="combobox" aria-autocomplete="list" aria-controls="fl-${f.id}"><ul id="fl-${f.id}" class="ac-list hidden" role="listbox"></ul></div>`
          : `<input id="fi-${f.id}" data-ifelt="${f.id}" ${f.type === "tall" ? 'type="number" min="0" step="1" inputmode="numeric"' : 'maxlength="200"'} placeholder="${esc(f.ph || "")}">`) + "</div>").join("");
      // Stedsfelter (start, mål, høyeste punkt) får stedsøk, så koordinatene kan brukes til vær og søk langs traseen.
      punkter = {};
      felter.filter((f) => f.type === "sted").forEach((f) => StedSok.attach($("fi-" + f.id), $("fl-" + f.id), (s) => {
        if (s) punkter[f.id] = { navn: f.navn, tekst: s.tekst, kommune: s.kommune, lat: s.lat, lon: s.lon }; else delete punkter[f.id];
      }));
    });

    // Artister som merkelapper
    function renderTags() {
      const box = $("tags-artister");
      box.querySelectorAll(".tag").forEach((t) => t.remove());
      artister.forEach((a, i) => {
        const t = document.createElement("span");
        t.className = "tag"; t.innerHTML = `${esc(a)} <button type="button" aria-label="Fjern ${esc(a)}">×</button>`;
        t.querySelector("button").onclick = () => { artister.splice(i, 1); renderTags(); };
        box.insertBefore(t, $("f-artist"));
      });
    }
    function addArtist(raw) {
      raw.split(",").map((s) => s.trim()).filter(Boolean).forEach((a) => {
        if (artister.length < 40 && !artister.some((x) => x.toLowerCase() === a.toLowerCase())) artister.push(a.slice(0, 100));
      });
      renderTags();
    }
    $("f-artist").addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addArtist(e.target.value); e.target.value = ""; }
      else if (e.key === "Backspace" && !e.target.value && artister.length) { artister.pop(); renderTags(); }
    });
    $("f-artist").addEventListener("blur", (e) => { if (e.target.value.trim()) { addArtist(e.target.value); e.target.value = ""; } });
    $("tags-artister").addEventListener("click", () => $("f-artist").focus());

    // Stedsøk
    StedSok.attach($("f-sted"), $("sted-list"), (s) => {
      sted = s;
      // Velger kunden et annet sted selv, brukes ikke lenger den lagrede stedsprofilen.
      if (lagretSted && (!s || s.lat !== lagretSted.adresse?.lat || s.lon !== lagretSted.adresse?.lon)) { lagretSted = null; $("f-lagret").value = ""; }
      const p = $("sted-picked");
      p.classList.toggle("hidden", !s);
      if (s) p.textContent = `✓ ${s.tekst}${s.kommune && !s.tekst.includes(s.kommune) ? " (" + s.kommune + ")" : ""}`;
    });

    // ---------- Lagrede steder («Mine steder» i kontrollpanelet) ----------
    let lagretSted = null, mineSteder = [];
    async function lastSteder() {
      try { mineSteder = await Steder.liste(); } catch { mineSteder = []; }
      $("box-lagret").hidden = !mineSteder.length;
      $("h-steder-tips").classList.toggle("hidden", mineSteder.length > 0);
      $("f-lagret").innerHTML = '<option value="">Nei, jeg beskriver stedet her</option>' +
        mineSteder.map((st) => `<option value="${st.id}">${esc(st.navn)}${st.adresse?.tekst && st.adresse.tekst !== st.navn ? " – " + esc(st.adresse.tekst) : ""}</option>`).join("");
    }
    $("f-lagret").addEventListener("change", () => {
      const st = mineSteder.find((x) => x.id === $("f-lagret").value);
      lagretSted = st || null;
      if (!st) return;
      sted = st.adresse; $("f-sted").value = st.adresse?.tekst || "";
      const p = $("sted-picked"); p.classList.remove("hidden");
      p.textContent = `✓ ${st.adresse.tekst}${st.adresse.kommune && !st.adresse.tekst.includes(st.adresse.kommune) ? " (" + st.adresse.kommune + ")" : ""} · lagret sted «${st.navn}»`;
      if (st.omrade && !$("f-omrade").value.trim()) $("f-omrade").value = st.omrade;
      // Miljø fra profilen. Flere valg krysses bare av når arrangementstypen tillater det (byfest, messe og marked).
      const valg = Steder.MILJO.filter((m) => (st.miljo || "").toLowerCase().includes(m.toLowerCase()));
      const bokser = [...document.querySelectorAll('input[name="miljo"]')];
      if (valg.length === 1 || bokser[0]?.type === "checkbox") bokser.forEach((i) => (i.checked = valg.includes(i.value)));
    });

    // Forklaring av sikkerhetsbefaring i et eget vindu, så skjemaet ikke flytter seg.
    // Innholdet tilpasses arrangementstypen. Ny type: legg inn en liste i BEFARING (se MALER.md).
    const BEFARING = {
      Musikkarrangement: [
        "innganger og utganger, og hvor mange de har plass til",
        "rømningsveier og hvor publikum kan samles ved en evakuering",
        "adkomst for ambulanse, brannbil og politi",
        "plassering av scene, scenebarrikader, miksepult, strøm og andre installasjoner",
        "hvor folk kan bli stående tett, for eksempel ved inngangen, foran scenen og ved toaletter og barer",
        "underlaget, og om det finnes skråninger, vann eller andre farer i terrenget",
        "hvordan området ser ut i mørket, og hvordan det tåler regn og vind",
      ],
      Idrettsarrangement: [
        "innganger og utganger, og hvor mange de har plass til",
        "rømningsveier og hvor publikum kan samles ved en evakuering",
        "adkomst for ambulanse, brannbil og politi",
        "tribuner, ståplasser og sperringer mellom publikum og banen",
        "skillet mellom hjemme- og bortesupportere, og hvor hver gruppe kommer inn og går ut",
        "hvor folk kan bli stående tett, for eksempel ved inngangene, kioskene og toalettene, og når arenaen tømmes",
        "hvordan anlegget ser ut i mørket, og hvordan det tåler regn, vind og glatt føre",
      ],
      [Lop.TYPE]: [
        "startområdet og målområdet: plass, sperringer og hvor publikum står",
        "hele traseen: underlag, bratte partier, vann og kryssinger med vei og jernbane",
        "hvor ambulanse og redning kommer fram langs traseen, og hvor skadde kan hentes ut",
        "plassering av matstasjoner, sanitetsposter og hjertestartere",
        "mobildekning og samband der traseen går i terreng",
        "hvor folk kan bli stående tett, for eksempel ved start, ved mål og på populære punkter langs traseen",
        "hvordan traseen er i mørket og i dårlig vær, særlig i terreng og på fjellet",
      ],
      [Bmm.TYPE]: [
        "innganger, utganger og alle veier inn til området, også der det ikke er billettkontroll",
        "rømningsveier og hvor publikum kan samles ved en evakuering, også fra haller og telt",
        "adkomst for ambulanse, brannbil og politi, også når gater er stengt og boder står tett",
        "plassering av boder, stands, scener, gass, strøm og aggregat, og avstanden mellom dem",
        "bredden på gangene mellom boder og stands, og hvor folk kan bli stående tett",
        "hvor kjøretøy kan komme inn i områder med mye folk, og hvor det trengs sperrer",
        "hvordan området ser ut i mørket, og hvordan det tåler regn, vind og glatt føre",
      ],
      Annet: [
        "innganger og utganger, og hvor mange de har plass til",
        "rømningsveier og hvor publikum kan samles ved en evakuering",
        "adkomst for ambulanse, brannbil og politi",
        "plassering av telt, scener, boder, strøm og andre installasjoner",
        "hvor folk kan bli stående tett, for eksempel ved inngangen, ved aktiviteter og ved toaletter",
        "underlaget, og om det finnes skråninger, vann eller andre farer i terrenget",
        "hvordan området ser ut i mørket, og hvordan det tåler regn og vind",
      ],
    };
    const BEFARING_SLUTT = { [Lop.TYPE]: "Helst gås eller kjøres hele traseen, sammen med de som skal ha ansvar for sikkerheten og sanitetstjenesten på arrangementsdagen." };
    $("btn-befaring").onclick = () => {
      const type = BEFARING[arrtypeNaa] ? arrtypeNaa : "Annet";
      $("befaring-innhold").innerHTML = `<p>En sikkerhetsbefaring betyr at noen med ansvar for sikkerheten har gått gjennom ${type === Lop.TYPE ? "start, mål og traseen" : "området"} og sett på dette:</p>` +
        `<ul>${BEFARING[type].map((x, i, a) => `<li>${esc(x)}${i < a.length - 1 ? ";" : "."}</li>`).join("")}</ul>` +
        `<p>${esc(BEFARING_SLUTT[type] || "Helst gjøres befaringen sammen med de som skal ha ansvar for sikkerheten på arrangementsdagen.")}</p>`;
      $("befaring-dialog").showModal();
    };
    $("befaring-ok").onclick = () => $("befaring-dialog").close();

    $("f-fra").addEventListener("change", (e) => { if (!$("f-til").value || $("f-til").value < e.target.value) $("f-til").value = e.target.value; });

    const sportData = () => {
      const d = { undertype: $("f-iu").value, gren: $("f-igren").value.trim(), utovere: Number($("f-iutov").value) || 0,
        niva: $("f-iniva").value, program: $("f-iprog").value.trim(),
        ekstra: Object.fromEntries([...document.querySelectorAll("[data-ifelt]")].map((el) => [el.dataset.ifelt, el.value.trim()])),
        punkter: Object.entries(punkter).map(([id, p]) => ({ id, ...p })) };
      if (sportType === Lop.TYPE) {
        // Start, mål og trasé fylles inn under «Lokasjon», men lagres som før i løpsfeltene.
        const pkt = (id, navn, s) => s && d.punkter.push({ id, navn, tekst: s.tekst, kommune: s.kommune, lat: s.lat, lon: s.lon });
        const samme = $("f-mal-samme").checked;
        d.ekstra.startsted = sted?.tekst || "";
        d.ekstra.malsted = samme ? "Samme som startområdet" : (malSted?.tekst || $("f-malsted").value.trim());
        d.ekstra.trase = $("f-omrade").value.trim();
        d.ekstra.flere_start = $("f-flerestart").value.trim();
        pkt("startsted", "Startområde", sted);
        if (!samme) pkt("malsted", "Målområde", malSted);
      }
      return d;
    };
    const arrTittel = (t) => t === "Musikkarrangement" ? "Artistene" : t === "Idrettsarrangement" ? "Idretten og deltakerne" : t === Lop.TYPE ? "Løpet og deltakerne" : t === Bmm.TYPE ? "Arrangementet og publikum" : "Arrangementstypen";
    $("step-1").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("err-1"); err.textContent = "";
      if ($("f-artist").value.trim()) { addArtist($("f-artist").value); $("f-artist").value = ""; }
      const arrtype = document.querySelector('input[name="arrtype"]:checked')?.value;
      arrtypeNaa = arrtype || "";
      const miljo = miljoVerdi();
      const g = {
        navn: $("f-navn").value.trim(), ansvarlig_selskap: $("f-selskap").value.trim(), ansvarlig_person: $("f-ansvarlig").value.trim(), arrtype, annen_type: $("f-annen").value.trim(), artister: [...artister],
        idrett: arrtype === "Idrettsarrangement" ? sportData() : undefined,
        lop: arrtype === Lop.TYPE ? sportData() : undefined,
        bmm: arrtype === Bmm.TYPE ? sportData() : undefined,
        adresse: sted, omrade: $("f-omrade").value.trim(), miljo, sted_profil: lagretSted ? Steder.kopi(lagretSted) : undefined, dato_fra: $("f-fra").value, dato_til: $("f-til").value || $("f-fra").value, tidspunkt: $("f-tid").value.trim(),
      };
      if (!g.navn) return (err.textContent = "Gi arrangementet et navn.");
      if (!arrtype) return (err.textContent = "Velg type arrangement.");
      if (arrtype === "Musikkarrangement" && !artister.length) return (err.textContent = "Legg inn minst én artist.");
      if (arrtype === "Annet" && !g.annen_type) return (err.textContent = "Skriv hva slags arrangement det er.");
      if (arrtype === Lop.TYPE) {
        if (!g.lop.undertype) return (err.textContent = "Velg hva slags løp, ritt eller renn det er.");
        if (!g.lop.gren) return (err.textContent = "Spesifiser løpet, rittet eller rennet, f.eks. distansene.");
        if (!(g.lop.utovere > 0)) return (err.textContent = "Oppgi antall deltakere.");
        if (!g.lop.niva) return (err.textContent = "Velg nivå.");
      }
      if (arrtype === Bmm.TYPE) {
        if (!g.bmm.undertype) return (err.textContent = "Velg om det er byfest, messe, marked eller annet.");
        if (!g.bmm.gren) return (err.textContent = "Spesifiser arrangementet, f.eks. «julemarked på torget».");
        if (!g.bmm.niva) return (err.textContent = "Velg inngang: åpent og gratis, billett eller blandet.");
      }
      if (arrtype === "Idrettsarrangement") {
        if (!g.idrett.undertype) return (err.textContent = "Velg hva slags idrettsarrangement det er.");
        if (!g.idrett.gren) return (err.textContent = "Spesifiser hvilken idrett, gren eller hvilket spill det er.");
        if (!(g.idrett.utovere > 0)) return (err.textContent = "Oppgi antall utøvere eller deltakere.");
        if (!g.idrett.niva) return (err.textContent = "Velg nivå.");
        const borte = Number(g.idrett.ekstra.bortesupportere || 0);
        if (borte && Number($("f-pub").value) && borte > Number($("f-pub").value))
          return (err.textContent = "Bortesupporterne er en del av totalt publikum, så tallet kan ikke være større enn totalen.");
      }
      if (!(Number($("f-pub").value) >= 1)) return (err.textContent = "Oppgi forventet publikum totalt.");
      if (!sted) return (err.textContent = arrtype === Lop.TYPE ? "Velg startområdet fra listen." : "Velg en adresse eller et sted fra listen.");
      if (arrtype === Lop.TYPE && !$("f-mal-samme").checked && !malSted)
        return (err.textContent = "Velg målområdet fra listen, eller kryss av for at løpet går i mål samme sted som det starter.");
      if (!miljo) return (err.textContent = "Velg innendørs, utendørs eller under tak.");
      if (!g.dato_fra) return (err.textContent = "Velg dato.");
      if (g.dato_til < g.dato_fra) return (err.textContent = "Til-datoen kan ikke være før fra-datoen.");
      // Har bekreftelsen gått ut på tid, fornyes den her uten å forlate siden. Det som er fylt inn, beholdes.
      if (!(await Ansvar.sikre())) return (err.textContent = "Du må bekrefte ansvarsfraskrivelsen for å starte analysen.");
      if (!(await bekreftSending("Dataene du har fylt inn sendes til AI. Analysen startes da, og én analyse trekkes fra de du har til gode."))) return;

      const btn = $("btn-1"); btn.disabled = true; btn.textContent = "Starter …";
      try {
        let res;
        try { res = await Auth.ros("opprett", { grunnlag: g }); }
        catch (ex) {
          // Gikk bekreftelsen ut akkurat nå: be om den på nytt og prøv én gang til.
          if (ex.status !== 403 || !(await Ansvar.apne({ utlopt: true }))) throw ex;
          res = await Auth.ros("opprett", { grunnlag: g });
        }
        analysisId = res.id;
        history.replaceState(null, "", "?id=" + analysisId);
        $("rl-arr").textContent = arrTittel(arrtype);
        show(2);
        startResearch();
      } catch (ex) {
        err.innerHTML = esc(ex.message) + (ex.status === 402 ? ' <a href="panel.html">Til kontrollpanelet</a>' : "");
      } finally { btn.disabled = false; btn.textContent = "Neste"; }
    });

    // ---------- Research (kjører mens kunden fyller ut steg 2) ----------
    function markResearch(state, research) {
      document.querySelectorAll("#research-list li").forEach((li) => {
        li.classList.remove("running", "done", "failed");
        if (state === "running") li.classList.add("running");
        else if (state === "done") li.classList.add(research?.mangler?.includes(li.dataset.k) ? "failed" : "done");
        else if (state === "failed") li.classList.add("failed");
      });
    }
    // Deler som ikke ble ferdige etter to forsøk, prøves én gang til med enklere søk. Mangler noe fortsatt, får kunden beskjed.
    function visMangler(research) {
      const m = research?.mangler ?? [];
      if (!m.length) return;
      const navn = m.map((k) => document.querySelector(`#research-list li[data-k="${k}"] strong`)?.textContent.toLowerCase()).filter(Boolean);
      $("err-research").textContent = `Researchen om ${navn.join(" og ")} ble ikke fullført. Du kan prøve igjen, eller fortsette uten. ` +
        "Fortsetter du, står det i analysen at dette ikke er undersøkt på nettet.";
      $("research-retry").classList.remove("hidden");
    }
    function startResearch() {
      $("err-research").textContent = ""; $("research-retry").classList.add("hidden");
      markResearch("running");
      researchPromise = Auth.ros("research", { id: analysisId, mangler: true })
        .then(async (r) => {
          let res = r.research;
          if (res?.mangler?.length && !r.enkel) {
            try { res = (await Auth.ros("research", { id: analysisId, mangler: true })).research; } catch { /* beskjeden under dekker det */ }
          }
          markResearch("done", res); visMangler(res); return true;
        })
        .catch((ex) => {
          markResearch("failed");
          $("err-research").textContent = ex.message;
          $("research-retry").classList.remove("hidden");
          return false;
        });
      return researchPromise;
    }
    $("btn-research-retry").onclick = startResearch;

    // Avkrysningslisten bygges fra js/elementer.js og tilpasses arrangementstypen.
    Elementer.render($("f-elementer"));
    let elVisAlle = false;
    function visElementer() {
      const skjult = Elementer.vis($("f-elementer"), arrtypeNaa, elVisAlle);
      $("el-vis-alle").hidden = !skjult;
      $("el-vis-alle").textContent = elVisAlle ? "Vis bare valg for denne typen" : "Vis alle valg";
    }
    $("el-vis-alle").onclick = () => { elVisAlle = !elVisAlle; visElementer(); };
    document.querySelectorAll(".el-card").forEach((card) => card.addEventListener("change", () => {
      const n = card.querySelectorAll("input:checked").length;
      const c = card.querySelector(".el-count"); c.hidden = !n; c.textContent = n;
    }));

    // Statusfelt med spinner, tekst som skifter og tid som har gått, så kunden ser at siden jobber.
    function visJobb(id) {
      const boks = $(id), tekst = $(id + "-tekst"), sub = $(id + "-sub");
      const start = Date.now(); let linjer = [], i = 0;
      boks.classList.remove("hidden");
      boks.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const tid = () => { const s = Math.round((Date.now() - start) / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
      const tegn = () => { sub.textContent = `${linjer.length ? linjer[i % linjer.length] + " " : ""}Tar vanligvis 1–2 minutter. Har gått ${tid()}.`; };
      const t1 = setInterval(tegn, 1000), t2 = setInterval(() => { i++; tegn(); }, 6000);
      return {
        sett(t, l) { tekst.textContent = t; linjer = l || []; i = 0; tegn(); },
        stopp() { clearInterval(t1); clearInterval(t2); boks.classList.add("hidden"); },
      };
    }

    // ---------- Steg 2: detaljer ----------
    $("step-2").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("err-2"); err.textContent = "";
      const d = {
        publikum: Number($("f-pub").value), malgruppe: $("f-mal").value.trim(), alkohol: $("f-alk").value, aldersgrense: $("f-alder").value,
        befaring: $("f-bef").value, erfaring: $("f-erf").value,
        elementer: Elementer.valgte($("f-elementer")),
        organisasjon: $("f-org").value.trim(), beskrivelse: $("f-besk").value.trim(),
      };
      if (!(d.publikum >= 1)) return (err.textContent = "Oppgi forventet antall publikum.");
      if (d.beskrivelse.length < 40) return (err.textContent = "Beskriv arrangementet litt mer (minst et par setninger).");
      if (!(await bekreftSending("Dataene du har fylt inn sendes til AI."))) return;

      const btn = $("btn-2"); btn.disabled = true;
      const jobb = visJobb("jobb-2");
      try {
        btn.textContent = "Jobber …";
        if (researchPromise) {
          jobb.sett("Venter på at nettsøket blir ferdig …", ["Arros søker etter stedet, datoen og tidligere hendelser."]);
          const ok = await researchPromise;
          if (!ok) { err.textContent = "Researchen må fullføres først. Trykk «Prøv research på nytt»."; return; }
        }
        jobb.sett("Arros lager oppfølgingsspørsmål …", [
          "Leser gjennom det du har skrevet og researchen.",
          "Lager publikumsprofil etter DSB-veilederen.",
          "Regner ut anbefalt sanitet.",
          "Finner det som mangler for å lage en god analyse.",
        ]);
        const res = await Auth.ros("detaljer", { id: analysisId, detaljer: d });
        renderSanitet(res.sanitet);
        renderDeltaker(res.deltakersanitet);
        renderQuestions(res.questions);
        show(3);
      } catch (ex) { err.textContent = ex.message; }
      finally { jobb.stopp(); btn.disabled = false; btn.textContent = "Neste: oppfølgingsspørsmål"; }
    });

    // ---------- Steg 3: sanitet (DSB vedlegg 2, bilag B) ----------
    // Arrangøren kan justere hver faktor. Summen og anbefalingen regnes om her, og på nytt på serveren.
    let sanitet = null, faktorValg = {};
    const SK = window.SANITET_SKJEMA;
    const JUSTERBARE = ["A", "B", "C", "D", "E", "G", "I", "J"];
    const A_TEKST = { klassisk: "Rolig publikum", pop_rock: "Engasjert, stående publikum", dans: "Svært aktivt publikum", festival: "Folkefest over lang tid", bal_fyrverkeri: "Bål og fyrverkeri" };
    function linjeId(l) {
      if (l.id !== undefined) return l.id;
      if (l.faktor === "K") return SK.RESSURSER_K.filter((r) => String(l.valg).includes(r.tekst)).map((r) => r.id);
      return SK.FAKTORER[l.faktor]?.valg.find((v) => v.tekst === l.valg)?.id;
    }
    function poengFor(l) {
      const id = faktorValg[l.faktor];
      if (l.faktor === "K") return SK.RESSURSER_K.filter((r) => (id || []).includes(r.id)).reduce((s, r) => s + r.poeng, 0);
      if (JUSTERBARE.includes(l.faktor)) return SK.FAKTORER[l.faktor].valg.find((v) => v.id === id)?.poeng ?? l.poeng;
      return l.poeng;
    }
    function oppdaterSum() {
      const total = sanitet.linjer.reduce((s, l) => s + poengFor(l), 0);
      const a = SK.TABELL_4.find((r) => total >= r.fra && total <= r.til) || SK.TABELL_4[SK.TABELL_4.length - 1];
      $("san-total").textContent = total; $("san-sum").textContent = total;
      // Samme minimum som på serveren: minst 2 førstehjelpere per 1 000 publikummere for de første 3 000 (merknaden til tabell 4).
      const minFh = Math.ceil((Math.min(Math.max(Number($("f-pub").value) || 0, 0), 3000) * 2) / 1000);
      const fhTab = parseInt(a.forstehjelpere, 10);
      $("san-a-fh").textContent = Number.isFinite(fhTab) && minFh > fhTab && !/\+/.test(a.forstehjelpere) ? String(minFh) : a.forstehjelpere;
      $("san-a-amb").textContent = a.ambulanser;
      $("san-a-lege").textContent = a.leger; $("san-a-spl").textContent = a.sykepleiere;
      $("san-egen").classList.toggle("hidden", !a.egen_enhet);
      sanitet.linjer.forEach((l) => { const c = document.getElementById("san-p-" + l.faktor); if (c) c.textContent = poengFor(l); });
      const endret = sanitet.linjer.some((l) => JSON.stringify(faktorValg[l.faktor]) !== JSON.stringify(l.faktor === "K" ? [...(linjeId(l) || [])].sort() : linjeId(l)));
      $("san-endret").classList.toggle("hidden", !endret);
    }
    function vurderingCelle(l) {
      if (l.faktor === "K") {
        return `<div class="san-k">${SK.RESSURSER_K.map((r) => `<label><input type="checkbox" data-k="${r.id}" ${(faktorValg.K || []).includes(r.id) ? "checked" : ""}> ${esc(r.tekst)} (${r.poeng})</label>`).join("")}</div>`;
      }
      if (!JUSTERBARE.includes(l.faktor)) return esc(l.valg);
      // Faktor A for andre arrangementer enn musikk: publikumsatferden vises, med DSB-valget i parentes.
      const aTekst = (v) => l.faktor === "A" && arrtypeNaa && arrtypeNaa !== "Musikkarrangement" && A_TEKST[v.id] && A_TEKST[v.id] !== v.tekst ? `${A_TEKST[v.id]} (DSB: ${v.tekst})` : v.tekst;
      return `<select data-f="${l.faktor}" aria-label="${esc(l.navn)}">${SK.FAKTORER[l.faktor].valg.map((v) =>
        `<option value="${v.id}" ${faktorValg[l.faktor] === v.id ? "selected" : ""}>${esc(aTekst(v))} (${v.poeng})</option>`).join("")}</select>`;
    }
    function renderSanitet(san, valg) {
      sanitet = san && san.total !== undefined ? san : null;
      const box = $("sanitet-box");
      if (!sanitet) { box.classList.add("hidden"); return; }
      faktorValg = {};
      for (const l of sanitet.linjer) {
        const id = linjeId(l);
        if (id !== undefined) faktorValg[l.faktor] = l.faktor === "K" ? [...id].sort() : id;
      }
      const a = sanitet.anbefaling;
      const tall = (id, v, ord) => `<div><span class="num" id="${id}">${esc(v)}</span><span>${ord}</span></div>`;
      const felt = (id, navn, v) => `<div class="field"><label for="${id}">${navn} *</label><input id="${id}" type="number" min="0" inputmode="numeric" value="${esc(v ?? "")}"></div>`;
      box.classList.remove("hidden");
      box.innerHTML = `
        <div class="sanitet">
          <div class="sanitet-head">
            <div><div class="small mono">SANITETSBEREDSKAP · DSB VEILEDER, VEDLEGG 2</div>
              <h3>Veilederen anbefaler for publikum</h3></div>
            <div class="sanitet-score"><span class="mono" id="san-total">${sanitet.total}</span><span class="small">poeng</span></div>
          </div>
          <div class="sanitet-tall">
            ${tall("san-a-fh", a.forstehjelpere, "førstehjelpere / sanitet")}${tall("san-a-amb", a.ambulanser, "ambulanser")}
            ${tall("san-a-lege", a.leger, "leger")}${tall("san-a-spl", a.sykepleiere, "sykepleiere")}
          </div>
          <p class="small sanitet-publikum"><strong>Beregningen gjelder bare publikum. ${arrtypeNaa === "Løp, ritt og renn"
            ? "Sanitet for deltakerne er vurdert for seg under. Sanitet for mannskap og frivillige kommer i tillegg."
            : "Sanitet for artister, utøvere, mannskap og frivillige kommer i tillegg og må vurderes for seg."}</strong></p>
          <p class="small ${a.egen_enhet ? "" : "hidden"}" id="san-egen">Veilederen anbefaler egen sanitetsenhet og ekstra utstyr.</p>
          ${(SAN_M => SAN_M.length ? `<ul class="small sanitet-merk">${SAN_M.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "")(sanitet.merknader || [])}
          <details class="sanitet-detaljer"><summary>Se og juster utregningen</summary>
            <p class="small">Vurderingene er et forslag. Endre en faktor hvis den ikke stemmer, så regnes anbefalingen om.</p>
            <table class="rt san-tabell"><thead><tr><th></th><th>Faktor</th><th>Vurdering</th><th>Poeng</th></tr></thead><tbody>
            ${sanitet.linjer.map((l) => `<tr><td class="n">${l.faktor}</td><td>${esc(l.navn)}</td><td>${vurderingCelle(l)}<div class="small">${esc(l.begrunnelse)}</div>${l.faktor === "A" && arrtypeNaa && arrtypeNaa !== "Musikkarrangement" ? `<div class="small"><em>DSB-tabellen har bare musikk- og festivaltyper under faktor A. Typen er derfor valgt ut fra publikumsatferd og risiko, og poengene følger DSB-valget i parentes.</em></div>` : ""}</td><td class="n" id="san-p-${l.faktor}">${l.poeng}</td></tr>`).join("")}
            <tr><td></td><td colspan="2"><strong>Sum</strong> <span class="small hidden" id="san-endret">(justert av deg)</span></td><td class="n"><strong id="san-sum">${sanitet.total}</strong></td></tr>
            </tbody></table>
          </details>
          <div class="q" style="margin-top:1rem">Hva legger dere til grunn for sanitetsbemanningen?</div>
          <div class="chips" id="san-valg">
            <label><input type="radio" name="san" value="anbefalt" ${!valg || valg.valg === "anbefalt" ? "checked" : ""}>Som veilederen anbefaler</label>
            <label><input type="radio" name="san" value="faerre" ${valg?.valg === "faerre" ? "checked" : ""}>Færre enn anbefalt</label>
            <label><input type="radio" name="san" value="flere" ${valg?.valg === "flere" ? "checked" : ""}>Flere enn anbefalt</label>
          </div>
          <div id="san-avvik" class="hidden" style="margin-top:0.7rem">
            <div class="q" style="font-size:0.95rem">Planlagt antall sanitetspersonell</div>
            <div class="san-antall-grid">
              ${felt("san-fh", "Førstehjelpere", valg?.forstehjelpere)}
              ${felt("san-amb", "Ambulanser", valg?.ambulanser)}
              ${felt("san-lege", "Leger", valg?.leger)}
              ${felt("san-spl", "Sykepleiere", valg?.sykepleiere)}
            </div>
            <div class="field"><label for="san-begr">Hvorfor avviker dere fra anbefalingen? *</label>
              <textarea id="san-begr" style="min-height:70px" maxlength="1000" placeholder="F.eks. sitteplasser og rolig publikum, legevakt 5 minutter unna, egen avtale med AMK …">${esc(valg?.begrunnelse ?? "")}</textarea></div>
          </div>
        </div>`;
      box.querySelectorAll("select[data-f]").forEach((el) => el.addEventListener("change", () => { faktorValg[el.dataset.f] = el.value; oppdaterSum(); }));
      box.querySelectorAll("input[data-k]").forEach((el) => el.addEventListener("change", () => {
        faktorValg.K = [...box.querySelectorAll("input[data-k]:checked")].map((x) => x.dataset.k).sort(); oppdaterSum();
      }));
      const toggle = () => $("san-avvik").classList.toggle("hidden", (document.querySelector('input[name="san"]:checked')?.value || "anbefalt") === "anbefalt");
      box.querySelectorAll('input[name="san"]').forEach((r) => r.addEventListener("change", toggle));
      toggle(); oppdaterSum();
    }
    function collectSanitet() {
      if (!sanitet) return { ok: true, value: null, faktorer: null };
      const valg = document.querySelector('input[name="san"]:checked')?.value || "anbefalt";
      const faktorer = { ...faktorValg };
      if (valg === "anbefalt") return { ok: true, value: { valg }, faktorer };
      const v = { valg, forstehjelpere: $("san-fh").value, ambulanser: $("san-amb").value, leger: $("san-lege").value, sykepleiere: $("san-spl").value };
      if (["forstehjelpere", "ambulanser", "leger", "sykepleiere"].some((k) => v[k] === "" || Number(v[k]) < 0))
        return { ok: false, msg: "Oppgi planlagt antall førstehjelpere, ambulanser, leger og sykepleiere (0 hvis ingen)." };
      for (const k of ["forstehjelpere", "ambulanser", "leger", "sykepleiere"]) v[k] = Number(v[k]);
      v.begrunnelse = $("san-begr").value.trim();
      if (v.begrunnelse.length < 10) return { ok: false, msg: "Forklar hvorfor sanitetsbemanningen avviker fra anbefalingen." };
      return { ok: true, value: v, faktorer };
    }

    // ---------- Steg 3: sanitet for deltakerne (løp, ritt og renn) ----------
    // Egen vurdering, ikke DSB-beregning. Arrangøren kan legge den til grunn eller oppgi egen bemanning.
    // Anbefalingen oppdateres med svarene på spørsmålene når analysen starter; arrangørens eget valg beholdes.
    const DS_FELT = [["forstehjelpere", "Førstehjelpere"], ["sykepleiere", "Sykepleiere"], ["leger", "Leger"], ["ambulanser", "Ambulanser"]];
    let deltaker = null;
    function renderDeltaker(ds) {
      deltaker = ds && ds.poster ? ds : null;
      const box = $("deltaker-box");
      if (!deltaker) { box.classList.add("hidden"); box.innerHTML = ""; return; }
      const kv = deltaker.kundevalg;
      box.classList.remove("hidden");
      box.innerHTML = `
        <div class="sanitet" style="margin-top:1rem">
          <div class="sanitet-head">
            <div><div class="small mono">SANITET FOR DELTAKERNE · EGEN VURDERING</div><h3>Anbefalt for deltakerne</h3></div>
          </div>
          ${deltaker.grunnlag ? `<p class="small" style="margin:0.4rem 0 0">${esc(deltaker.grunnlag)}</p>` : ""}
          <p class="small sanitet-publikum"><strong>Dette er en faglig vurdering, ikke en beregning. Den endelige saniteten for deltakerne må ta hensyn til terreng, vær, bebyggelse og avstand til vei langs hele traseen, og den skal samordnes med politiet og helsetjenesten (AMK og kommunen) før arrangementet.</strong></p>
          <div class="sanitet-tall">
            ${DS_FELT.map(([k, n]) => `<div><span class="num">${esc(deltaker[k])}</span><span>${n.toLowerCase()}</span></div>`).join("")}
          </div>
          <details class="sanitet-detaljer"><summary>Se postene og begrunnelsen</summary>
            <table class="rt san-tabell"><thead><tr><th>Post</th><th>Bemanning</th><th>Utstyr</th></tr></thead><tbody>
            ${deltaker.poster.map((x) => `<tr><td>${esc(x.sted)}</td><td>${esc(x.bemanning)}</td><td>${esc(x.utstyr)}</td></tr>`).join("")}
            </tbody></table>
            ${deltaker.begrunnelse ? `<p class="small">${esc(deltaker.begrunnelse)}</p>` : ""}
          </details>
          <p class="small">Anbefalingen oppdateres med svarene dine på spørsmålene under når analysen starter.</p>
          <div class="q" style="margin-top:0.6rem">Hva legger dere til grunn for saniteten for deltakerne?</div>
          <div class="chips">
            <label><input type="radio" name="ds" value="anbefalt" ${!kv || kv.valg === "anbefalt" ? "checked" : ""}>Som anbefalt</label>
            <label><input type="radio" name="ds" value="faerre" ${kv?.valg === "faerre" ? "checked" : ""}>Færre enn anbefalt</label>
            <label><input type="radio" name="ds" value="flere" ${kv?.valg === "flere" ? "checked" : ""}>Flere enn anbefalt</label>
          </div>
          <div id="ds-avvik" class="hidden" style="margin-top:0.7rem">
            <div class="q" style="font-size:0.95rem">Planlagt sanitet for deltakerne</div>
            <div class="san-antall-grid">
              ${DS_FELT.map(([k, n]) => `<div class="field"><label for="ds-${k}">${n} *</label><input id="ds-${k}" type="number" min="0" inputmode="numeric" value="${esc(kv?.[k] ?? "")}"></div>`).join("")}
            </div>
            <div class="field"><label for="ds-begr">Hvorfor avviker dere fra anbefalingen? *</label>
              <textarea id="ds-begr" style="min-height:70px" maxlength="1000" placeholder="F.eks. avtale med Røde Kors om 15 førstehjelpere og 2 ambulanser …">${esc(kv?.begrunnelse ?? "")}</textarea></div>
          </div>
        </div>`;
      const toggle = () => $("ds-avvik").classList.toggle("hidden", (document.querySelector('input[name="ds"]:checked')?.value || "anbefalt") === "anbefalt");
      box.querySelectorAll('input[name="ds"]').forEach((r) => r.addEventListener("change", toggle));
      toggle();
    }
    function collectDeltaker() {
      if (!deltaker) return { ok: true, value: null };
      const valg = document.querySelector('input[name="ds"]:checked')?.value || "anbefalt";
      if (valg === "anbefalt") return { ok: true, value: { valg } };
      const v = { valg };
      for (const [k] of DS_FELT) {
        const x = $("ds-" + k).value;
        if (x === "" || Number(x) < 0) return { ok: false, msg: "Oppgi planlagt antall for alt sanitetspersonell for deltakerne (0 hvis ingen)." };
        v[k] = Number(x);
      }
      v.begrunnelse = $("ds-begr").value.trim();
      if (v.begrunnelse.length < 10) return { ok: false, msg: "Forklar hvorfor saniteten for deltakerne avviker fra anbefalingen." };
      return { ok: true, value: v };
    }

    // ---------- Steg 3: spørsmål ----------
    function renderQuestions(qs, answers = {}) {
      questions = qs || [];
      if (!questions.length) { $("questions").innerHTML = '<p class="muted">Ingen oppfølgingsspørsmål. Du kan starte analysen.</p>'; return; }
      $("questions").innerHTML = questions.map((q) => {
        const id = "q-" + esc(q.id); const val = answers[q.id] ?? "";
        let input;
        if (q.type === "ja_nei" || (q.type === "valg" && q.alternativer?.length)) {
          const egne = (q.alternativer || []).filter((o) => !/^(vet ikke|ukjent|usikker|ikke avklart)/i.test(o));
          const opts = q.type === "ja_nei" ? ["Ja", "Nei", "Ukjent"] : [...egne, "Ukjent"];
          const i = val.indexOf(" – ");
          const valgt = i >= 0 ? val.slice(0, i) : val, utdyp = i >= 0 ? val.slice(i + 3) : "";
          input = `<div class="chips">${opts.map((o) =>
            `<label><input type="radio" name="${id}" value="${esc(o)}" ${valgt === o ? "checked" : ""}>${esc(o)}</label>`).join("")}</div>` +
            `<input class="utdyp" id="${id}-utdyp" maxlength="600" placeholder="Utdyp gjerne (valgfritt)" value="${esc(utdyp)}">`;
        } else if (q.type === "tall") {
          input = `<input id="${id}" type="number" inputmode="numeric" value="${esc(val)}" style="max-width:200px">`;
        } else {
          input = `<textarea id="${id}" style="min-height:70px" maxlength="1000">${esc(val)}</textarea>`;
        }
        return `<div class="question"><div class="q">${esc(q.tekst)}</div><div class="why">${esc(q.hvorfor)}</div>${input}</div>`;
      }).join("");
    }
    function collectAnswers() {
      const a = {};
      for (const q of questions) {
        const id = "q-" + q.id;
        const r = document.querySelector(`input[name="${CSS.escape(id)}"]:checked`);
        const el = document.getElementById(id);
        const utdyp = document.getElementById(id + "-utdyp")?.value.trim() || "";
        a[q.id] = r ? r.value + (utdyp ? " – " + utdyp : "") : el ? el.value.trim() : (utdyp ? "Utdyping: " + utdyp : "");
      }
      return a;
    }
    let sanitetValg = null, sanitetFaktorer = null, deltakerValg = null;
    $("step-3").addEventListener("submit", async (e) => {
      e.preventDefault();
      const san = collectSanitet();
      if (!san.ok) { $("err-3").textContent = san.msg; $("sanitet-box").scrollIntoView({ behavior: "smooth" }); return; }
      const del = collectDeltaker();
      if (!del.ok) { $("err-3").textContent = del.msg; $("deltaker-box").scrollIntoView({ behavior: "smooth" }); return; }
      $("err-3").textContent = "";
      if (!(await bekreftSending("Dataene du har fylt inn sendes til AI."))) return;
      sanitetValg = san.value; sanitetFaktorer = san.faktorer; deltakerValg = del.value;
      run(collectAnswers());
    });

    // ---------- Steg 4: analyse ----------
    const STEPS = ["analyser", "tiltak", "oppsummer", "kontroll"];
    const STATUS_TO_STEP = { analyserer: 0, tiltak: 1, oppsummerer: 2, kontroll: 3 };
    function mark(i, state) {
      document.querySelectorAll("#analysis-list li").forEach((li, j) => {
        li.classList.remove("running", "done", "failed");
        if (j < i) li.classList.add("done");
        if (j === i && state) li.classList.add(state);
      });
    }
    async function run(answers, startAt = 0) {
      show(4);
      $("err-4").textContent = ""; $("retry-row").classList.add("hidden");
      let nyttForsok = false;
      for (let i = startAt; i < STEPS.length; i++) {
        mark(i, "running");
        try {
          await Auth.ros(STEPS[i], i === 0 ? { id: analysisId, answers, sanitet_valg: sanitetValg, sanitet_faktorer: sanitetFaktorer, deltaker_valg: deltakerValg } : { id: analysisId });
          nyttForsok = false;
        } catch (ex) {
          // Feil fra AI-en eller serveren prøves én gang til automatisk. Det som ble ferdig første gang, gjenbrukes.
          if (!nyttForsok && (!ex.status || ex.status >= 500)) { nyttForsok = true; i--; continue; }
          mark(i, "failed");
          $("err-4").textContent = ex.message;
          $("retry-row").classList.remove("hidden");
          $("btn-retry").onclick = () => run(answers, i);
          return;
        }
      }
      mark(STEPS.length);
      location.replace("ros.html?id=" + encodeURIComponent(analysisId));
    }

    // ---------- Oppstart / fortsett ----------
    (async () => {
      const user = await Auth.requireUser();
      if (!user) return;
      await Auth.loadProfile(); await Auth.syncTheme();
      if (!analysisId) lastSteder();
      if (analysisId) {
        const { data: row } = await sb.from("ros_analyses").select("id,status,event,questions,answers,research,sanitet,profiler").eq("id", analysisId).maybeSingle();
        if (!row) { globalError("Fant ikke analysen."); analysisId = null; }
        else {
          $("rl-arr").textContent = arrTittel(row.event?.arrtype);
          if (row.status === "ferdig") { location.replace("ros.html?id=" + row.id); return; }
          // Fortsetter man en påbegynt analyse, er steg 1 lukket. Publikumsfeltet flyttes da til steg 2.
          arrtypeNaa = row.event?.arrtype || "";
          settErfaringValg(arrtypeNaa); visElementer();
          if (row.status === "research" || row.status === "detaljer") {
            $("detaljer-grid").prepend($("felt-pub"));
            if (row.event?.publikum) $("f-pub").value = row.event.publikum;
          }
          if (row.status === "research") { show(2); startResearch(); }
          else if (row.status === "detaljer") { show(2); markResearch("done", row.research); visMangler(row.research); researchPromise = Promise.resolve(true); }
          else if (row.status === "sporsmal") { renderSanitet(row.sanitet, row.sanitet?.kundevalg); renderDeltaker(row.profiler?.deltakersanitet); renderQuestions(row.questions, row.answers || {}); show(3); }
          else run(row.answers || {}, STATUS_TO_STEP[row.status] ?? 0);
        }
      }
      document.body.classList.remove("loading");
    })();
  
