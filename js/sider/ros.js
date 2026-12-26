// Skriptet til ros.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    (async () => {
      // ?eksempel=1 viser eksempelanalysen, også for besøkende som ikke er logget inn.
      const params = new URLSearchParams(location.search);
      const visEksempel = params.get("eksempel") === "1";
      let user = null;
      if (visEksempel) {
        const { data: { session } } = await sb.auth.getSession();
        user = session?.user ?? null;
        if (!user) {
          const a = document.getElementById("topp-lenke"); a.textContent = "Opprett konto"; a.href = "logg-inn.html#registrer"; a.className = "btn primary";
          document.querySelector(".topbar .brand").href = "/";
        }
      } else {
        user = await Auth.requireUser();
        if (!user) return;
      }
      if (user) { await Auth.loadProfile(); await Auth.syncTheme(); }
      const id = params.get("id");
      const KOLONNER = "id,title,status,event,result,research,profiler,sanitet,template_version,logo_data,eksempel,created_at,updated_at";
      const { data: row } = visEksempel
        ? await sb.from("ros_analyses").select(user ? "*" : KOLONNER).eq("eksempel", true).limit(1).maybeSingle()
        : id ? await sb.from("ros_analyses").select("*").eq("id", id).maybeSingle() : { data: null };
      // Logoen ligger i kundens logobibliotek; analysen peker på den med logo_id.
      if (row?.logo_id && !row.logo_data) {
        const { data: l } = await sb.from("logoer").select("data").eq("id", row.logo_id).maybeSingle();
        row.logo_data = l?.data || null;
      }
      const main = document.getElementById("report");
      let sortering = "nr"; // rekkefølgen i «Tiltak og restrisiko» (se sorterHendelser)
      if (!row) main.innerHTML = '<div class="empty">Fant ikke ROS-analysen. <a href="panel.html">Til kontrollpanelet</a></div>';
      else if (row.status !== "ferdig") location.replace("ny-ros.html?id=" + encodeURIComponent(row.id));
      else { tegn(); document.title = "ROS-analyse – " + row.title; }
      document.body.classList.remove("loading");

      // ---------- Manuell redigering av hendelser ----------
      function tegn() {
        // Eksempelanalysen (eller andres analyser) vises uten redigering og eksport. Eieren kan redigere som vanlig.
        const egen = !!user && row.user_id === user.id;
        main.innerHTML = (row.eksempel ? '<div class="notice eksempel-merknad no-print">Dette er en eksempelanalyse laget med Arros. Artister, arrangør og ansvarlig person er oppdiktet.' +
          (egen ? " Du eier eksempelet og kan redigere det." : "") + "</div>" : "") + RosRender.report(row, { editable: egen });
        if (!egen) { main.querySelector("#btn-eksport")?.remove(); main.querySelector("#btn-engelsk")?.remove(); main.querySelector("#btn-oppdater")?.remove(); }
        main.querySelectorAll("[data-rediger]").forEach((b) => b.addEventListener("click", () => apne(Number(b.dataset.rediger))));
        document.getElementById("btn-ny-hendelse")?.addEventListener("click", () => apneNy());
        document.getElementById("btn-endre-svar")?.addEventListener("click", () => apneSvar());
        document.getElementById("btn-eksport")?.addEventListener("click", () => apneEksport());
        document.getElementById("btn-engelsk")?.addEventListener("click", () => apneEngelsk());
        document.getElementById("btn-oppdater")?.addEventListener("click", () => apneOppdater());
        main.querySelectorAll("[data-tekst]").forEach((b) => b.addEventListener("click", () => apneTekst(b.dataset.tekst, b.dataset.indeks)));
        main.querySelectorAll('input[name="sorter-hendelser"]').forEach((r) => {
          r.checked = r.value === sortering;
          r.addEventListener("change", () => { sortering = r.value; sorterHendelser(sortering); });
        });
        sorterHendelser(sortering);
      }

      // Rekkefølgen i «Tiltak og restrisiko» kan byttes på nettsiden. Utskrift og PDF bruker alltid nummerrekkefølge.
      function sorterHendelser(hva) {
        const tb = document.getElementById("tbody-tiltak");
        if (!tb) return;
        const rader = [...tb.children];
        const tall = (r, k) => Number(r.dataset[k]) || 0;
        rader.sort(hva === "rest"
          ? (a, b) => tall(b, "re") - tall(a, "re") || tall(b, "rf") - tall(a, "rf") || tall(a, "nr") - tall(b, "nr")
          : (a, b) => tall(a, "nr") - tall(b, "nr"));
        rader.forEach((r) => tb.appendChild(r));
      }
      window.addEventListener("beforeprint", () => sorterHendelser("nr"));
      window.addEventListener("afterprint", () => sorterHendelser(sortering));

      // Sammenklappede deler (kilder, områder) skal være med på utskrift og PDF.
      window.addEventListener("beforeprint", () => main.querySelectorAll("details[data-print-apen]:not([open])").forEach((d) => { d.open = true; d.dataset.lukkEtter = "1"; }));
      window.addEventListener("afterprint", () => main.querySelectorAll("details[data-lukk-etter]").forEach((d) => { d.open = false; delete d.dataset.lukkEtter; }));

      // ---------- Redigering av tekstdeler ----------
      const $t = (id) => document.getElementById(id);
      const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      const LISTE_TITTEL = { forutsetninger: "Forutsetninger", avgrensninger: "Avgrensninger", neste_steg: "Neste steg" };
      const RES_TITTEL = { arrangement: row?.event?.arrtype === "Musikkarrangement" ? "Artister og publikum" : row?.event?.arrtype === "Idrettsarrangement" ? "Idretten og deltakerne" : row?.event?.arrtype === "Løp, ritt og renn" ? "Løpet og deltakerne" : row?.event?.arrtype === "Byfest, messe og marked" ? "Arrangementet og publikum" : "Arrangementstypen", lokasjon: "Stedet", dato: "Dato, årstid og vær", samtidig: "Samtidige hendelser" };
      // Profiler i lister: nøkkel i row.profiler, feltet som er tittel, og navn i redigeringsvinduet.
      const PROFILLISTER = { artistprofil: ["artistprofiler", "artist", "artistprofil"], lagprofil: ["lagprofiler", "navn", "lag- og supporterprofil"],
        deltakerprofil: ["deltakerprofiler", "navn", "deltakerprofil"] };
      let tekstFelt = null, tekstIndeks = undefined;
      function punktRad(ul, verdi = "") {
        const li = document.createElement("li");
        li.innerHTML = `<input maxlength="400"><button type="button" class="fjern" title="Fjern punktet" aria-label="Fjern punktet">×</button>`;
        li.querySelector("input").value = verdi;
        li.querySelector(".fjern").addEventListener("click", () => li.remove());
        ul.appendChild(li); return li;
      }
      function apneTekst(felt, indeks) {
        tekstFelt = felt; tekstIndeks = indeks === undefined ? undefined : Number(indeks);
        const boks = $t("t-innhold"); boks.innerHTML = ""; $t("t-feil").textContent = ""; $t("t-original").hidden = true;
        if (felt.startsWith("research.")) {
          const k = felt.slice(9), del = row.research[k];
          $t("t-tittel").textContent = "Rediger research: " + RES_TITTEL[k];
          $t("t-hjelp").textContent = "Linjer som starter med «- » vises som punkter. Kildene endres ikke.";
          boks.innerHTML = `<textarea id="t-tekst" class="t-stor" maxlength="6000"></textarea>`;
          $t("t-tekst").value = del.tekst || "";
          if (del.ai_original !== undefined && del.ai_original !== del.tekst) {
            $t("t-original").hidden = false;
            $t("t-original").onclick = () => { $t("t-tekst").value = del.ai_original; };
          }
        } else if (felt === "publikumsprofil" || PROFILLISTER[felt]) {
          const [nokkel, tittelfelt, navn] = PROFILLISTER[felt] || [];
          const obj = felt === "publikumsprofil" ? row.profiler.publikumsprofil : row.profiler[nokkel][tekstIndeks];
          $t("t-tittel").textContent = felt === "publikumsprofil" ? "Rediger publikumsprofil" : `Rediger ${navn}: ${obj[tittelfelt]}`;
          $t("t-hjelp").textContent = (felt === "publikumsprofil" ? "Etter DSB-veilederen, vedlegg 3. " : felt === "artistprofil" ? "Etter DSB-veilederen, vedlegg 4. " : "") + "Tomme felt vises ikke i rapporten.";
          boks.innerHTML = `<div class="t-profil">${Object.keys(obj).filter((k) => k !== tittelfelt).map((k) =>
            `<div class="field"><label for="tp-${k}">${RosRender.NAVN[k] || k}</label><textarea id="tp-${k}" data-nokkel="${k}" maxlength="500" rows="2"></textarea></div>`).join("")}</div>`;
          boks.querySelectorAll("[data-nokkel]").forEach((el) => { el.value = obj[el.dataset.nokkel] || ""; });
        } else if (felt === "deltakersanitet") {
          // Saniteten for deltakerne (løp, ritt og renn) kan endres for hånd. AI-ens første versjon kan hentes tilbake.
          const ds = row.profiler.deltakersanitet;
          $t("t-tittel").textContent = "Rediger sanitet for deltakerne";
          $t("t-hjelp").textContent = "Endringene lagres i analysen. Hendelsene og tiltakene regnes ikke ut på nytt.";
          const tall = (k, n) => `<div class="field"><label for="td-${k}">${n}</label><input id="td-${k}" data-ds="${k}" type="number" min="0" max="500" inputmode="numeric"></div>`;
          boks.innerHTML = `<div class="t-profil">
            ${tall("forstehjelpere", "Førstehjelpere")}${tall("sykepleiere", "Sykepleiere")}${tall("leger", "Leger")}${tall("ambulanser", "Ambulanser")}
            <div class="field"><label for="td-grunnlag">Grunnlag</label><textarea id="td-grunnlag" data-ds="grunnlag" maxlength="600" rows="3"></textarea></div>
            <div class="field"><label for="td-begrunnelse">Begrunnelse</label><textarea id="td-begrunnelse" data-ds="begrunnelse" maxlength="1000" rows="3"></textarea></div>
          </div>
          <div class="field" style="margin-top:0.6rem"><span class="label">Sanitetsposter (sted, bemanning, utstyr)</span><ul class="tiltak-edit ds-poster" id="td-poster"></ul>
            <button type="button" class="btn ghost" id="td-ny">+ Legg til post</button></div>`;
          const postRad = (x = {}) => {
            const li = document.createElement("li");
            li.innerHTML = `<input data-p="sted" maxlength="120" placeholder="Sted" aria-label="Sted"><input data-p="bemanning" maxlength="200" placeholder="Bemanning" aria-label="Bemanning">` +
              `<input data-p="utstyr" maxlength="200" placeholder="Utstyr" aria-label="Utstyr"><button type="button" class="fjern" title="Fjern posten" aria-label="Fjern posten">×</button>`;
            li.querySelectorAll("[data-p]").forEach((el) => { el.value = x[el.dataset.p] || ""; });
            li.querySelector(".fjern").addEventListener("click", () => li.remove());
            $t("td-poster").appendChild(li); return li;
          };
          const fyll = (d) => {
            boks.querySelectorAll("[data-ds]").forEach((el) => { el.value = d[el.dataset.ds] ?? ""; });
            $t("td-poster").innerHTML = ""; (d.poster || []).forEach((x) => postRad(x));
          };
          fyll(ds);
          $t("td-ny").addEventListener("click", () => postRad().querySelector("input").focus());
          if (ds.ai_original) { $t("t-original").hidden = false; $t("t-original").onclick = () => fyll(ds.ai_original); }
        } else if (felt === "konklusjon") {
          $t("t-tittel").textContent = "Rediger konklusjon";
          $t("t-hjelp").textContent = "Konklusjonen kommer med i eksporten. Lar du feltet stå tomt, brukes standardteksten.";
          boks.innerHTML = `<textarea id="tk-tekst" class="t-stor" maxlength="3000" style="min-height:12rem"></textarea>`;
          $t("tk-tekst").value = RosRender.konklusjon(row);
        } else if (felt === "sammendrag") {
          const r = row.result, valgt = new Set(RosRender.storsteRisikoer(r).map((h) => h.nr));
          $t("t-tittel").textContent = "Rediger sammendrag";
          $t("t-hjelp").textContent = "Tallene i sammendraget (hendelser, røde og tiltak) regnes ut automatisk og kan ikke endres her.";
          boks.innerHTML = `
            <div class="field"><label for="ts-tekst">Sammendrag</label><textarea id="ts-tekst" maxlength="3000" rows="7"></textarea></div>
            <div class="field"><label for="ts-akseptert">Forslag til akseptert risikonivå</label><textarea id="ts-akseptert" maxlength="1000" rows="4"></textarea></div>
            <div class="field"><span class="label">De største risikoene</span>
              <div class="ts-hendelser">${(r.hendelser || []).map((h) => `<label><input type="checkbox" value="${h.nr}" ${valgt.has(h.nr) ? "checked" : ""}> ${h.nr}. ${esc(h.hendelse)} <span class="rtag z-${h.sone}">${h.risiko}</span></label>`).join("")}</div></div>`;
          $t("ts-tekst").value = r.sammendrag || ""; $t("ts-akseptert").value = r.akseptert_risikoniva || "";
        } else if (felt === "arrangement") {
          const e = row.event, felt2 = (id, navn, verdi, attr = "") => `<div class="field"><label for="ta-${id}">${navn}</label><input id="ta-${id}" ${attr}></div>`;
          $t("t-tittel").textContent = "Rediger arrangementet";
          $t("t-hjelp").textContent = "Endringene oppdaterer kapittel 01 og forsiden. Vurderingene i analysen regnes ikke ut på nytt, så sjekk dem hvis du endrer dato, sted eller publikumstall.";
          boks.innerHTML = `<div class="t-profil">
            ${felt2("navn", "Navn på arrangementet *", "", 'maxlength="150"')}
            ${felt2("selskap", "Ansvarlig selskap", "", 'maxlength="150"')}
            ${felt2("person", "Ansvarlig person", "", 'maxlength="150"')}
            ${e.arrtype === "Musikkarrangement" ? felt2("artister", "Artister (skill med komma) *", "", 'maxlength="1500"') : e.arrtype === "Idrettsarrangement" || e.arrtype === "Løp, ritt og renn" || e.arrtype === "Byfest, messe og marked" ? "" : felt2("type", "Type arrangement", "", 'maxlength="150"')}
            ${felt2("fra", "Dato fra *", "", 'type="date"')}${felt2("til", "Dato til", "", 'type="date"')}
            ${felt2("tid", "Tidspunkt / åpningstider", "", 'maxlength="120"')}
            ${felt2("sted", "Sted *", "", 'maxlength="200"')}${felt2("omrade", "Område på stedet", "", 'maxlength="200"')}${felt2("kommune", "Kommune", "", 'maxlength="100"')}
            ${felt2("publikum", "Publikum (maks samtidig) *", "", 'type="number" min="1"')}
            <div class="field"><label for="ta-miljo">Miljø</label><select id="ta-miljo">${[...new Set(["Innendørs", "Utendørs", "Under tak / midlertidig konstruksjon", ...(e.arrtype === "Byfest, messe og marked" ? ["Innendørs og utendørs", "Innendørs og under tak / midlertidig konstruksjon", "Utendørs og under tak / midlertidig konstruksjon", "Innendørs, utendørs og under tak / midlertidig konstruksjon"] : []), e.miljo].filter(Boolean))].map((m) => `<option>${m}</option>`).join("")}</select></div>
            ${felt2("malgruppe", "Målgruppe", "", 'maxlength="200"')}${felt2("aldersgrense", "Aldersgrense", "", 'maxlength="60"')}${felt2("alkohol", "Alkoholservering", "", 'maxlength="60"')}${felt2("befaring", "Befaring", "", 'maxlength="60"')}
          </div>`;
          const sett = (id, v) => { const el = $t("ta-" + id); if (el) el.value = v ?? ""; };
          sett("navn", e.navn); sett("selskap", e.ansvarlig_selskap); sett("person", e.ansvarlig_person);
          sett("artister", (e.artister || []).join(", ")); sett("type", e.annen_type);
          sett("fra", e.dato_fra); sett("til", e.dato_til); sett("tid", e.tidspunkt);
          sett("sted", e.adresse?.tekst); sett("omrade", e.omrade); sett("kommune", e.adresse?.kommune); sett("publikum", e.publikum);
          sett("miljo", e.miljo); sett("malgruppe", e.malgruppe); sett("aldersgrense", e.aldersgrense); sett("alkohol", e.alkohol); sett("befaring", e.befaring);
        } else {
          $t("t-tittel").textContent = "Rediger " + LISTE_TITTEL[felt].toLowerCase();
          $t("t-hjelp").textContent = felt === "neste_steg" ? "Neste steg kommer ikke med i eksporten." : "Ett punkt per linje.";
          boks.innerHTML = `<ul class="tiltak-edit" id="t-liste"></ul><button type="button" class="btn ghost" id="t-ny">+ Legg til punkt</button>`;
          (row.result[felt] || []).forEach((x) => punktRad($t("t-liste"), x));
          $t("t-ny").addEventListener("click", () => punktRad($t("t-liste")).querySelector("input").focus());
        }
        $t("tekst").showModal();
      }
      $t("t-avbryt").addEventListener("click", () => $t("tekst").close());
      $t("t-lagre").addEventListener("click", async () => {
        const f = tekstFelt;
        let verdi;
        if (f.startsWith("research.")) verdi = $t("t-tekst").value.trim();
        else if (f === "publikumsprofil" || PROFILLISTER[f]) {
          verdi = {}; $t("t-innhold").querySelectorAll("[data-nokkel]").forEach((el) => { verdi[el.dataset.nokkel] = el.value.trim(); });
        } else if (f === "deltakersanitet") {
          verdi = {}; $t("t-innhold").querySelectorAll("[data-ds]").forEach((el) => { verdi[el.dataset.ds] = el.type === "number" ? Number(el.value || 0) : el.value.trim(); });
          verdi.poster = [...$t("td-poster").querySelectorAll("li")].map((li) => Object.fromEntries([...li.querySelectorAll("[data-p]")].map((el) => [el.dataset.p, el.value.trim()])))
            .filter((x) => x.sted);
          if (!verdi.poster.length) return ($t("t-feil").textContent = "Legg inn minst én sanitetspost.");
        } else if (f === "konklusjon") {
          verdi = { konklusjon: $t("tk-tekst").value.trim() };
        } else if (f === "sammendrag") {
          verdi = { sammendrag: $t("ts-tekst").value.trim(), akseptert_risikoniva: $t("ts-akseptert").value.trim(),
            storste_risikoer: [...$t("t-innhold").querySelectorAll(".ts-hendelser input:checked")].map((i) => Number(i.value)) };
        } else if (f === "arrangement") {
          const g = (id) => $t("ta-" + id)?.value.trim() ?? "";
          verdi = { navn: g("navn"), ansvarlig_selskap: g("selskap"), ansvarlig_person: g("person"), dato_fra: g("fra"), dato_til: g("til") || g("fra"),
            tidspunkt: g("tid"), sted: g("sted"), omrade: g("omrade"), kommune: g("kommune"), publikum: Number(g("publikum")), miljo: g("miljo"),
            malgruppe: g("malgruppe"), aldersgrense: g("aldersgrense"), alkohol: g("alkohol"), befaring: g("befaring") };
          if (row.event.arrtype === "Musikkarrangement") verdi.artister = g("artister").split(",").map((x) => x.trim()).filter(Boolean);
          else if (![ "Idrettsarrangement", "Løp, ritt og renn", "Byfest, messe og marked" ].includes(row.event.arrtype)) verdi.annen_type = g("type");
          if (!verdi.navn) return ($t("t-feil").textContent = "Arrangementet må ha et navn.");
        } else verdi = [...$t("t-liste").querySelectorAll("input")].map((i) => i.value.trim()).filter(Boolean);
        const knapper = document.querySelectorAll("#tekst button"); knapper.forEach((b) => (b.disabled = true));
        try {
          const res = await Auth.ros("rediger_tekst", { id: row.id, felt: f === "konklusjon" ? "sammendrag" : f, indeks: tekstIndeks, verdi });
          if (res.research) row.research = res.research;
          if (res.profiler) row.profiler = res.profiler;
          if (res.result) row.result = res.result;
          if (res.event) { row.event = res.event; row.title = res.title; document.title = "ROS-analyse – " + row.title; }
          $t("tekst").close(); tegn();
          main.querySelector(`[data-tekst="${f}"]${tekstIndeks !== undefined ? `[data-indeks="${tekstIndeks}"]` : ""}`)?.closest(".panel")?.scrollIntoView({ block: "center" });
        } catch (e) { $t("t-feil").textContent = e.message || "Kunne ikke lagre."; }
        finally { knapper.forEach((b) => (b.disabled = false)); }
      });
      const $ = (id) => document.getElementById(id);
      const S_NAVN = ["", "Usannsynlig", "Lite sannsynlig", "Mindre sannsynlig", "Sannsynlig", "Svært sannsynlig"];
      const K_NAVN = ["", "Ufarlig", "En viss fare", "Farlig", "Kritisk", "Katastrofalt"];
      const FASER = row?.event?.arrtype === "Løp, ritt og renn"
        ? ["Opprigg", "Start", "Gjennomføring", "Målgang og tømming", "Nedrigg", "Hele arrangementet"]
        : ["Opprigg", "Innslipp", "Gjennomføring", "Utgang og tømming", "Nedrigg", "Hele arrangementet"];
      const opt = (navn) => navn.slice(1).map((n, i) => `<option value="${i + 1}">${i + 1} – ${n}</option>`).join("");
      document.querySelectorAll("#rediger [data-s]").forEach((el) => (el.innerHTML = opt(S_NAVN)));
      document.querySelectorAll("#rediger [data-k]").forEach((el) => (el.innerHTML = opt(K_NAVN)));
      $("r-fase").innerHTML = FASER.map((f) => `<option>${f}</option>`).join("");
      const KATEGORIER = ["Brann og eksplosjon", "HMS under opprigg, avvikling og nedrigg", "Utøvere og konkurranse", "Supportere og rivalisering", "Deltakere og løype", "Publikum og folkemengde", "Innganger, utganger og kø", "Scene og artister", "Midlertidige konstruksjoner",
        "Infrastruktur, strøm og samband", "Lyd og spesialeffekter", "Vær og klima", "Helse, rus og sanitet",
        "Kriminalitet, vold og overgrep", "Terror og tilsiktede handlinger", "Trafikk, adkomst og transport", "Mat, drikke og hygiene",
        "Overnatting og camping", "Barn og sårbare grupper", "Personell og frivillige", "Andre hendelser"];
      $("r-kategori").innerHTML = KATEGORIER.map((k) => `<option>${k}</option>`).join("");
      const sone = (s, k) => (s * k >= 12 ? "rød" : s * k >= 5 ? "gul" : "grønn");
      const vis = () => {
        for (const [s, k, ut] of [["r-s", "r-k", "r-risiko"], ["r-s2", "r-k2", "r-risiko2"]]) {
          const a = +$(s).value, b = +$(k).value;
          $(ut).innerHTML = `<span class="rtag z-${sone(a, b)}">${a * b}</span>`;
        }
      };
      ["r-s", "r-k", "r-s2", "r-k2"].forEach((id) => $(id).addEventListener("change", vis));
      // Tiltak redigeres som en punktliste: ett felt per tiltak, med slett-knapp.
      function tiltakRad(ul, t = { tiltak: "", dsb: "" }) {
        const li = document.createElement("li");
        li.dataset.dsb = t.dsb || "";
        li.innerHTML = `<input maxlength="400" placeholder="Beskriv tiltaket"><button type="button" class="fjern" title="Fjern tiltaket" aria-label="Fjern tiltaket">×</button>`;
        li.querySelector("input").value = t.tiltak || "";
        li.querySelector(".fjern").addEventListener("click", () => li.remove());
        ul.appendChild(li);
        return li;
      }
      const fyllTiltak = (id, xs) => { const ul = $(id); ul.innerHTML = ""; (xs || []).forEach((t) => tiltakRad(ul, t)); };
      const lesTiltak = (id) => [...$(id).querySelectorAll("li")]
        .map((li) => ({ tiltak: li.querySelector("input").value.trim(), dsb: li.dataset.dsb }))
        .filter((t) => t.tiltak);
      document.querySelectorAll("#rediger .legg-til").forEach((b) => b.addEventListener("click", () => {
        tiltakRad($(b.dataset.liste)).querySelector("input").focus();
      }));

      let aktiv = null, nyModus = false;
      function apne(nr) {
        const h = row.result.hendelser.find((x) => x.nr === nr);
        if (h) visRediger(h, false);
      }
      function visRediger(h, ny) {
        aktiv = h; nyModus = ny;
        $("rediger-tittel").textContent = ny ? "Ny hendelse" : `Rediger hendelse ${h.nr}`;
        $("r-slett").hidden = ny;
        $("r-lagre").textContent = ny ? "Legg til i analysen" : "Lagre endringer";
        $("r-hendelse").value = h.hendelse || ""; $("r-arsak").value = h.arsak || "";
        $("r-kategori").value = KATEGORIER.includes(h.kategori) ? h.kategori : "Andre hendelser";
        if (!FASER.includes(h.fase)) $("r-fase").insertAdjacentHTML("beforeend", `<option>${h.fase}</option>`);
        $("r-fase").value = h.fase; $("r-omrade").value = h.omrade || "";
        $("r-s").value = h.s; $("r-k").value = h.k; $("r-begrunnelse").value = h.begrunnelse || "";
        fyllTiltak("r-rr", h.risikoreduserende); fyllTiltak("r-kr", h.konsekvensreduserende);
        $("r-s2").value = h.s_etter; $("r-k2").value = h.k_etter; $("r-kommentar").value = h.kommentar || "";
        $("r-tilbake").hidden = ny || !h.ai_original; $("r-feil").textContent = "";
        vis();
        $("rediger").showModal();
      }
      async function send(payload) {
        const knapper = document.querySelectorAll("#rediger button"); knapper.forEach((b) => (b.disabled = true));
        try {
          const res = await Auth.ros(payload.ny ? "legg_til" : "rediger", { id: row.id, ...payload });
          row.result = res.result;
          $("rediger").close(); tegn();
          const nr = payload.ny ? res.nr : aktiv.nr;
          if (!payload.slett) main.querySelector(`[data-rediger="${nr}"]`)?.closest("tr")?.scrollIntoView({ block: "center" });
        } catch (e) {
          $("r-feil").textContent = e.message || "Kunne ikke lagre.";
        } finally { knapper.forEach((b) => (b.disabled = false)); }
      }
      $("r-avbryt").addEventListener("click", () => $("rediger").close());
      $("r-lagre").addEventListener("click", () => {
        const h = {
          nr: aktiv.nr, hendelse: $("r-hendelse").value.trim(), kategori: $("r-kategori").value, arsak: $("r-arsak").value.trim(), fase: $("r-fase").value,
          omrade: $("r-omrade").value.trim(), s: +$("r-s").value, k: +$("r-k").value, begrunnelse: $("r-begrunnelse").value.trim(),
          risikoreduserende: lesTiltak("r-rr"), konsekvensreduserende: lesTiltak("r-kr"),
          s_etter: +$("r-s2").value, k_etter: +$("r-k2").value, kommentar: $("r-kommentar").value.trim(),
        };
        if (!h.hendelse) return ($("r-feil").textContent = "Hendelsen må ha et navn.");
        send(nyModus ? { ny: true, ai: !!aktiv.fraAi, hendelse: h } : { hendelse: h });
      });
      // ---------- Legg til hendelse ----------
      // Kreditten vises som prosent av AI-kapasiteten, ikke i kroner.
      const pst = (ore) => {
        const tot = row.ai_kreditt_ore || 1;
        const p = Math.max(0, Math.min(100, (ore / tot) * 100));
        return (p > 0 && p < 1 ? "<1" : Math.round(p)) + " %";
      };
      const igjen = () => (row.ai_kreditt_ore ?? 0) - (row.ai_brukt_ore ?? 0);
      function visKreditt() {
        const ore = igjen();
        $("n-ai").disabled = ore < 50;
        $("n-kreditt").textContent = ore < 50
          ? "AI-kapasiteten for denne analysen er brukt opp. Du kan fortsatt fylle ut hendelsen selv."
          : `AI-kapasitet igjen for denne analysen: ${pst(ore)}. En AI-vurdering bruker vanligvis rundt 5–10 %.`;
      }
      function apneNy() {
        $("n-hendelse").value = ""; $("n-arsak").value = ""; $("n-feil").textContent = ""; $("n-status").hidden = true;
        visKreditt(); $("ny-hendelse").showModal(); $("n-hendelse").focus();
      }
      $("n-avbryt").addEventListener("click", () => $("ny-hendelse").close());
      $("n-selv").addEventListener("click", () => {
        const navn = $("n-hendelse").value.trim();
        if (!navn) return ($("n-feil").textContent = "Skriv hvilken hendelse du vil legge til.");
        $("ny-hendelse").close();
        visRediger({ hendelse: navn, arsak: $("n-arsak").value.trim(), kategori: "Andre hendelser", fase: "Hele arrangementet",
          omrade: "", s: 3, k: 3, begrunnelse: "", risikoreduserende: [], konsekvensreduserende: [], s_etter: 3, k_etter: 3, kommentar: "" }, true);
      });
      $("n-ai").addEventListener("click", async () => {
        const navn = $("n-hendelse").value.trim();
        if (!navn) return ($("n-feil").textContent = "Skriv hvilken hendelse du vil legge til.");
        if (!(await bekreftSending("Dataene du har fylt inn sendes til AI. Kostnaden trekkes fra AI-kreditten for analysen."))) return;
        const knapper = document.querySelectorAll("#ny-hendelse button"); knapper.forEach((b) => (b.disabled = true));
        $("n-feil").textContent = ""; $("n-status").hidden = false;
        $("n-status").textContent = "AI vurderer hendelsen og søker på nettet ved behov. Dette tar vanligvis 15–40 sekunder …";
        try {
          const res = await Auth.ros("ai_hendelse", { id: row.id, hendelse: navn, arsak: $("n-arsak").value.trim() });
          row.ai_brukt_ore = (row.ai_kreditt_ore ?? 0) - res.igjen_ore;
          $("ny-hendelse").close();
          visRediger({ ...res.forslag, fraAi: true }, true);
          $("r-feil").textContent = "";
          $("rediger-tittel").textContent = `Ny hendelse – forslag fra AI (brukte ${pst(res.kostnad_ore)}, ${pst(res.igjen_ore)} igjen)`;
        } catch (e) {
          $("n-feil").textContent = e.message || "AI-vurderingen feilet.";
        } finally {
          knapper.forEach((b) => (b.disabled = false)); visKreditt(); $("n-status").hidden = true;
        }
      });

      // ---------- Endre svar på oppfølgingsspørsmål ----------
      function apneSvar() {
        const svar = row.answers || {};
        $("es-liste").innerHTML = (row.questions || []).map((q) => `<div class="field"><label for="es-${esc(q.id)}">${esc(q.tekst)}</label>
          <textarea id="es-${esc(q.id)}" data-q="${esc(q.id)}" maxlength="1000" style="min-height:3.5rem">${esc(svar[q.id] || "")}</textarea></div>`).join("");
        const ore = igjen();
        $("es-ok").disabled = ore < 50;
        $("es-kreditt").textContent = ore < 50 ? "AI-kapasiteten for denne analysen er brukt opp."
          : `AI-kapasitet igjen for denne analysen: ${pst(ore)}. En oppdatering bruker vanligvis rundt 5–15 %.`;
        $("es-feil").textContent = ""; $("es-status").hidden = true;
        $("endre-svar").showModal();
      }
      $("es-avbryt").addEventListener("click", () => $("endre-svar").close());
      $("es-ok").addEventListener("click", async () => {
        const svar = Object.fromEntries([...$("es-liste").querySelectorAll("textarea")].map((t) => [t.dataset.q, t.value.trim()]));
        const endret = Object.entries(svar).some(([k, v]) => v !== ((row.answers || {})[k] || ""));
        if (!endret) return ($("es-feil").textContent = "Du har ikke endret noen svar.");
        if (!(await bekreftSending("De endrede svarene og analysen sendes til AI. Kostnaden trekkes fra AI-kreditten for analysen."))) return;
        const knapper = document.querySelectorAll("#endre-svar button"); knapper.forEach((b) => (b.disabled = true));
        $("es-feil").textContent = ""; $("es-status").hidden = false;
        $("es-status").textContent = "AI vurderer hvilke hendelser som påvirkes. Dette tar vanligvis 20–60 sekunder …";
        try {
          const res = await Auth.ros("oppdater_svar", { id: row.id, svar });
          row.answers = res.answers; row.result = res.result;
          row.ai_brukt_ore = (row.ai_kreditt_ore ?? 0) - res.igjen_ore;
          $("endre-svar").close(); tegn();
          const tekst = (res.endret.length ? `Hendelse ${res.endret.join(", ")} er oppdatert.` : "Ingen hendelser ble påvirket av endringene.") +
            ` Sammendraget${row.profiler?.deltakersanitet ? " og saniteten for deltakerne" : ""} oppdateres ikke automatisk. Sjekk ${row.profiler?.deltakersanitet ? "dem" : "det"} og rediger ved behov.`;
          main.insertAdjacentHTML("afterbegin", `<div class="notice no-print">${esc(tekst)} Brukte ${pst(res.kostnad_ore)} av AI-kapasiteten, ${pst(res.igjen_ore)} igjen.</div>`);
          main.scrollIntoView({ block: "start" });
        } catch (e) { $("es-feil").textContent = e.message || "Oppdateringen feilet."; }
        finally { knapper.forEach((b) => (b.disabled = false)); $("es-status").hidden = true; }
      });

      // ---------- Eksport (PDF / Word) med forside og versjon ----------
      const versjonFor = (n) => { const v = 99 + Math.max(1, n); const maj = Math.floor(v / 100), min = v % 100;
        return `${maj}.${min === 0 ? "0" : min % 10 === 0 ? String(min / 10) : String(min).padStart(2, "0")}`; };
      let logoer = null; // kundens logobibliotek, hentes når eksportvinduet åpnes første gang
      function visLogo() {
        const har = !!row.logo_data;
        $("e-logo-bilde").hidden = !har; if (har) $("e-logo-bilde").src = row.logo_data;
        $("e-logo-tom").textContent = har ? "Logoen vises på forsiden." :
          "Ingen logo valgt. Forsiden viser da navnet på arrangementet. Last opp logoen til arrangementet hvis du vil ha den på forsiden.";
        $("e-logo-fjern").hidden = !har;
        const liste = (logoer || []).filter((l) => l.id !== row.logo_id);
        $("e-logoer").hidden = !liste.length;
        $("e-logo-liste").innerHTML = liste.map((l) => `<span class="logo-valg"><button type="button" data-bruk="${esc(l.id)}" title="Bruk denne logoen"><img src="${esc(l.data)}" alt="Logo"></button>` +
          `<button type="button" class="slett" data-slett="${esc(l.id)}" title="Slett logoen fra biblioteket" aria-label="Slett logoen">×</button></span>`).join("");
      }
      async function lastLogoer() {
        if (logoer) return;
        const { data } = await sb.from("logoer").select("id,data,created_at").order("created_at", { ascending: false });
        logoer = data || [];
      }
      $("e-logo-liste").addEventListener("click", async (ev) => {
        const bruk = ev.target.closest("[data-bruk]"), slett = ev.target.closest("[data-slett]");
        $("e-feil").textContent = "";
        try {
          if (bruk) {
            const l = logoer.find((x) => x.id === bruk.dataset.bruk);
            await Auth.ros("logo", { id: row.id, logo_id: l.id });
            row.logo_id = l.id; row.logo_data = l.data; visLogo();
          } else if (slett) {
            if (!confirm("Slette logoen fra biblioteket? Den forsvinner også fra andre analyser som bruker den.")) return;
            const { error } = await sb.from("logoer").delete().eq("id", slett.dataset.slett);
            if (error) throw new Error("Kunne ikke slette logoen.");
            logoer = logoer.filter((x) => x.id !== slett.dataset.slett); visLogo();
          }
        } catch (e) { $("e-feil").textContent = e.message || "Noe gikk galt."; }
      });
      // Eksportvalgene huskes i nettleseren til neste gang (DSB-henvisninger er av til vanlig).
      const FONTER = {
        "Calibri": "Calibri, Carlito, 'Segoe UI', Arial, sans-serif",
        "Arial": "Arial, Helvetica, 'Liberation Sans', sans-serif",
        "Verdana": "Verdana, 'DejaVu Sans', sans-serif",
        "Cambria": "Cambria, Caladea, Georgia, serif",
        "Georgia": "Georgia, 'DejaVu Serif', serif",
        "Times New Roman": "'Times New Roman', Times, 'Liberation Serif', serif",
      };
      const fontKnapp = $("e-font-knapp"), fontListe = $("e-font-liste");
      fontListe.innerHTML = Object.entries(FONTER).map(([navn, stakk]) =>
        `<li role="option" data-font="${navn}" style="font-family:${stakk.replace(/"/g, "&quot;")}">${navn}</li>`).join("");
      const settFont = (navn) => {
        $("e-font").value = navn;
        fontKnapp.textContent = navn; fontKnapp.style.fontFamily = FONTER[navn];
        fontListe.querySelectorAll("li").forEach((li) => li.setAttribute("aria-selected", String(li.dataset.font === navn)));
      };
      const lukkFonter = () => { fontListe.hidden = true; fontKnapp.setAttribute("aria-expanded", "false"); };
      const apneFonter = () => {
        fontListe.hidden = false; fontKnapp.setAttribute("aria-expanded", "true");
        (fontListe.querySelector('[aria-selected="true"]') || fontListe.firstElementChild).classList.add("aktiv");
        fontListe.focus();
      };
      fontKnapp.addEventListener("click", () => (fontListe.hidden ? apneFonter() : lukkFonter()));
      fontListe.addEventListener("click", (ev) => { const li = ev.target.closest("li"); if (li) { settFont(li.dataset.font); lukkFonter(); fontKnapp.focus(); } });
      fontListe.addEventListener("keydown", (ev) => {
        const alle = [...fontListe.children], i = alle.findIndex((li) => li.classList.contains("aktiv"));
        const flytt = (n) => { alle.forEach((li) => li.classList.remove("aktiv")); alle[(n + alle.length) % alle.length].classList.add("aktiv"); };
        if (ev.key === "ArrowDown") { ev.preventDefault(); flytt(i + 1); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); flytt(i - 1); }
        else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); if (alle[i]) settFont(alle[i].dataset.font); lukkFonter(); fontKnapp.focus(); }
        else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); lukkFonter(); fontKnapp.focus(); }
      });
      document.addEventListener("click", (ev) => { if (!ev.target.closest(".fontvelger")) lukkFonter(); });
      settFont("Calibri");
      try {
        const lagret = JSON.parse(localStorage.getItem("arros-eksportvalg") || "{}");
        if (FONTER[lagret.font]) settFont(lagret.font);
        if (typeof lagret.rammer === "boolean") $("e-rammer").checked = lagret.rammer;
      } catch {}
      const eksportValg = () => ({ font: $("e-font").value, rammer: $("e-rammer").checked, dsb: $("e-dsb").checked });
      function apneEksport() {
        $("e-feil").textContent = ""; $("e-status").hidden = true; visLogo();
        lastLogoer().then(visLogo).catch(() => {});
        $("e-dsb").checked = false;
        $("e-versjon").textContent = `Denne eksporten blir versjon ${versjonFor((row.eksport_antall || 0) + 1)}.`;
        $("eksport").showModal();
      }
      // Skalerer ned logoen i nettleseren før den lagres (maks 800 × 400 px).
      const skalerLogo = (fil) => new Promise((ok, feil) => {
        const r = new FileReader();
        r.onerror = () => feil(new Error("Kunne ikke lese bildet."));
        r.onload = () => {
          const img = new Image();
          img.onerror = () => feil(new Error("Filen er ikke et gyldig bilde."));
          img.onload = () => {
            const k = Math.min(1, 800 / img.naturalWidth, 400 / img.naturalHeight);
            const c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            let url = c.toDataURL("image/png");
            if (url.length > 650000) url = c.toDataURL("image/jpeg", 0.85);
            ok(url);
          };
          img.src = r.result;
        };
        r.readAsDataURL(fil);
      });
      $("e-logo-fil").addEventListener("change", async (ev) => {
        const fil = ev.target.files?.[0]; ev.target.value = "";
        if (!fil) return;
        $("e-feil").textContent = ""; $("e-status").hidden = false; $("e-status").textContent = "Laster opp logo …";
        try {
          const url = await skalerLogo(fil);
          const svar = await Auth.ros("logo", { id: row.id, logo: url });
          row.logo_id = svar.logo_id; row.logo_data = url;
          if (logoer && !logoer.some((x) => x.id === svar.logo_id)) logoer.unshift({ id: svar.logo_id, data: url });
          visLogo();
        } catch (e) { $("e-feil").textContent = e.message || "Kunne ikke laste opp logoen."; }
        finally { $("e-status").hidden = true; }
      });
      $("e-logo-fjern").addEventListener("click", async () => {
        try { await Auth.ros("logo", { id: row.id }); row.logo_id = null; row.logo_data = null; visLogo(); }
        catch (e) { $("e-feil").textContent = e.message || "Kunne ikke fjerne logoen."; }
      });
      $("e-avbryt").addEventListener("click", () => $("eksport").close());
      const lastDocx = () => window.docx ? Promise.resolve() : new Promise((ok, feil) => {
        const sc = document.createElement("script");
        sc.src = "js/vendor/docx-9.8.1.js";
        sc.onload = () => ok(); sc.onerror = () => feil(new Error("Kunne ikke laste Word-modulen. Sjekk nettforbindelsen og prøv igjen."));
        document.head.appendChild(sc);
      });
      const filnavn = (v, ext) => `ROS-analyse ${String(row.title || "arrangement").replace(/[^\p{L}\p{N} _.-]+/gu, "").trim()} v${v}.${ext}`;
      $("e-ok").addEventListener("click", async () => {
        const format = document.querySelector('input[name="e-format"]:checked').value;
        const valg = eksportValg();
        try { localStorage.setItem("arros-eksportvalg", JSON.stringify({ font: valg.font, rammer: valg.rammer })); } catch {}
        const knapper = document.querySelectorAll("#eksport button, #eksport input"); knapper.forEach((b) => (b.disabled = true));
        $("e-feil").textContent = ""; $("e-status").hidden = false; $("e-status").textContent = format === "word" ? "Lager Word-fil …" : "Klargjør PDF …";
        try {
          if (format === "word") await lastDocx();
          const res = await Auth.ros("eksport", { id: row.id, format });
          row.eksport_antall = res.antall;
          if (format === "word") {
            const blob = await window.RosWord.lag(row, res.versjon, valg);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob); a.download = filnavn(res.versjon, "docx");
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            $("eksport").close();
          } else {
            $("eksport").close();
            main.insertAdjacentHTML("afterbegin", RosRender.forside(row, res.versjon));
            const tittel = document.title;
            document.title = filnavn(res.versjon, "pdf").replace(/\.pdf$/, "");
            // Valgene gjelder bare utskriften: klasser på <body> og skrift som CSS-variabel.
            const kl = ["eks-font", ...(valg.rammer ? [] : ["eks-uten-rammer"]), ...(valg.dsb ? [] : ["eks-uten-dsb"])];
            document.body.classList.add(...kl);
            document.body.style.setProperty("--eks-font", FONTER[valg.font]);
            const rydd = () => { main.querySelector(".forside")?.remove(); document.title = tittel;
              document.body.classList.remove(...kl); document.body.style.removeProperty("--eks-font");
              window.removeEventListener("afterprint", rydd); };
            window.addEventListener("afterprint", rydd);
            setTimeout(() => window.print(), 50);
          }
        } catch (e) {
          $("e-feil").textContent = e.message || "Eksporten feilet.";
        } finally { knapper.forEach((b) => (b.disabled = false)); $("e-status").hidden = true; }
      });

      // ---------- Engelske sammendrag (lagres i analysen, 3 inkludert, flere fra kontoen; lastes ned som PDF eller Word) ----------
      const MAKS_ENGELSK = 3;
      const erRigg = (h) => ["Opprigg", "Nedrigg"].includes(h.fase) || (h.kategori === "HMS under opprigg, avvikling og nedrigg" && h.fase === "Hele arrangementet");
      const ENGELSK_NAVN = { avvikling: "Under avviklingen", rigg: "Opp- og nedrigg" };
      const engelske = () => row.result?.engelske || [];
      let engelskPott = null; // ekstra sammendrag til gode på kontoen (hentes første gang vinduet åpnes)
      // Samme fingeravtrykk som i ros-ai, så vi kan si fra hvis analysen er endret etter at et sammendrag ble laget.
      async function fingeravtrykk() {
        const r = row.result || {};
        const tekst = JSON.stringify([row.event, row.sanitet, row.answers, r.sammendrag, r.hendelser]);
        const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tekst));
        return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      async function visEngelske() {
        const liste = [...engelske()].reverse();
        const fp = liste.length ? await fingeravtrykk().catch(() => null) : null;
        $("en-lagrede").innerHTML = liste.length ? liste.map((x) => {
          const tid = new Date(x.generert).toLocaleString("nb-NO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
          return `<div class="en-rad"><div><strong>${esc(ENGELSK_NAVN[x.type] || x.type)}</strong> <span class="small muted">· laget ${esc(tid)}</span>` +
            (fp && x.fp && x.fp !== fp ? `<div class="small en-endret">Analysen er endret etter at dette sammendraget ble laget.</div>` : "") + `</div>` +
            `<span class="row" style="gap:0.4rem"><button type="button" class="btn ghost" data-en-pdf="${esc(x.id)}">PDF</button>` +
            `<button type="button" class="btn ghost" data-en-word="${esc(x.id)}">Word</button></span></div>`;
        }).join("") : '<p class="small muted" style="margin:0">Du har ikke laget noen engelske sammendrag for denne analysen ennå.</p>';
        // 3 inkludert per analyse; utover det brukes potten på kontoen (kjøpte sammendrag, felles for alle analysene).
        if (engelskPott === null) {
          const { data } = await sb.from("profiles").select("engelsk_kreditt").eq("id", user.id).maybeSingle();
          engelskPott = data?.engelsk_kreditt ?? 0;
        }
        const brukt = engelske().length, inklIgjen = Math.max(0, MAKS_ENGELSK - brukt);
        $("en-teller").textContent = `${Math.min(brukt, MAKS_ENGELSK)} av ${MAKS_ENGELSK} inkluderte brukt` +
          (engelskPott > 0 ? ` · ${engelskPott} ekstra til gode på kontoen` : "");
        const kanLage = inklIgjen > 0 || engelskPott > 0;
        $("en-ok").disabled = !kanLage;
        $("en-kjop").hidden = kanLage;
        const harRigg = (row.result?.hendelser || []).some(erRigg);
        const r = document.querySelector('input[name="en-type"][value="rigg"]');
        r.disabled = !harRigg; $("en-type-rigg").classList.toggle("deaktivert", !harRigg);
        $("en-rigg-tekst").textContent = "Analysen har ingen hendelser i opp- eller nedrigg."; $("en-rigg-tekst").hidden = harRigg;
        if (!harRigg && r.checked) document.querySelector('input[name="en-type"][value="avvikling"]').checked = true;
      }
      function apneEngelsk(melding) {
        $("en-feil").textContent = ""; $("en-jobber").hidden = true;
        $("en-melding").hidden = !melding; $("en-melding").textContent = melding || "";
        visEngelske();
        $("engelsk").showModal();
      }
      $("en-avbryt").addEventListener("click", () => $("engelsk").close());

      // Tilleggskjøp: 10 engelske sammendrag til (59 kr inkl. mva) via Stripe. Betalingen registreres av stripe-webhook.
      async function betaling(body) {
        const { data: { session } } = await sb.auth.getSession();
        const res = await fetch(ARROS_CONFIG.supabaseUrl + "/functions/v1/betaling", {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: ARROS_CONFIG.supabaseKey, Authorization: "Bearer " + session.access_token },
          body: JSON.stringify(body),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "Noe gikk galt. Prøv igjen.");
        return j;
      }
      $("en-kjop-knapp").addEventListener("click", async () => {
        const knapp = $("en-kjop-knapp"); knapp.disabled = true; $("en-feil").textContent = "";
        try {
          const r = await betaling({ action: "kjop_engelsk", analyse_id: row.id });
          location.href = r.url;
        } catch (e) { $("en-feil").textContent = e.message; knapp.disabled = false; }
      });
      // Tilbake fra Stripe: vent på at betalingen er registrert, hent nytt tak og åpne vinduet.
      async function etterKjopEngelsk() {
        const q = new URLSearchParams(location.search);
        const betalt = q.get("betalt"), avbrutt = q.get("avbrutt");
        if (!betalt && !avbrutt) return;
        if (q.get("oppdatering")) return etterKjopOppdatering(betalt, avbrutt);
        history.replaceState(null, "", "ros.html?id=" + encodeURIComponent(row.id));
        if (avbrutt) return apneEngelsk("Kjøpet ble avbrutt. Du er ikke belastet.");
        apneEngelsk("Bekrefter betalingen …");
        for (let i = 0; i < 12; i++) {
          try {
            const r = await betaling({ action: "status", kjop_id: betalt });
            if (r.status === "betalt") {
              engelskPott = null; // hentes på nytt
              await visEngelske();
              $("en-melding").textContent = "Takk! Betalingen er mottatt. Du har fått 10 engelske sammendrag til gode, og de kan brukes på alle analysene dine.";
              return;
            }
          } catch { /* prøv igjen */ }
          await new Promise((r) => setTimeout(r, 2000));
        }
        $("en-melding").hidden = true;
        $("en-feil").textContent = "Betalingen er ikke bekreftet ennå. Last siden på nytt om litt, og ta kontakt hvis sammendragene ikke dukker opp.";
      }
      // ---------- Oppdatering av analysen (ny research før arrangementet) ----------
      // Én oppdatering er inkludert per analyse; flere ligger i en pott på kontoen (kjøpes for 49 kr stk.).
      // Kjøres i to steg (oppdater_research, så oppdater_hendelser). Feiler steg 2, kan det kjøres igjen uten ny kostnad.
      const INKL_OPPDATERINGER = 1;
      let oppdaterPott = null, opArtister = [];
      const musikk = () => row.event?.arrtype === "Musikkarrangement";
      function visOpArtister() {
        $("op-artistliste").innerHTML = opArtister.map((a, i) => `<span class="op-artist">${esc(a)}<button type="button" data-fjern-artist="${i}" aria-label="Fjern ${esc(a)}">×</button></span>`).join("") ||
          '<span class="small muted">Ingen artister.</span>';
      }
      $("op-artistliste").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-fjern-artist]"); if (!b) return;
        opArtister.splice(Number(b.dataset.fjernArtist), 1); visOpArtister();
      });
      function leggTilArtist() {
        const n = $("op-ny-artist").value.trim();
        if (n && !opArtister.some((a) => a.toLowerCase() === n.toLowerCase())) opArtister.push(n);
        $("op-ny-artist").value = ""; visOpArtister(); $("op-ny-artist").focus();
      }
      $("op-legg-til").addEventListener("click", leggTilArtist);
      $("op-ny-artist").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); leggTilArtist(); } });
      async function visOppdater() {
        if (oppdaterPott === null) {
          const { data } = await sb.from("profiles").select("oppdatering_kreditt").eq("id", user.id).maybeSingle();
          oppdaterPott = data?.oppdatering_kreditt ?? 0;
        }
        const tidligere = row.result?.oppdateringer || [];
        const pagaar = row.result?.oppdatering_pagaar;
        const inklIgjen = Math.max(0, INKL_OPPDATERINGER - tidligere.length);
        $("op-teller").textContent = (inklIgjen ? "1 oppdatering inkludert" : "Den inkluderte oppdateringen er brukt") +
          (oppdaterPott > 0 ? ` · ${oppdaterPott} til gode på kontoen` : "");
        const kan = !!pagaar || inklIgjen > 0 || oppdaterPott > 0;
        $("op-kjop").hidden = kan;
        $("op-ok").disabled = !kan;
        $("op-ok").textContent = pagaar ? "Fullfør oppdateringen" : "Oppdater nå";
        const dager = Math.round((Date.parse(row.event?.dato_fra) - Date.now()) / 864e5);
        $("op-tips").textContent = pagaar ? "En oppdatering ble startet, men ikke fullført. Fullfør den uten ny kostnad."
          : dager < 0 ? "Arrangementet har allerede vært."
          : dager > 60 ? `Arrangementet er om ${dager} dager. Vi anbefaler å oppdatere kort tid før arrangementet, for eksempel 2–4 uker før. Da er kalendere, veiarbeid og kollektivendringer oftere publisert.`
          : `Arrangementet er om ${dager} dager. Vi anbefaler å oppdatere kort tid før arrangementet, for eksempel 2–4 uker før.${dager <= 9 ? " Værvarselet tas med." : ""}`;
        $("op-tidligere").hidden = !tidligere.length;
        $("op-tidligere").textContent = tidligere.length ? "Tidligere oppdateringer: " + tidligere.map((o) => new Date(o.tidspunkt).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" })).join(", ") + "." : "";
        $("op-artister").hidden = !musikk() || !!pagaar;
      }
      function apneOppdater(melding) {
        $("op-feil").textContent = ""; $("op-jobber").hidden = true;
        $("op-melding").hidden = !melding; $("op-melding").textContent = melding || "";
        opArtister = [...(row.event?.artister || [])]; visOpArtister();
        visOppdater();
        $("oppdater").showModal();
      }
      $("op-avbryt").addEventListener("click", () => $("oppdater").close());
      $("op-ok").addEventListener("click", async () => {
        const pagaar = !!row.result?.oppdatering_pagaar;
        if (!pagaar && musikk() && !opArtister.length) return ($("op-feil").textContent = "Legg inn minst én artist.");
        if (!pagaar && !(await bekreftSending("Analysen sendes til AI, som søker på nettet etter nye opplysninger og vurderer hendelsene på nytt."))) return;
        const knapper = document.querySelectorAll("#oppdater button, #oppdater input"); knapper.forEach((b) => (b.disabled = true));
        $("op-feil").textContent = ""; $("op-melding").hidden = true; $("op-jobber").hidden = false;
        try {
          if (!pagaar) {
            $("op-jobb-tekst").textContent = "Søker etter nye opplysninger …"; $("op-jobb-sub").textContent = "Steg 1 av 2. Dette tar vanligvis 1–2 minutter. La vinduet stå åpent.";
            const gamle = row.event?.artister || [];
            const endret = musikk() && (opArtister.length !== gamle.length || opArtister.some((a, i) => a !== gamle[i]));
            const r1 = await Auth.ros("oppdater_research", { id: row.id, ...(endret ? { artister: opArtister } : {}) });
            row.result = { ...row.result, oppdatering_pagaar: r1.pagaar };
            if (typeof r1.oppdatering_kreditt === "number") oppdaterPott = r1.oppdatering_kreditt;
          }
          $("op-jobb-tekst").textContent = "Vurderer hendelsene på nytt …"; $("op-jobb-sub").textContent = "Steg 2 av 2. Dette tar vanligvis 30–90 sekunder.";
          const r2 = await Auth.ros("oppdater_hendelser", { id: row.id });
          row.result = r2.result; row.event = r2.event; row.profiler = r2.profiler;
          $("oppdater").close(); tegn();
          visOppdateringResultat(r2.oppdatering);
        } catch (e) {
          $("op-feil").textContent = (e.message || "Oppdateringen feilet.") + (row.result?.oppdatering_pagaar ? " Funnene er lagret. Trykk «Fullfør oppdateringen» for å prøve igjen uten ny kostnad." : "");
        } finally {
          knapper.forEach((b) => (b.disabled = false)); $("op-jobber").hidden = true;
          await visOppdater();
        }
      });
      // Etter en oppdatering: vis hva som er nytt, med lenker rett til hendelsene i «Tiltak og restrisiko».
      function visOppdateringResultat(o) {
        const hs = row.result?.hendelser || [];
        const h = (n) => hs.find((x) => x.nr === n);
        const vis = (n) => `<button type="button" class="btn ghost op-vis" data-vis-nr="${n}">Vis</button>`;
        const deler = [];
        if (o.oppsummering) deler.push(`<p>${esc(o.oppsummering)}</p>`);
        if (o.artister && (o.artister.lagt_til.length || o.artister.fjernet.length)) deler.push(`<p class="small">` +
          (o.artister.lagt_til.length ? `<strong>Artister lagt til:</strong> ${esc(o.artister.lagt_til.join(", "))}. ` : "") +
          (o.artister.fjernet.length ? `<strong>Artister fjernet:</strong> ${esc(o.artister.fjernet.join(", "))}.` : "") + "</p>");
        deler.push(`<h3 class="opr-h">Vurdert på nytt (${o.endret.length})</h3>` + (o.endret.length ? `<ul class="opr-liste">${o.endret.map((n) =>
          `<li><div><strong>${n}. ${esc(h(n)?.hendelse || "")}</strong>${o.risiko?.[n] ? `<div class="small muted">Risiko ${esc(RosRender.risikoEndring(o.risiko[n]))}</div>` : ""}` +
          `${o.hvorfor?.[n] ? `<div class="small">${esc(o.hvorfor[n])}</div>` : ""}</div>${vis(n)}</li>`).join("")}</ul>` : '<p class="small muted">Ingen hendelser ble endret.</p>'));
        if (o.lagt_til.length) deler.push(`<h3 class="opr-h">Nye hendelser (${o.lagt_til.length})</h3><ul class="opr-liste">${o.lagt_til.map((n) => {
          const x = h(n); return `<li><div><strong>${n}. ${esc(x?.hendelse || "")}</strong>${x ? `<div class="small muted">${esc(x.kategori)} · risiko uten tiltak ${x.s * x.k}, etter tiltak ${x.s_etter * x.k_etter}</div>` : ""}` +
          `${x?.begrunnelse ? `<div class="small">${esc(x.begrunnelse)}</div>` : ""}</div>${vis(n)}</li>`; }).join("")}</ul>`);
        $("opr-innhold").innerHTML = deler.join("");
        $("op-resultat").showModal();
      }
      function visHendelse(n) {
        const tr = document.getElementById("tiltak-" + n);
        if (!tr) return;
        tr.scrollIntoView({ block: "center", behavior: "smooth" });
        tr.classList.remove("fremhev"); void tr.offsetWidth; tr.classList.add("fremhev");
      }
      $("opr-innhold").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-vis-nr]"); if (!b) return;
        $("op-resultat").close(); visHendelse(Number(b.dataset.visNr));
      });
      $("opr-lukk").addEventListener("click", () => $("op-resultat").close());
      $("opr-til-oppdateringer").addEventListener("click", () => {
        $("op-resultat").close();
        document.querySelector(".panel.oppdatering")?.scrollIntoView({ block: "start", behavior: "smooth" });
      });
      // Lenkene i «Oppdateringer» fremhever raden de peker på.
      main.addEventListener("click", (ev) => {
        const a = ev.target.closest('a[href^="#tiltak-"]'); if (!a) return;
        ev.preventDefault(); visHendelse(Number(a.getAttribute("href").slice(8)));
      });

      $("op-kjop-knapp").addEventListener("click", async () => {
        const knapp = $("op-kjop-knapp"); knapp.disabled = true; $("op-feil").textContent = "";
        try {
          const r = await betaling({ action: "kjop_oppdatering", analyse_id: row.id });
          location.href = r.url;
        } catch (e) { $("op-feil").textContent = e.message; knapp.disabled = false; }
      });
      async function etterKjopOppdatering(betalt, avbrutt) {
        history.replaceState(null, "", "ros.html?id=" + encodeURIComponent(row.id));
        if (avbrutt) return apneOppdater("Kjøpet ble avbrutt. Du er ikke belastet.");
        apneOppdater("Bekrefter betalingen …");
        for (let i = 0; i < 12; i++) {
          try {
            const r = await betaling({ action: "status", kjop_id: betalt });
            if (r.status === "betalt") {
              oppdaterPott = null; await visOppdater();
              $("op-melding").textContent = "Takk! Betalingen er mottatt. Du har fått én oppdatering til gode, og den kan brukes på alle analysene dine.";
              return;
            }
          } catch { /* prøv igjen */ }
          await new Promise((r) => setTimeout(r, 2000));
        }
        $("op-melding").hidden = true;
        $("op-feil").textContent = "Betalingen er ikke bekreftet ennå. Last siden på nytt om litt, og ta kontakt hvis oppdateringen ikke dukker opp.";
      }

      if (row && row.status === "ferdig" && user && row.user_id === user.id) etterKjopEngelsk();
      const filnavnEn = (x, ext) => `${x.type === "rigg" ? "Rigging safety summary" : "Event safety summary"} ${String(row.title || "event").replace(/[^\p{L}\p{N} _.-]+/gu, "").trim()}.${ext}`;
      $("en-ok").addEventListener("click", async () => {
        const type = document.querySelector('input[name="en-type"]:checked').value;
        const knapper = document.querySelectorAll("#engelsk button, #engelsk input"); knapper.forEach((b) => (b.disabled = true));
        $("en-feil").textContent = ""; $("en-jobber").hidden = false;
        try {
          const res = await Auth.ros("engelsk", { id: row.id, type });
          const { engelsk: _gammel, ...resten } = row.result || {};
          row.result = { ...resten, engelske: res.engelske };
          if (typeof res.engelsk_kreditt === "number") engelskPott = res.engelsk_kreditt;
        } catch (e) {
          $("en-feil").textContent = e.message || "Kunne ikke lage sammendraget.";
        } finally {
          knapper.forEach((b) => (b.disabled = false)); $("en-jobber").hidden = true;
          await visEngelske();
        }
      });
      $("en-lagrede").addEventListener("click", async (ev) => {
        const pdf = ev.target.closest("[data-en-pdf]"), word = ev.target.closest("[data-en-word]");
        const x = engelske().find((y) => y.id === (pdf?.dataset.enPdf || word?.dataset.enWord));
        if (!x) return;
        const valg = eksportValg();
        $("en-feil").textContent = "";
        try {
          if (word) {
            await lastDocx();
            const blob = await window.RosWord.engelsk(row, x, valg);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob); a.download = filnavnEn(x, "docx");
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          } else {
            $("engelsk").close();
            const ark = document.createElement("div");
            ark.className = "en-utskrift"; ark.innerHTML = RosRender.engelskArk(row, x);
            document.body.appendChild(ark);
            const tittel = document.title;
            document.title = filnavnEn(x, "pdf").replace(/\.pdf$/, "");
            const kl = ["skriv-engelsk", ...(valg.rammer ? [] : ["eks-uten-rammer"])];
            document.body.classList.add(...kl);
            document.body.style.setProperty("--eks-font", FONTER[valg.font]);
            const rydd = () => { ark.remove(); document.title = tittel; document.body.classList.remove(...kl);
              document.body.style.removeProperty("--eks-font"); window.removeEventListener("afterprint", rydd); };
            window.addEventListener("afterprint", rydd);
            setTimeout(() => window.print(), 50);
          }
        } catch (e) { $("en-feil").textContent = e.message || "Nedlastingen feilet."; }
      });

      $("r-slett").addEventListener("click", () => {
        if (confirm(`Slette hendelse ${aktiv.nr} «${aktiv.hendelse}» fra analysen? Hendelsene etter blir nummerert på nytt.`)) send({ slett: aktiv.nr });
      });
      $("r-tilbake").addEventListener("click", () => {
        if (confirm("Tilbakestille hendelsen til den opprinnelige vurderingen? De manuelle endringene går tapt.")) send({ tilbakestill: aktiv.nr });
      });
    })();
  
