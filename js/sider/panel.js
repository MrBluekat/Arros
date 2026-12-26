// Skriptet til panel.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    const $ = (id) => document.getElementById(id);

    (async () => {
      // Feil fra Google/Supabase kommer tilbake i adressen – send den videre til innloggingssiden så den vises.
      const q = new URLSearchParams(location.search);
      const hq = new URLSearchParams(location.hash.slice(1));
      const oauthError = q.get("error_description") || hq.get("error_description");
      if (oauthError) {
        location.replace(Auth.url("logg-inn.html") + "?error_description=" + encodeURIComponent(oauthError));
        return;
      }
      const user = await Auth.requireUser();
      if (!user) return;
      // Fjern ?code= fra adresselinjen etter innlogging med Google
      if (location.search) history.replaceState(null, "", location.pathname);

      const p = await Auth.loadProfile();
      await Auth.syncTheme();

      const name = p?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email;
      const first = name.split(" ")[0];
      const h = new Date().getHours();
      const hello = h < 5 ? "God natt" : h < 10 ? "God morgen" : h < 18 ? "Hei" : "God kveld";
      $("greeting").textContent = `${hello}, ${first}`;
      $("today").textContent = new Date().toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

      $("user-name").textContent = name;
      $("user-org").textContent = p?.organization || "";
      $("acc-name").textContent = name;
      $("acc-email").textContent = user.email;
      $("acc-org").textContent = p?.organization || "–";
      const provider = user.app_metadata?.provider;
      $("acc-provider").textContent = provider === "google" ? "Google" : /vipps/i.test(provider || "") ? "Vipps" : "E-post og passord";
      // Endre passord bare for kontoer med e-post og passord (ikke Google).
      $("pw-btn").hidden = !(user.identities || [{ provider }]).some((i) => i.provider === "email");
      visKreditt(p);
      if (p?.role === "admin") $("admin-link").hidden = false;
      if (q.get("betalt")) ventPaBetaling(q.get("betalt"), q.get("start") === "1");
      else if (q.get("avbrutt")) melding("Betalingen ble avbrutt. Du er ikke belastet.", "");

      await loadAnalyses();
      document.body.classList.remove("loading");
    })();

    const STATUS = {
      research: ["Pågår", "accent"], detaljer: ["Venter på deg", "warn"], sporsmal: ["Venter på svar", "warn"], analyserer: ["Pågår", "accent"], tiltak: ["Pågår", "accent"],
      oppsummerer: ["Pågår", "accent"], kontroll: ["Pågår", "accent"], ferdig: ["Ferdig", "success"], feil: ["Feil", ""],
    };
    const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    async function loadAnalyses() {
      // Eksempelanalysen er lesbar for alle innloggede, men skal ikke stå i «Mine ROS-analyser».
      const { data, error } = await sb.from("ros_analyses").select("id,title,status,created_at,event").eq("eksempel", false).order("created_at", { ascending: false }).limit(50);
      if (error || !data?.length) return;
      $("ros-count").textContent = data.length;
      $("ros-list-body").innerHTML = '<ul class="ros-list">' + data.map((r) => {
        const [label, cls] = STATUS[r.status] || [r.status, ""];
        const href = r.status === "ferdig" ? "ros.html?id=" + r.id : "ny-ros.html?id=" + r.id;
        const when = new Date(r.created_at).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" });
        return `<li><a href="${href}"><div><strong>${escH(r.title)}</strong><div class="meta">${escH(r.event?.adresse?.tekst || r.event?.sted || "")} · laget ${when}</div></div><span class="badge ${cls}">${label}</span></a></li>`;
      }).join("") + "</ul>";
    }

    $("logout-btn").onclick = () => Auth.logout();

    // Ny ROS: steg 1 er bekreftelse og samtykke, steg 2 er betaling hvis brukeren ikke har en analyse til gode.
    // Bekreftelsen ligger i js/ansvar.js (brukes også i steg 1 når bekreftelsen har gått ut på tid).
    const DISCLAIMER_VERSION = Ansvar.DISCLAIMER_VERSION;
    const dlg = $("pay-dialog");
    document.querySelectorAll("[data-new-ros]").forEach((b) => b.addEventListener("click", async () => {
      if (!(await Ansvar.apne())) return;
      // Admin eller kjøpt kreditt -> rett til veiviseren. Ellers betaling.
      const prof = Auth.profile;
      if (prof && (prof.role === "admin" || prof.ros_credits > 0)) { location.href = "ny-ros.html"; return; }
      apneBetaling(true);
    }));
    $("pay-close").onclick = () => dlg.close();

    // ---------- Betaling ----------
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
    const kr = (ore) => (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: ore % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " kr";
    let prisNa = null, kodeNa = "", stripePa = false, startEtter = false;
    const antall = () => Math.min(50, Math.max(1, Math.round(Number($("pay-antall").value) || 1)));
    const analyser = (n) => n === 1 ? "1 analyse" : `${n} analyser`;
    function visPris(p, beskrivelse) {
      prisNa = p;
      const rader = [[p.antall > 1 ? `${p.antall} × ${kr(p.enhetspris_ore)} eks. mva` : "Pris eks. mva", kr(p.pris_ore_eks_mva)]];
      if (p.rabatt_ore) rader.push([`Rabatt${beskrivelse ? " (" + beskrivelse + ")" : ""}`, "−" + kr(p.rabatt_ore)]);
      rader.push([`Mva ${p.mva_prosent} %`, kr(p.mva_ore)], ["Å betale", `<strong>${kr(p.total_ore)}</strong>`]);
      $("pay-oppsett").innerHTML = rader.map(([a, b]) => `<dt>${escH(a)}</dt><dd>${b.startsWith("<strong>") ? b : escH(b)}</dd>`).join("");
      const gratis = p.total_ore === 0;
      $("pay-go").textContent = gratis ? "Hent gratis analyse" : `Betal ${kr(p.total_ore)} med kort`;
      $("pay-go").disabled = !gratis && !stripePa;
      $("pay-error").textContent = !gratis && !stripePa ? "Kortbetaling er ikke satt opp ennå." : "";
    }
    async function apneBetaling(start = false) {
      if (start !== null) {
        startEtter = !!start;
        $("pay-antall").value = 1;
        $("pay-tittel").textContent = startEtter ? "Kjøp en ROS-analyse" : "Kjøp ROS-analyser";
      }
      kodeNa = ""; $("pay-kode").value = ""; $("pay-kode-info").textContent = ""; $("pay-error").textContent = "";
      $("pay-kode-felt").hidden = true; $("pay-vis-kode").hidden = false;
      $("pay-go").disabled = true;
      $("pay-oppsett").innerHTML = "<dt>Pris</dt><dd>Henter pris …</dd>";
      if (!dlg.open) dlg.showModal();
      try { const p = await betaling({ action: "pris", antall: antall() }); stripePa = p.stripe; visPris(p); }
      catch (e) { $("pay-error").textContent = e.message; }
    }
    let antallTimer;
    function antallEndret() {
      $("pay-antall").value = antall();
      clearTimeout(antallTimer);
      antallTimer = setTimeout(async () => {
        try {
          const p = kodeNa ? await betaling({ action: "sjekk_kode", kode: kodeNa, antall: antall() }) : await betaling({ action: "pris", antall: antall() });
          visPris(p, p.beskrivelse);
        } catch (e) { $("pay-error").textContent = e.message; }
      }, 250);
    }
    $("pay-minus").onclick = () => { $("pay-antall").value = antall() - 1; antallEndret(); };
    $("pay-pluss").onclick = () => { $("pay-antall").value = antall() + 1; antallEndret(); };
    $("pay-antall").addEventListener("change", antallEndret);
    document.querySelectorAll("[data-kjop]").forEach((b) => b.addEventListener("click", () => apneBetaling(false)));

    $("pay-vis-kode").onclick = () => {
      $("pay-vis-kode").hidden = true; $("pay-kode-felt").hidden = false; $("pay-kode").focus();
    };
    $("pay-bruk").onclick = async () => {
      const kode = $("pay-kode").value.trim();
      const info = $("pay-kode-info");
      if (!kode) { kodeNa = ""; info.textContent = ""; await apneBetaling(null); $("pay-vis-kode").click(); return; }
      $("pay-bruk").disabled = true; info.className = "small"; info.textContent = "Sjekker koden …";
      try {
        const p = await betaling({ action: "sjekk_kode", kode, antall: antall() });
        kodeNa = p.kode; info.className = "small ok-text"; info.textContent = `Koden ${p.kode} gir ${p.beskrivelse.toLowerCase()}.`;
        visPris(p, p.beskrivelse);
      } catch (e) { kodeNa = ""; info.className = "small error-text"; info.textContent = e.message; }
      $("pay-bruk").disabled = false;
    };
    $("pay-kode").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("pay-bruk").click(); } });
    $("pay-go").onclick = async () => {
      const btn = $("pay-go"); btn.disabled = true; $("pay-error").textContent = "";
      const tekst = btn.textContent; btn.textContent = "Et øyeblikk …";
      try {
        const r = await betaling({ action: "kjop", kode: kodeNa, antall: antall(), start: startEtter, sti: location.pathname });
        if (r.gratis) {
          dlg.close();
          await oppdaterKreditt();
          const t = `Rabattkoden er brukt, og ${analyser(r.antall ?? antall())} er lagt til kontoen din.`;
          if (startEtter) await startEtterKjop(t); else melding(t, "success");
          return;
        }
        location.href = r.url;
      } catch (e) { $("pay-error").textContent = e.message; btn.textContent = tekst; btn.disabled = false; }
    };

    function visKreditt(p) {
      // «Kjøp flere analyser» vises bare når kunden allerede har analyser til gode. Med 0 går kjøpet via «Kom i gang».
      document.querySelectorAll("[data-kjop]").forEach((b) => (b.hidden = p?.role === "admin" || (p?.ros_credits ?? 0) < 1));
      const n = p?.role === "admin" ? "Ubegrenset (admin)" : String(p?.ros_credits ?? 0);
      $("acc-credits").textContent = n;
      // Kjøpte engelske sammendrag ligger i en pott på kontoen og kan brukes på alle analysene.
      // Vises bare når kunden har kjøpte sammendrag til gode.
      const en = p?.engelsk_kreditt ?? 0;
      $("acc-engelsk").textContent = String(en);
      $("acc-engelsk-dt").hidden = $("acc-engelsk-dd").hidden = en < 1;
      const op = p?.oppdatering_kreditt ?? 0;
      $("acc-oppd").textContent = String(op);
      $("acc-oppd-dt").hidden = $("acc-oppd-dd").hidden = op < 1;
      const c = p?.role === "admin" ? 0 : (p?.ros_credits ?? 0);
      $("til-gode").hidden = c < 1;
      $("til-gode").textContent = c === 1 ? "Du har 1 analyse til gode" : `Du har ${c} analyser til gode`;
    }
    async function oppdaterKreditt() { visKreditt(await Auth.loadProfile()); }
    function melding(tekst, type, medStart) {
      const n = $("panel-notice");
      n.className = "notice " + (type || "");
      n.innerHTML = escH(tekst) + (medStart ? ' <button type="button" class="primary small-btn" id="start-etter-kjop" style="margin-left:0.6rem">Start ROS-analysen</button>' : "");
      if (medStart) $("start-etter-kjop").onclick = () => document.querySelector("[data-new-ros]").click();
    }
    // Etter kjøp: rett inn i ny analyse hvis bekreftelsen fra før betalingen fortsatt gjelder (serveren krever at den er under en time gammel).
    // Ellers åpnes bekreftelsen på nytt, og «Jeg forstår» sender kunden videre fordi analysen nå er betalt.
    async function startEtterKjop(tekst) {
      const grense = new Date(Date.now() - 50 * 60 * 1000).toISOString();
      const { data } = await sb.from("disclaimer_acceptances").select("id").eq("version", DISCLAIMER_VERSION).gte("accepted_at", grense).limit(1);
      if (data?.length) {
        melding(tekst + " Analysen starter …", "success");
        setTimeout(() => { location.href = "ny-ros.html"; }, 1200);
        return;
      }
      melding(tekst + " Bekreft på nytt for å starte analysen.", "success", true);
      document.querySelector("[data-new-ros]").click();
    }
    async function ventPaBetaling(id, start) {
      melding("Bekrefter betalingen …", "");
      for (let i = 0; i < 12; i++) {
        try {
          const r = await betaling({ action: "status", kjop_id: id });
          if (r.status === "betalt") {
            await oppdaterKreditt();
            if (start) await startEtterKjop("Takk! Betalingen er mottatt.");
            else melding(`Takk! Betalingen er mottatt, og ${analyser(r.antall || 1)} er lagt til kontoen din.`, "success");
            return;
          }
        } catch { /* prøv igjen */ }
        await new Promise((r) => setTimeout(r, 2000));
      }
      melding("Betalingen er ikke bekreftet ennå. Last siden på nytt om litt. Ta kontakt hvis analysen ikke dukker opp.", "error");
    }

    // Endre passord: sjekker nåværende passord ved å logge inn på nytt, og lagrer så det nye.
    const pwDlg = $("pw-dialog");
    $("pw-btn").onclick = () => { $("pw-form").reset(); $("pw-feil").textContent = ""; pwDlg.showModal(); $("pw-na").focus(); };
    $("pw-avbryt").onclick = () => pwDlg.close();
    $("pw-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const feil = $("pw-feil"); feil.textContent = "";
      const na = $("pw-na").value, ny = $("pw-ny").value;
      if (!na) return (feil.textContent = "Skriv inn nåværende passord.");
      if (ny.length < 10) return (feil.textContent = "Det nye passordet må ha minst 10 tegn.");
      if (ny !== $("pw-ny2").value) return (feil.textContent = "De nye passordene er ikke like.");
      if (ny === na) return (feil.textContent = "Det nye passordet må være forskjellig fra det gamle.");
      const btn = $("pw-lagre"); btn.disabled = true;
      try {
        const { data: { session } } = await sb.auth.getSession();
        const { error: e1 } = await sb.auth.signInWithPassword({ email: session.user.email, password: na });
        if (e1) throw new Error(e1.code === "invalid_credentials" || /invalid login/i.test(e1.message || "") ? "Nåværende passord er feil." : Auth.message(e1));
        const { error: e2 } = await sb.auth.updateUser({ password: ny });
        if (e2) throw new Error(Auth.message(e2));
        pwDlg.close();
        melding("Passordet er endret.", "success");
      } catch (err) { feil.textContent = err.message; }
      btn.disabled = false;
    });

    // Slett konto: serverfunksjonen sletter brukeren, og profil, analyser og bekreftelser følger med (on delete cascade).
    const slettDlg = $("slett-dialog");
    $("slett-konto-btn").onclick = () => {
      $("slett-bekreft").value = ""; $("slett-ok").disabled = true; $("slett-feil").textContent = "";
      slettDlg.showModal();
    };
    $("slett-avbryt").onclick = () => slettDlg.close();
    $("slett-bekreft").oninput = (e) => { $("slett-ok").disabled = e.target.value.trim().toUpperCase() !== "SLETT"; };
    $("slett-ok").onclick = async () => {
      const btn = $("slett-ok");
      btn.disabled = true; btn.textContent = "Sletter …"; $("slett-feil").textContent = "";
      try {
        const { data: { session } } = await sb.auth.getSession();
        const res = await fetch(ARROS_CONFIG.supabaseUrl + "/functions/v1/slett-konto", {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: ARROS_CONFIG.supabaseKey, Authorization: "Bearer " + session.access_token },
          body: JSON.stringify({ bekreft: "SLETT" }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "Kunne ikke slette kontoen.");
        window.__kontoSlettet = true;
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
        location.replace(Auth.url("index.html") + "?slettet=1");
      } catch (e) {
        $("slett-feil").textContent = e.message || "Kunne ikke slette kontoen. Prøv igjen.";
        btn.textContent = "Slett kontoen"; btn.disabled = false;
      }
    };
    [dlg, slettDlg, pwDlg].forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));

    // Logget ut i en annen fane? Send til innlogging.
    sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && !window.__kontoSlettet) location.replace(Auth.url("logg-inn.html"));
    });
  

    // ---------- Kontakt Arros (samme skjema og samme serverfunksjon som på forsiden) ----------
    (() => {
      const dlg = document.getElementById("kontakt-dialog"), f = document.getElementById("kontakt-form");
      const feil = document.getElementById("k-feil"), ok = document.getElementById("k-ok"), knapp = document.getElementById("k-send");
      document.getElementById("kontakt-btn").addEventListener("click", () => {
        feil.textContent = ""; ok.classList.add("hidden");
        const navn = document.getElementById("acc-name").textContent.trim(), epost = document.getElementById("acc-email").textContent.trim();
        if (!f.navn.value && navn && navn !== "–") f.navn.value = navn;
        if (!f.epost.value && epost.includes("@")) f.epost.value = epost;
        dlg.showModal();
        (f.navn.value ? f.melding : f.navn).focus();
      });
      document.getElementById("k-avbryt").addEventListener("click", () => dlg.close());
      f.addEventListener("submit", async (ev) => {
        ev.preventDefault();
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
          f.melding.value = ""; ok.classList.remove("hidden");
        } catch (e) { feil.textContent = e.message; }
        finally { knapp.disabled = false; knapp.textContent = "Send melding"; }
      });
    })();

    // ---------- Mine steder ----------
    (() => {
      const $$ = (id) => document.getElementById(id);
      const escS = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      const dlg = $$("sted-dialog"), form = $$("sted-form"), feil = $$("st-feil");
      let steder = [], aktiv = null, valgtAdresse = null;

      $$("st-miljo").innerHTML = Steder.MILJO.map((m) => `<label><input type="checkbox" value="${escS(m)}">${escS(m)}</label>`).join("");
      $$("st-felter").innerHTML = Steder.FELT.map((f) => `<div class="field"><label for="st-f-${f.id}">${escS(f.navn)}</label>` +
        `<textarea id="st-f-${f.id}" rows="3" maxlength="${Steder.MAKS_FELT}" placeholder="${escS(f.ph)}"></textarea></div>`).join("");

      const visValgt = (a) => {
        const p = $$("st-sted-picked");
        p.classList.toggle("hidden", !a);
        if (a) p.textContent = `✓ ${a.tekst}${a.kommune && !a.tekst.includes(a.kommune) ? " (" + a.kommune + ")" : ""}`;
      };
      StedSok.attach($$("st-sted"), $$("st-sted-list"), (s) => { valgtAdresse = s; visValgt(s); });

      // Miljø lagres som én tekst, f.eks. «Innendørs og utendørs», i samme form som i skjemaet for ny analyse.
      const miljoTekst = (valgt) => valgt.length ? valgt.map((x, i) => (i ? x.toLowerCase() : x)).join(valgt.length > 2 ? ", " : " og ").replace(/, ([^,]*)$/, " og $1") : "";
      const miljoValg = (tekst) => Steder.MILJO.filter((m) => (tekst || "").toLowerCase().includes(m.toLowerCase()));

      async function last() {
        try { steder = await Steder.liste(); } catch (e) { $$("steder-liste").innerHTML = `<p class="error-text">${escS(e.message)}</p>`; return; }
        $$("steder-count").textContent = steder.length;
        $$("steder-liste").innerHTML = steder.length ? '<ul class="ros-list steder-liste">' + steder.map((st) =>
          `<li><a href="#" data-sted="${st.id}"><div><strong>${escS(st.navn)}</strong><div class="meta">${escS(st.adresse?.tekst || "")} · ` +
          `${Steder.utfylt(st)} av ${Steder.FELT.length} felt beskrevet</div></div><span class="badge">Rediger</span></a></li>`).join("") + "</ul>" : "";
        $$("steder-liste").querySelectorAll("[data-sted]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); apne(steder.find((x) => x.id === a.dataset.sted)); }));
      }

      function apne(st) {
        aktiv = st || null; feil.textContent = "";
        $$("sted-tittel").textContent = st ? "Rediger sted" : "Nytt sted";
        $$("st-slett").hidden = !st;
        $$("st-navn").value = st?.navn || ""; $$("st-omrade").value = st?.omrade || "";
        valgtAdresse = st?.adresse || null; $$("st-sted").value = st?.adresse?.tekst || ""; visValgt(valgtAdresse);
        const m = miljoValg(st?.miljo);
        $$("st-miljo").querySelectorAll("input").forEach((i) => (i.checked = m.includes(i.value)));
        Steder.FELT.forEach((f) => ($$("st-f-" + f.id).value = st?.felter?.[f.id] || ""));
        dlg.showModal(); $$("st-navn").focus();
      }

      $$("sted-ny").addEventListener("click", () => apne(null));
      $$("st-avbryt").addEventListener("click", () => dlg.close());
      form.addEventListener("submit", async (ev) => {
        ev.preventDefault(); feil.textContent = "";
        const knapp = $$("st-lagre"); knapp.disabled = true;
        try {
          await Steder.lagre({
            id: aktiv?.id, navn: $$("st-navn").value, omrade: $$("st-omrade").value, adresse: valgtAdresse,
            miljo: miljoTekst([...$$("st-miljo").querySelectorAll("input:checked")].map((i) => i.value)),
            felter: Object.fromEntries(Steder.FELT.map((f) => [f.id, $$("st-f-" + f.id).value])),
          });
          dlg.close(); await last();
        } catch (e) { feil.textContent = e.message; }
        finally { knapp.disabled = false; }
      });
      $$("st-slett").addEventListener("click", async () => {
        if (!aktiv || !confirm(`Slette «${aktiv.navn}»? Analyser som allerede er laget, beholder beskrivelsen.`)) return;
        try { await Steder.slett(aktiv.id); dlg.close(); await last(); } catch (e) { feil.textContent = e.message; }
      });
      last();
    })();
