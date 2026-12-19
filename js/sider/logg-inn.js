// Skriptet til logg-inn.html. Ligger i egen fil så innholdspolicyen (CSP) kan forby kode direkte i HTML-en.
    const $ = (id) => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const MIN_PW = 10;

    function show(view) {
      ["main", "check", "forgot", "reset"].forEach((v) => $("view-" + v).classList.toggle("hidden", v !== view));
    }
    document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => show(b.dataset.show)));

    function tab(which) {
      const reg = which === "register";
      $("tab-login").setAttribute("aria-selected", String(!reg));
      $("tab-register").setAttribute("aria-selected", String(reg));
      $("form-login").classList.toggle("hidden", reg);
      $("form-register").classList.toggle("hidden", !reg);
      $("google-label").textContent = reg ? "Registrer med Google" : "Fortsett med Google";
      $("vipps-label").textContent = reg ? "Registrer med Vipps" : "Fortsett med Vipps";
      history.replaceState(null, "", reg ? "#registrer" : location.pathname);
    }
    $("tab-login").onclick = () => tab("login");
    $("tab-register").onclick = () => tab("register");
    if (location.hash === "#registrer") tab("register");

    function notice(text, kind = "") {
      const n = $("main-notice");
      n.className = "notice " + kind;
      n.textContent = text;
    }

    function busy(form, on) {
      form.querySelectorAll("button[type=submit]").forEach((b) => (b.disabled = on));
    }

    // ---------- Google ----------
    $("google-btn").onclick = async () => {
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: Auth.url("panel.html") },
      });
      if (error) notice(Auth.message(error), "error");
    };

    // ---------- Vipps (vises bare når vippsLogin er slått på i js/config.js) ----------
    if (window.ARROS_CONFIG?.vippsLogin) {
      $("vipps-btn").hidden = false;
      $("vipps-btn").onclick = async () => {
        const { error } = await sb.auth.signInWithOAuth({
          provider: "custom:vipps",
          options: { redirectTo: Auth.url("panel.html"), scopes: "openid name email" },
        });
        if (error) notice(Auth.message(error), "error");
      };
    }

    // ---------- Logg inn ----------
    $("form-login").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      $("li-error").textContent = "";
      $("li-resend").classList.add("hidden");
      const email = $("li-email").value.trim();
      const password = $("li-pw").value;
      if (!email || !password) { $("li-error").textContent = "Fyll inn e-post og passord."; return; }
      busy(f, true);
      const { error } = await sb.auth.signInWithPassword({ email, password });
      busy(f, false);
      if (error) {
        $("li-error").textContent = Auth.message(error);
        if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) $("li-resend").classList.remove("hidden");
        return;
      }
      location.replace(Auth.url("panel.html"));
    });

    $("resend-btn").onclick = async () => {
      const email = $("li-email").value.trim();
      const { error } = await sb.auth.resend({
        type: "signup", email,
        options: { emailRedirectTo: Auth.url("logg-inn.html") + "?bekreftet=1" },
      });
      $("li-error").textContent = error ? Auth.message(error) : "";
      if (!error) notice("Ny bekreftelseslenke er sendt hvis adressen har en ubekreftet konto.", "success");
    };

    // ---------- Registrering ----------
    function strength(pw) {
      let s = 0;
      if (pw.length >= MIN_PW) s++;
      if (pw.length >= 14) s++;
      if (/[a-zæøå]/.test(pw) && /[A-ZÆØÅ]/.test(pw)) s++;
      if (/\d/.test(pw)) s++;
      if (/[^A-Za-z0-9æøåÆØÅ]/.test(pw)) s++;
      return s;
    }
    $("re-pw").addEventListener("input", (e) => {
      const s = strength(e.target.value);
      const bar = $("pw-bar");
      bar.style.width = (s / 5) * 100 + "%";
      bar.style.background = s <= 1 ? "var(--danger)" : s <= 3 ? "var(--warn)" : "var(--success)";
    });

    $("form-register").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = $("re-error");
      err.textContent = "";
      const full_name = $("re-name").value.trim();
      const organization = $("re-org").value.trim();
      const email = $("re-email").value.trim();
      const pw = $("re-pw").value;
      if (!full_name) return (err.textContent = "Skriv inn navnet ditt.");
      if (!/^\S+@\S+\.\S+$/.test(email)) return (err.textContent = "Skriv inn en gyldig e-postadresse.");
      if (pw.length < MIN_PW) return (err.textContent = `Passordet må ha minst ${MIN_PW} tegn.`);
      if (pw !== $("re-pw2").value) return (err.textContent = "Passordene er ikke like.");

      busy(f, true);
      const { error } = await sb.auth.signUp({
        email,
        password: pw,
        options: {
          data: { full_name, organization: organization || null },
          emailRedirectTo: Auth.url("logg-inn.html") + "?bekreftet=1",
        },
      });
      busy(f, false);
      // Av sikkerhetshensyn viser vi samme beskjed om adressen allerede er i bruk,
      // så ingen kan bruke skjemaet til å sjekke hvem som har konto.
      if (error && error.code !== "user_already_exists") { err.textContent = Auth.message(error); return; }
      $("check-email").textContent = email;
      f.reset();
      $("pw-bar").style.width = 0;
      show("check");
    });

    // ---------- Glemt / nytt passord ----------
    $("forgot-link").onclick = () => { $("fo-email").value = $("li-email").value; show("forgot"); };

    $("view-forgot").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = $("fo-email").value.trim();
      const msg = $("fo-msg");
      if (!email) { msg.className = "error-text"; msg.textContent = "Skriv inn e-postadressen."; return; }
      busy(e.target, true);
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: Auth.url("logg-inn.html") + "?modus=nytt-passord",
      });
      busy(e.target, false);
      msg.className = error ? "error-text" : "ok-text";
      msg.textContent = error ? Auth.message(error) : "Hvis adressen har en konto, er en lenke på vei. Sjekk innboksen.";
    });

    $("view-reset").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("rs-pw").value;
      const err = $("rs-error");
      if (pw.length < MIN_PW) return (err.textContent = `Passordet må ha minst ${MIN_PW} tegn.`);
      if (pw !== $("rs-pw2").value) return (err.textContent = "Passordene er ikke like.");
      busy(e.target, true);
      const { error } = await sb.auth.updateUser({ password: pw });
      busy(e.target, false);
      if (error) return (err.textContent = Auth.message(error));
      location.replace(Auth.url("panel.html"));
    });

    // ---------- Oppstart: håndter lenker fra e-post ----------
    (async () => {
      const urlError = params.get("error_description") || new URLSearchParams(location.hash.slice(1)).get("error_description");
      const session = await Auth.session();

      if (params.get("modus") === "nytt-passord") {
        if (session) { show("reset"); return; }
        notice("Lenken for nytt passord er ugyldig eller utløpt. Be om en ny.", "error");
        return;
      }
      if (session) { location.replace(Auth.url("panel.html")); return; }
      if (params.get("bekreftet") === "1") {
        notice("E-postadressen er bekreftet. Logg inn for å fortsette.", "success");
        history.replaceState(null, "", location.pathname);
      } else if (urlError) {
        const e = urlError.replace(/\+/g, " ");
        notice(/exchange external code/i.test(e)
          ? "Innloggingen feilet på serveren (" + e + "). Prøv igjen, eller bruk e-post og passord."
          : "Innloggingen fungerte ikke: " + e, "error");
        history.replaceState(null, "", location.pathname);
      }
    })();
  
