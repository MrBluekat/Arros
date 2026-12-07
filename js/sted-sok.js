// Stedsøk mot Kartverket (Geonorge): adresser og stedsnavn (parker, arenaer, tettsteder).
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

  function titleCase(s) { return s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

  // Kobler søket til et input-felt. onPick(sted|null) kalles når valget endres.
  function attach(input, list, onPick) {
    let timer, seq = 0, items = [], active = -1;
    const close = () => { list.classList.add("hidden"); active = -1; };
    const render = () => {
      list.innerHTML = items.length
        ? items.map((s, i) => `<li role="option" data-i="${i}" class="${i === active ? "active" : ""}"><strong>${esc(s.tekst)}</strong><span>${esc(s.type)}${s.kommune && !s.tekst.includes(s.kommune) ? " · " + esc(s.kommune) : ""}</span></li>`).join("")
        : '<li class="none">Ingen treff. Prøv gateadresse, stedsnavn eller postnummer.</li>';
      list.classList.remove("hidden");
    };
    const pick = (s) => { input.value = s.tekst; close(); onPick(s); };

    input.addEventListener("input", () => {
      onPick(null);
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 3) { close(); return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        try {
          const [a, b] = await Promise.all([adresser(q).catch(() => []), stedsnavn(q).catch(() => [])]);
          if (my !== seq) return;
          const seen = new Set();
          items = [...b, ...a].filter((s) => { const k = s.tekst.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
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
