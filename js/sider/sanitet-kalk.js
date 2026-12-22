// Gratis sanitetskalkulator (sanitetskalkulator.html). Ren regning i nettleseren, ingen AI og ingen lagring.
// Faktorene og tabell 4 er de samme som i supabase/functions/ros-ai/sanitet.ts (DSB-veilederen, vedlegg 2, bilag B).
// Endres tabellen der, må den endres her også.
(function () {
  const FAKTORER = {
    A: ["Type arrangement", [["Klassisk musikk", 2], ["Musikkfestival", 3], ["Bål og fyrverkeri", 4], ["Pop-/rockekonsert", 5], ["Dansetilstelning", 8]], 3],
    B: ["Lokalitet", [["Innendørs", 1], ["Stadion / idrettsarena", 2], ["Utendørs, innhegnet", 2], ["Utendørs for øvrig", 3], ["Gatearrangement", 4], ["Midlertidig bygning utendørs", 4], ["Inkludert camping", 5]], 0],
    C: ["Stå- eller sitteplasser", [["Sitteplasser", 1], ["Blandet", 2], ["Ståplasser", 3]], 2],
    D: ["Publikumsprofil", [["Blandet, med familier", 2], ["Blandet, uten familier", 3], ["Overveiende voksne", 3], ["Overveiende barn / tenåringer", 4], ["Overveiende eldre", 4], ["Blandet, med rivaliserende grupper", 5]], 2],
    E: ["Bakgrunnsinformasjon fra tidligere år", [["God dokumentasjon, lav skadefrekvens", -1], ["God dokumentasjon, middels skadefrekvens", 1], ["God dokumentasjon, høy skadefrekvens", 2], ["Ingen dokumentasjon", 3]], 3],
    G: ["Forventet køtid", [["Under 4 timer", 1], ["Over 4 timer", 2], ["Over 12 timer", 3]], 0],
    H: ["Årstid", [["Vinter (desember–februar)", 2], ["Vår (mars–mai)", 1], ["Sommer (juni–august)", 2], ["Høst (september–november)", 1]], 2],
    I: ["Avstand til nærmeste akuttmottak", [["Under 30 minutter med bil", 0], ["Over 30 minutter med bil", 2]], 0],
    J: ["Type mottaksenhet", [["Flere akuttmottak", 1], ["Stort akuttmottak", 2], ["Lite akuttmottak", 3]], 1],
  };
  const K = [["Sying", -2], ["Røntgen", -2], ["Lett kirurgi", -2], ["Gipsing", -2], ["Psykologisk førstehjelp", -2]];
  const F_TRINN = [[1000, 1], [3000, 2], [5000, 8], [10000, 12], [20000, 16], [30000, 20], [40000, 24], [60000, 28], [80000, 34], [100000, 42], [200000, 50], [300000, 58]];
  const TABELL_4 = [
    [-99, 20, "0", "2", "0", "0–1", false], [21, 25, "1", "4", "0", "1", false], [26, 30, "1", "4", "0", "2", false],
    [31, 35, "2", "12", "1", "2", false], [36, 40, "2", "20", "2", "4", false], [41, 50, "2–3", "40", "3", "6", false],
    [51, 60, "2–3", "60", "4", "8", true], [61, 65, "2–3", "80", "4", "10", true], [66, 999, "2–3", "80+", "4+", "12+", true],
  ];
  const $ = (id) => document.getElementById(id);
  const tall = (n) => n.toLocaleString("nb-NO");

  // Bygg skjemaet
  const felt = $("k-faktorer");
  const mnd = new Date().getMonth() + 1;
  FAKTORER.H[2] = [12, 1, 2].includes(mnd) ? 0 : [3, 4, 5].includes(mnd) ? 1 : [6, 7, 8].includes(mnd) ? 2 : 3;
  for (const [id, [navn, valg, std]] of Object.entries(FAKTORER)) {
    const div = document.createElement("div");
    div.className = "field";
    div.innerHTML = `<label for="f-${id}"><span class="mono">${id}</span> ${navn}</label><select id="f-${id}">` +
      valg.map(([t, p], i) => `<option value="${p}"${i === std ? " selected" : ""}>${t} (${p > 0 ? "+" : ""}${p})</option>`).join("") + "</select>";
    if (id === "A") div.innerHTML += '<span class="small muted">Tabellen har bare disse valgene. Velg det som ligner mest på arrangementet ditt.</span>';
    felt.appendChild(div);
    if (id === "E") {
      const f = document.createElement("div");
      f.className = "field";
      f.innerHTML = '<label for="f-F"><span class="mono">F</span> Forventet antall besøkende (samtidig)</label><input id="f-F" type="number" min="1" max="1000000" step="1" value="2500" inputmode="numeric">';
      felt.appendChild(f);
    }
  }
  $("k-ressurser").innerHTML = K.map(([t, p], i) => `<label><input type="checkbox" id="k-${i}" value="${p}"> ${t} (${p})</label>`).join("");

  function regn() {
    const publikum = Math.max(1, Math.round(Number($("f-F").value) || 0));
    let F = 58;
    for (const [grense, p] of F_TRINN) if (publikum < grense) { F = p; break; }
    const linjer = [];
    for (const [id, [navn]] of Object.entries(FAKTORER)) {
      const s = $("f-" + id);
      linjer.push([id, navn, s.options[s.selectedIndex].text.replace(/ \([+−-]?\d+\)$/, ""), Number(s.value)]);
      if (id === "E") linjer.push(["F", "Forventet antall besøkende", tall(publikum), F]);
    }
    const kValgt = K.filter((_, i) => $("k-" + i).checked);
    linjer.push(["K", "Ressurser på plassen", kValgt.length ? kValgt.map((x) => x[0]).join(", ") : "Ingen", kValgt.reduce((s, x) => s + x[1], 0)]);
    const sum = linjer.reduce((s, l) => s + l[3], 0);
    const rad = TABELL_4.find((r) => sum >= r[0] && sum <= r[1]) || TABELL_4[TABELL_4.length - 1];
    // Veilederens merknad: alltid minst 2 førstehjelpere, og minst 2 per 1 000 for de første 3 000.
    const minimum = Math.max(2, Math.ceil((Math.min(publikum, 3000) * 2) / 1000));
    const tabellFh = parseInt(rad[3], 10);
    const brukMin = rad[3].indexOf("+") === -1 && minimum > tabellFh;

    $("r-sum").textContent = sum;
    $("r-ambulanser").textContent = rad[2];
    $("r-forstehjelpere").textContent = brukMin ? String(minimum) : rad[3];
    $("r-leger").textContent = rad[4];
    $("r-sykepleiere").textContent = rad[5];
    $("r-enhet").hidden = !rad[6];
    $("r-min").hidden = !brukMin;
    if (brukMin) $("r-min").textContent = `Tabellen gir ${tabellFh} førstehjelpere, men minimumsregelen (2 per 1 000 for de første 3 000) gir ${minimum} ved ${tall(publikum)} publikummere.`;
    $("r-linjer").innerHTML = linjer.map(([id, navn, valg, p]) =>
      `<tr><td class="mono">${id}</td><td>${navn}</td><td>${valg}</td><td class="n">${p > 0 ? "+" : ""}${p}</td></tr>`).join("") +
      `<tr class="sum"><td></td><td colspan="2">Sum</td><td class="n">${sum}</td></tr>`;
  }
  document.getElementById("kalkulator").addEventListener("submit", (ev) => ev.preventDefault());
  document.getElementById("kalkulator").addEventListener("input", regn);
  document.getElementById("kalkulator").addEventListener("change", regn);
  regn();
})();
