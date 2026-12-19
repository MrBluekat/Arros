// «Mine steder»: kundens egne stedsprofiler, lagret i tabellen steder (bare eieren kan lese og endre, se RLS).
// Brukes i kontrollpanelet (opprette og redigere) og i steg 1 i ny analyse (velge et lagret sted).
// Feltene må stemme med STED_FELT i supabase/functions/ros-ai/index.ts.
window.Steder = (() => {
  const FELT = [
    { id: "omrader", navn: "Områder på stedet", ph: "F.eks. hovedarena, foajé, VIP-område, uteområde foran inngangen" },
    { id: "kapasitet", navn: "Godkjent kapasitet per oppsett", ph: "F.eks. konsert med ståplass i salen: 6 000. Sittende konsert: 4 000. Håndballkamp: 3 500." },
    { id: "innganger", navn: "Innganger, utganger og rømningsveier", ph: "Antall og plassering av innganger og nødutganger, bredder, samleplasser ved evakuering" },
    { id: "nodetater", navn: "Adkomst for nødetatene", ph: "Hvor ambulanse, brannbil og politi kommer inn, oppstillingsplasser, nøkler og porter" },
    { id: "tekniske", navn: "Brannanlegg og tekniske anlegg", ph: "Brannalarm, sprinkler, nødlys, talevarsling, nødstrøm, ventilasjon" },
    { id: "ordninger", navn: "Faste ordninger på stedet", ph: "Egen sanitet, vakter, kontrollrom, samband, hjertestartere, førstehjelpsrom" },
    { id: "utfordringer", navn: "Kjente utfordringer og tidligere hendelser", ph: "F.eks. trengsel ved én inngang, kø ut i veien, tidligere evakueringer" },
    { id: "annet", navn: "Annet om stedet", ph: "Alt annet som er viktig å vite om stedet" },
  ];
  const MILJO = ["Innendørs", "Utendørs", "Under tak / midlertidig konstruksjon"];
  const MAKS_FELT = 2000;

  const rens = (s, max) => String(s ?? "").trim().slice(0, max);

  async function liste() {
    const { data, error } = await window.sb.from("steder").select("*").order("navn");
    if (error) throw new Error("Kunne ikke hente stedene dine.");
    return data || [];
  }

  async function lagre(st) {
    const rad = {
      navn: rens(st.navn, 150), omrade: rens(st.omrade, 200), miljo: rens(st.miljo, 80), adresse: st.adresse,
      felter: Object.fromEntries(FELT.map((f) => [f.id, rens(st.felter?.[f.id], MAKS_FELT)]).filter(([, v]) => v)),
    };
    if (!rad.navn) throw new Error("Gi stedet et navn.");
    if (!rad.adresse?.lat || !rad.adresse?.lon) throw new Error("Velg adresse eller sted fra listen.");
    const q = st.id ? window.sb.from("steder").update(rad).eq("id", st.id) : window.sb.from("steder").insert(rad);
    const { error } = await q;
    if (error) throw new Error(/50 lagrede/.test(error.message || "") ? "Du kan ha høyst 50 lagrede steder." : "Kunne ikke lagre stedet.");
  }

  async function slett(id) {
    const { error } = await window.sb.from("steder").delete().eq("id", id);
    if (error) throw new Error("Kunne ikke slette stedet.");
  }

  // Kopien som sendes med analysen. Senere endringer i profilen endrer ikke analyser som allerede er laget.
  function kopi(st) {
    return {
      id: st.id, navn: st.navn, omrade: st.omrade || "", miljo: st.miljo || "", oppdatert: st.updated_at,
      felter: Object.fromEntries(FELT.map((f) => [f.id, st.felter?.[f.id] || ""]).filter(([, v]) => v)),
    };
  }

  // Hvor mange av feltene som er fylt ut, til listen i kontrollpanelet.
  const utfylt = (st) => FELT.filter((f) => st.felter?.[f.id]).length;

  return { FELT, MILJO, MAKS_FELT, liste, lagre, slett, kopi, utfylt };
})();
