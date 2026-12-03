"""Genererer css/themes.css for Arros: 10 fargetemaer x (mørk, lys).
Hvert tema har egen nyanse, egen metning og egen mørk/lys-grad.
Sjekker WCAG-kontrast for tekst, dempet tekst og aksentknapper."""
import colorsys, sys

def hsl(h, s, l):
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, l / 100, s / 100)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))

def lum(hexc):
    c = [int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

def contrast(a, b):
    la, lb = sorted([lum(a), lum(b)], reverse=True)
    return (la + 0.05) / (lb + 0.05)

# navn, visningsnavn, nøytral nyanse, nøytral metning, aksent-nyanse, aksent-metning,
# bakgrunn-L i mørk modus, bakgrunn-L i lys modus
THEMES = [
    ("midnatt",   "Midnatt",    225, 35, 215, 85,  5, 97),
    ("fjord",     "Fjord",      195, 30, 185, 70, 10, 96),
    ("skog",      "Skog",       150, 18, 145, 50, 9, 95),
    ("nordlys",   "Nordlys",    250, 25, 165, 70, 7, 97),
    ("solnedgang","Solnedgang", 20, 18, 22, 85, 11, 96),
    ("rubin",     "Rubin",      345, 14, 350, 70, 9, 97),
    ("lavendel",  "Lavendel",   265, 22, 268, 60, 17, 94),
    ("sand",      "Sand",       38, 20, 38, 75, 15, 93),
    ("grafitt",   "Grafitt",    0, 0, 42, 90, 13, 98),
]

def fix(fg_fn, bg, target, lo, hi, step):
    """Juster L for fg til kontrasten mot bg er minst target."""
    l = lo
    while True:
        c = fg_fn(l)
        if contrast(c, bg) >= target or l == hi:
            return c
        l = min(hi, l + step) if step > 0 else max(hi, l + step)

def build(name, h, s, ah, asat, dl, ll):
    out = {}
    # Mørk
    bg = hsl(h, s, dl); panel = hsl(h, s, dl + 4); raised = hsl(h, s, dl + 8)
    border = hsl(h, s * .9, dl + 15)
    text = hsl(h, min(s, 20), 92)
    muted = fix(lambda l: hsl(h, min(s, 15), l), raised, 4.6, 58, 85, 1)
    accent = fix(lambda l: hsl(ah, asat, l), raised, 4.0, 58, 85, 1)
    acc_c = hsl(ah, 60, 8)
    out["dark"] = dict(bg=bg, panel=panel, raised=raised, border=border, text=text,
                       muted=muted, accent=accent, acc_c=acc_c, warn="#e8a23d",
                       danger="#e5595e", success="#3dbe7b", focus=hsl(ah, asat, 75),
                       shadow="none")
    # Lys
    bg = hsl(h, s * .8, ll); panel = hsl(h, s * .5, min(100, ll + 3)) if ll < 97 else "#ffffff"
    raised = panel; border = hsl(h, s * .6, ll - 14)
    text = hsl(h, min(s, 30), 12)
    muted = fix(lambda l: hsl(h, min(s, 15), l), bg, 4.8, 42, 20, -1)
    accent = fix(lambda l: hsl(ah, asat * .85, l), bg, 4.8, 40, 15, -1)
    out["light"] = dict(bg=bg, panel=panel, raised=raised, border=border, text=text,
                        muted=muted, accent=accent, acc_c="#ffffff", warn="#a3660a",
                        danger="#ac2c30", success="#1f7a4c", focus=hsl(ah, asat, 35),
                        shadow="0 1px 2px rgba(20, 24, 30, 0.06)")
    return out

# Standardtema = nøyaktig Arlogg-paletten
ARLOGG = {
    "dark": dict(bg="#10141a", panel="#171d26", raised="#1e2530", border="#2a3340",
                 text="#e7eaee", muted="#8b95a3", accent="#4c93d1", acc_c="#06131f",
                 warn="#e8a23d", danger="#e5595e", success="#3dbe7b", focus="#7fc4ff",
                 shadow="none"),
    "light": dict(bg="#f3f4f6", panel="#ffffff", raised="#ffffff", border="#d7dbe1",
                  text="#171d26", muted="#5b6472", accent="#23649a", acc_c="#ffffff",
                  warn="#a3660a", danger="#ac2c30", success="#1f7a4c", focus="#0b5fa5",
                  shadow="0 1px 2px rgba(20, 24, 30, 0.06)"),
}

def block(sel, v):
    return f"""{sel} {{
  --bg: {v['bg']};
  --panel: {v['panel']};
  --panel-raised: {v['raised']};
  --border: {v['border']};
  --text: {v['text']};
  --text-muted: {v['muted']};
  --accent: {v['accent']};
  --accent-contrast: {v['acc_c']};
  --warn: {v['warn']};
  --danger: {v['danger']};
  --success: {v['success']};
  --focus: {v['focus']};
  --shadow: {v['shadow']};
}}
"""

all_themes = [("arlogg", "Arlogg", ARLOGG)] + [(n, d, build(n, *p)) for n, d, *p in THEMES]
css = ["/* GENERERT av scripts/gen_themes.py – ikke rediger for hånd. */\n"]
problems = []
for key, label, modes in all_themes:
    for mode in ("dark", "light"):
        v = modes[mode]
        sel = f'[data-color="{key}"][data-theme="{mode}"]'
        if key == "arlogg":
            sel = f':root, [data-theme="{mode}"]' if mode == "dark" else f'[data-theme="{mode}"]'
            sel = (f':root,\n[data-color="arlogg"][data-theme="dark"]' if mode == "dark"
                   else '[data-color="arlogg"][data-theme="light"]')
        css.append(block(sel, v))
        for what, fg, bg, need in [("tekst", v["text"], v["panel"], 7),
                                   ("dempet", v["muted"], v["bg"], 4.5),
                                   ("aksent", v["accent"], v["bg"], 3),
                                   ("knapp", v["acc_c"], v["accent"], 4.5)]:
            c = contrast(fg, bg)
            if c < need:
                problems.append(f"{key}/{mode} {what}: {c:.2f} < {need}")

# Forhåndsvisningsfarger til temavelgeren
css.append("/* Fargeprøver i temavelgeren */\n")
for key, label, modes in all_themes:
    d, l = modes["dark"], modes["light"]
    css.append(f'.swatch[data-swatch="{key}"] {{ --sw-dark: {d["bg"]}; --sw-light: {l["bg"]}; --sw-accent: {d["accent"]}; --sw-accent-l: {l["accent"]}; }}\n')

open(sys.argv[1] if len(sys.argv) > 1 else "css/themes.css", "w").write("".join(css))
print("Temaer:", ", ".join(f"{k}={lab}" for k, lab, _ in all_themes))
print("Kontrastproblemer:", problems or "ingen")
