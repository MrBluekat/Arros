// Tema: lys/mørk + 10 fargetemaer. Lastes i <head> så siden ikke blinker.
(function () {
  const THEMES = [
    ["arlogg", "Arlogg"], ["midnatt", "Midnatt"], ["fjord", "Fjord"], ["skog", "Skog"],
    ["nordlys", "Nordlys"], ["solnedgang", "Solnedgang"], ["rubin", "Rubin"],
    ["lavendel", "Lavendel"], ["sand", "Sand"], ["grafitt", "Grafitt"],
  ];
  const valid = THEMES.map((t) => t[0]);

  function read(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, val); } catch { /* privat modus o.l. */ }
  }

  const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;

  const Theme = {
    list: THEMES,
    mode: read("arros_mode", prefersLight ? "light" : "dark"),
    color: read("arros_color", "arlogg"),
    onChange: null, // settes av auth for å lagre i profilen

    apply() {
      if (!valid.includes(this.color)) this.color = "arlogg";
      if (this.mode !== "light" && this.mode !== "dark") this.mode = "dark";
      document.documentElement.setAttribute("data-theme", this.mode);
      document.documentElement.setAttribute("data-color", this.color);
    },
    set({ mode, color }, { silent = false } = {}) {
      if (mode) this.mode = mode;
      if (color) this.color = color;
      write("arros_mode", this.mode);
      write("arros_color", this.color);
      this.apply();
      this.refreshPicker();
      if (!silent && typeof this.onChange === "function") this.onChange(this.mode, this.color);
    },
    toggle() { this.set({ mode: this.mode === "dark" ? "light" : "dark" }); },

    mountPickers() {
      document.querySelectorAll("[data-theme-picker]").forEach((host) => {
        host.classList.add("theme-picker");
        host.innerHTML = `
          <button class="ghost" type="button" aria-haspopup="true" aria-expanded="false" title="Tema">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor"/></svg>
            <span class="hide-sm">Tema</span>
          </button>
          <div class="theme-menu hidden" role="dialog" aria-label="Velg tema">
            <h4>Lysstyrke</h4>
            <div class="mode-switch">
              <button type="button" data-mode="dark">☾ Mørk</button>
              <button type="button" data-mode="light">☀ Lys</button>
            </div>
            <h4>Fargetema</h4>
            <div class="swatches">
              ${THEMES.map(([k, n]) => `<button type="button" class="swatch" data-swatch="${k}" title="${n}" aria-label="${n}"></button>`).join("")}
            </div>
            <div class="swatch-label"></div>
          </div>`;
        const btn = host.querySelector(":scope > button");
        const menu = host.querySelector(".theme-menu");
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const open = menu.classList.toggle("hidden") === false;
          btn.setAttribute("aria-expanded", String(open));
        });
        menu.addEventListener("click", (e) => {
          e.stopPropagation();
          const m = e.target.closest("[data-mode]");
          const s = e.target.closest("[data-swatch]");
          if (m) Theme.set({ mode: m.dataset.mode });
          if (s) Theme.set({ color: s.dataset.swatch });
        });
        document.addEventListener("click", () => {
          menu.classList.add("hidden");
          btn.setAttribute("aria-expanded", "false");
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape") { menu.classList.add("hidden"); btn.setAttribute("aria-expanded", "false"); }
        });
      });
      this.refreshPicker();
    },
    refreshPicker() {
      document.querySelectorAll(".theme-menu").forEach((menu) => {
        menu.querySelectorAll("[data-mode]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.mode === this.mode)));
        menu.querySelectorAll("[data-swatch]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.swatch === this.color)));
        const name = (THEMES.find((t) => t[0] === this.color) || THEMES[0])[1];
        const label = menu.querySelector(".swatch-label");
        if (label) label.textContent = `${name} · ${this.mode === "dark" ? "mørk" : "lys"}`;
      });
    },
  };

  Theme.apply();
  window.Theme = Theme;
  document.addEventListener("DOMContentLoaded", () => Theme.mountPickers());
})();
