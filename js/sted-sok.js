// Stedsøk mot Kartverket (Geonorge): adresser og stedsnavn (parker, tettsteder), pluss
// OpenStreetMap via Photon for navngitte bygg og anlegg (arenaer, konserthus, stadioner) som Kartverket ikke har.
// Kunden må velge et treff fra listen, så vi alltid har en gjenkjent adresse med koordinater.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function adresser(q) {
    const u = `https://ws.geonorge.no/adresser/v1/sok?sok=${encodeURIComponent(q)}&fuzzy=true&treffPerSide=6&utkoordsys=4258`;
    const r = await fetch(u); if (!r.ok) return [];
    const j = await r.json();
    return (j.adresser || []).filter((a) => a.representasjonspunkt).map((a) => ({
      tekst: `${a.adressetekst}, ${a.postnummer || ""} ${a.poststed || ""}`.replace(/\s+/g, " ").trim(),
      kommune: titleCase(a.kommunenavn || ""), fylke: "",
      lat: a.representasjonspunkt.lat, lon: a.representasjonspunkt.lon, kilde: "adresse", type: "Adresse",
    }));
  }

  async function stedsnavn(q) {
    const u = `https://ws.geonorge.no/stedsnavn/v1/sok?sok=${encodeURIComponent(q)}*&fuzzy=true&treffPerSide=6&utkoordsys=4258`;
    const r = await fetch(u); if (!r.ok) return [];
    const j = await r.json();
    return (j.navn || []).filter((n) => n.representasjonspunkt).map((n) => {
      const p = n.representasjonspunkt;
      const kommune = n.kommuner?.[0]?.kommunenavn || "";
      const navn = n.skrivemåte || n.stedsnavn?.[0]?.skrivemåte || "";
      return {
        tekst: kommune ? `${navn}, ${kommune}` : navn,
        kommune, fylke: n.fylker?.[0]?.fylkesnavn || "",
        lat: p.nord ?? p.lat, lon: p.øst ?? p.ost ?? p.lon, kilde: "stedsnavn", type: n.navneobjekttype || "Sted",
      };
    }).filter((s) => s.tekst && isFinite(s.lat) && isFinite(s.lon));
  }

  // OpenStreetMap (Photon, komoot). Begrenset til Norge. Kommune slås opp hos Kartverket når treffet velges.
  const OSM_TYPE = { stadium: "Stadion", sports_centre: "Idrettsanlegg", arena: "Arena", theatre: "Teater", arts_centre: "Kulturhus",
    concert_hall: "Konserthus", events_venue: "Arrangementssted", conference_centre: "Konferansesenter", exhibition_centre: "Messe",
    park: "Park", music_venue: "Konsertscene", nightclub: "Utested", ice_rink: "Ishall", sports_hall: "Idrettshall", community_centre: "Kulturhus" };
  async function osm(q) {
    const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&countrycode=NO&bbox=4.0,57.8,31.5,71.3`;
    const r = await fetch(u); if (!r.ok) return [];
    const j = await r.json();
    return (j.features || []).filter((f) => f.properties?.name && Array.isArray(f.geometry?.coordinates)).map((f) => {
      const p = f.properties, [lon, lat] = f.geometry.coordinates;
      const sted = p.city || p.town || p.village || p.district || p.county || "";
      const gate = p.street ? `${p.street}${p.housenumber ? " " + p.housenumber : ""}` : "";
      return {
        tekst: [p.name, gate, sted].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", "),
        kommune: "", fylke: p.state || "", lat, lon, kilde: "osm",
        type: OSM_TYPE[p.osm_value] || (p.osm_key === "building" ? "Bygning" : "Sted"),
      };
    }).filter((s) => isFinite(s.lat) && isFinite(s.lon));
  }
  async function kommuneFor(s) {
    try {
      const r = await fetch(`https://ws.geonorge.no/kommuneinfo/v1/punkt?nord=${s.lat}&ost=${s.lon}&koordsys=4258`);
      if (!r.ok) return s;
      const j = await r.json();
      return { ...s, kommune: titleCase(j.kommunenavn || ""), fylke: j.fylkesnavn || s.fylke };
    } catch { return s; }
  }

  function titleCase(s) { return s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

  // Kobler søket til et input-felt. onPick(sted|null) kalles når valget endres.
  function attach(input, list, onPick) {
    let timer, seq = 0, items = [], active = -1;
    const close = () => { list.classList.add("hidden"); active = -1; };
    const render = () => {
      list.innerHTML = items.length
        ? items.map((s, i) => `<li role="option" data-i="${i}" class="${i === active ? "active" : ""}"><strong>${esc(s.tekst)}</strong><span>${esc(s.type)}${s.kommune && !s.tekst.includes(s.kommune) ? " · " + esc(s.kommune) : ""}</span></li>`).join("")
        : '<li class="none">Ingen treff. Prøv navnet på stedet, gateadressen eller postnummeret.</li>';
      list.classList.remove("hidden");
    };
    const pick = async (s) => {
      input.value = s.tekst; close();
      onPick(s.kommune ? s : await kommuneFor(s));
    };

    input.addEventListener("input", () => {
      onPick(null);
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 3) { close(); return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        try {
          const [a, b, c] = await Promise.all([adresser(q).catch(() => []), stedsnavn(q).catch(() => []), osm(q).catch(() => [])]);
          if (my !== seq) return;
          const seen = new Set();
          // Navngitte steder først (Kartverket, så OpenStreetMap), deretter adresser.
          items = [...b.slice(0, 3), ...c.slice(0, 4), ...b.slice(3), ...a].filter((s) => { const k = s.tekst.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
          active = -1; render();
        } catch { items = []; render(); }
      }, 250);
    });
    input.addEventListener("keydown", (e) => {
      if (list.classList.contains("hidden") || !items.length) return;
      if (e.key === "ArrowDown") { active = Math.min(items.length - 1, active + 1); render(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { active = Math.max(0, active - 1); render(); e.preventDefault(); }
      else if (e.key === "Enter" && active >= 0) { pick(items[active]); e.preventDefault(); }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("mousedown", (e) => {
      const li = e.target.closest("[data-i]"); if (!li) return;
      e.preventDefault(); pick(items[Number(li.dataset.i)]);
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
  }

  window.StedSok = { attach };
})();
