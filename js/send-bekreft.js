// Bekreftelse før data sendes til AI-analyse. Brukes hver gang kunden sender data til AI.
// await bekreftSending("Tekst om hva som sendes") -> true hvis kunden har krysset av og trykket «Send».
window.bekreftSending = function (tekst) {
  let d = document.getElementById("send-bekreft");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "send-bekreft";
    d.className = "wide";
    d.setAttribute("aria-labelledby", "sb-tittel");
    d.innerHTML = `<div class="panel-body">
      <h2 id="sb-tittel">Send data til analyse?</h2>
      <p class="muted" id="sb-tekst" style="margin:0 0 0.8rem"></p>
      <label class="samtykke"><input type="checkbox" id="sb-ok"><span>Send data til analyse</span></label>
      <div class="row" style="justify-content:flex-end">
        <button type="button" id="sb-avbryt">Avbryt</button>
        <button type="button" class="primary" id="sb-send" disabled>Send</button>
      </div>
    </div>`;
    document.body.appendChild(d);
    d.querySelector("#sb-ok").addEventListener("change", (e) => { d.querySelector("#sb-send").disabled = !e.target.checked; });
  }
  d.querySelector("#sb-tekst").textContent = tekst || "";
  const ok = d.querySelector("#sb-ok"), send = d.querySelector("#sb-send"), avbryt = d.querySelector("#sb-avbryt");
  ok.checked = false; send.disabled = true;
  return new Promise((resolve) => {
    let svar = false;
    const ferdig = () => { send.onclick = avbryt.onclick = null; d.removeEventListener("close", ferdig); resolve(svar); };
    send.onclick = () => { if (!ok.checked) return; svar = true; d.close(); };
    avbryt.onclick = () => d.close();
    d.addEventListener("close", ferdig);
    d.showModal();
    ok.focus();
  });
};
