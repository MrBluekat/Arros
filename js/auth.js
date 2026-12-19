// Felles Supabase-klient og hjelpefunksjoner for innlogging.
(function () {
  const { supabaseUrl, supabaseKey } = window.ARROS_CONFIG;
  const sb = window.supabase.createClient(supabaseUrl, supabaseKey, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  const url = (page) => new URL(page, window.location.href).href.split("#")[0].split("?")[0];

  const ERRORS = {
    invalid_credentials: "Feil e-post eller passord.",
    email_not_confirmed: "E-postadressen er ikke bekreftet ennå. Sjekk innboksen din (og søppelpost).",
    user_already_exists: "Det finnes allerede en konto med denne e-postadressen.",
    weak_password: "Passordet er for svakt. Bruk minst 10 tegn, gjerne en setning.",
    over_email_send_rate_limit: "For mange e-poster sendt. Vent litt og prøv igjen.",
    over_request_rate_limit: "For mange forsøk. Vent litt og prøv igjen.",
    email_address_invalid: "E-postadressen ser ikke gyldig ut.",
    validation_failed: "Sjekk at feltene er riktig fylt ut.",
    provider_disabled: "Denne innloggingsmåten er ikke slått på ennå. Bruk e-post og passord.",
    same_password: "Det nye passordet må være forskjellig fra det gamle.",
  };

  function message(error) {
    if (!error) return "";
    if (error.code && ERRORS[error.code]) return ERRORS[error.code];
    const m = (error.message || "").toLowerCase();
    if (m.includes("unsupported provider") || m.includes("provider is not enabled")) return ERRORS.provider_disabled;
    if (m.includes("invalid login")) return ERRORS.invalid_credentials;
    if (m.includes("not confirmed")) return ERRORS.email_not_confirmed;
    if (m.includes("already registered")) return ERRORS.user_already_exists;
    return "Noe gikk galt: " + (error.message || "ukjent feil");
  }

  const Auth = {
    sb,
    url,
    message,
    profile: null,

    async session() {
      const { data } = await sb.auth.getSession();
      return data.session;
    },

    // Bruk på sider som krever innlogging
    async requireUser() {
      const s = await this.session();
      if (!s) {
        window.location.replace(url("logg-inn.html"));
        return null;
      }
      return s.user;
    },

    async loadProfile() {
      const { data, error } = await sb.from("profiles").select("*").maybeSingle();
      if (error) console.warn("Kunne ikke hente profil", error);
      this.profile = data;
      return data;
    },

    // Synk tema mellom enheter: profilens valg vinner ved innlogging,
    // senere endringer lagres tilbake til profilen.
    async syncTheme() {
      const p = this.profile;
      if (p) Theme.set({ mode: p.color_mode, color: p.color_theme }, { silent: true });
      Theme.onChange = async (mode, color) => {
        const s = await this.session();
        if (!s) return;
        await sb.from("profiles").update({ color_mode: mode, color_theme: color }).eq("id", s.user.id);
      };
    },

    // Kall AI-motoren (Supabase Edge Function «ros-ai»). Kaster Error med norsk melding ved feil.
    async ros(action, payload = {}) {
      const { data, error } = await sb.functions.invoke("ros-ai", { body: { action, ...payload } });
      if (error) {
        let msg = "Kunne ikke kontakte serveren. Sjekk nettforbindelsen og prøv igjen.";
        let status = 0;
        try {
          status = error.context?.status || 0;
          const j = await error.context.json();
          if (j?.error) msg = j.error;
        } catch { /* ikke JSON */ }
        const e = new Error(msg);
        e.status = status;
        throw e;
      }
      return data;
    },

    async logout() {
      await sb.auth.signOut();
      window.location.replace(url("index.html"));
    },
  };

  window.sb = sb;
  window.Auth = Auth;
})();
