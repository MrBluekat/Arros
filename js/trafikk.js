// Anonym trafikkstatistikk for Arros. Ingen informasjonskapsler og ingenting lagres i nettleseren.
// Sender sidens sti, hvilken side besøkende kom fra (bare domenet), skjermbredde og hvor lenge siden var synlig.
(function () {
  try {
    if (!/^(www\.)?arros\.events$|^mrbluekat\.github\.io$/.test(location.hostname)) return;
    if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl) return;
    var ikkeTell = false;
    try { ikkeTell = localStorage.getItem("arros-ikke-tell") === "1"; } catch (e) {}
    if (ikkeTell || !navigator.sendBeacon || !window.crypto || !crypto.randomUUID) return;

    var url = "https://mmxavsenbszjvtssrwuv.supabase.co/functions/v1/trafikk";
    var id = crypto.randomUUID();
    var send = function (d) { try { navigator.sendBeacon(url, new Blob([JSON.stringify(d)], { type: "text/plain" })); } catch (e) {} };

    send({ t: "v", id: id, sti: location.pathname, ref: document.referrer || "", w: window.innerWidth || 0 });

    // Tid på siden: teller bare mens fanen er synlig.
    var synligFra = document.visibilityState === "visible" ? Date.now() : 0;
    var sum = 0;
    var oppdater = function () {
      if (synligFra) { sum += Date.now() - synligFra; synligFra = 0; }
      if (sum >= 1000) send({ t: "s", id: id, s: Math.round(sum / 1000) });
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") oppdater();
      else synligFra = Date.now();
    });
    window.addEventListener("pagehide", oppdater);
  } catch (e) {}
})();
