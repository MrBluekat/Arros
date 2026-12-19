// Offentlige Supabase-verdier. Den publiserbare nøkkelen er laget for å ligge i
// nettleseren – det er Row Level Security i databasen som beskytter dataene.
// ALDRI legg service_role-nøkkel eller andre hemmeligheter i denne filen.
window.ARROS_CONFIG = {
  supabaseUrl: "https://mmxavsenbszjvtssrwuv.supabase.co",
  supabaseKey: "sb_publishable_lvSLudh997VgkgCObeCuuA_9z2PWgeb",
  // «Fortsett med Vipps» på innloggingssiden. Slås på når Vipps er lagt inn som egen innloggingsleverandør
  // (OIDC, identifikator custom:vipps) i Supabase under Authentication → Sign In / Providers.
  vippsLogin: false,
};
