# Sjekkliste: ny arrangementstype (mal)

Bruk denne når en ny hovedkategori legges til (f.eks. løp, motorsport, byfest, messe, marked).
Idrettsarrangement (desember 2026) er mønsteret å kopiere. Løp, ritt og renn (desember 2026) bruker samme skjemaboks som idrett
(`js/lop.js`, `lop.ts`, data i `event.lop`), med felles felter for alle undertyper og egen sanitet for deltakerne (`profiler.deltakersanitet`, med arrangørens valg i `kundevalg`).
Byfest, messe og marked (desember 2026) bruker samme skjemaboks (`js/bmm.js`, `bmm.ts`, data i `event.bmm`). Der er «Nivå» byttet ut med «Inngang»
(åpent eller billett), antall boder eller stands er valgfritt, og profilen er bare publikumsprofil (`profilVerktoy([])`).
Faser kan være egne per type (`FASER_LOP` i mal.ts). Enkeltvalg i elementlisten kan skjules per type (`SKJUL_FOR` i js/elementer.js). Gå gjennom hvert punkt og ta stilling til det,
også når svaret er «trenger ingen endring».

## Steg 1 – grunnlag (`ny-ros.html`)
- [ ] Nytt typekort under «1 · Type arrangement» (`input[name="arrtype"]`).
- [ ] Egen boks med felter for typen (som `#box-idrett`), skjult for andre typer.
- [ ] Undertyper og ekstra felter i egen fil i `js/` (som `js/idrett.js`), med eksempeltekst per undertype.
- [ ] «Spesifiser»-feltet: eksempeltekst som passer undertypen.
- [ ] «Åpningstider / tidspunkt»: eksempel for typen i `TID_EKSEMPEL` (ny-ros.html) og `tid` per undertype i js-filen.
- [ ] «Hva menes med sikkerhetsbefaring?»: punktliste for typen i `BEFARING` (ny-ros.html), og eventuelt egen sluttsetning i `BEFARING_SLUTT`. Uten egen liste vises listen for «Annet».
      Uten eksempel vises et nøytralt «åpent 10:00–18:00», aldri musikkeksempelet.
- [ ] Totalt publikum (`#felt-pub`) er felles og står etter de typespesifikke feltene. Felter for grupper
      (bortesupportere o.l.) skal være en del av totalen, og kontrolleres mot den.
- [ ] Validering i steg 1 for påkrevde felter.

## Steg 2 – detaljer (`ny-ros.html`)
- [ ] **Avkrysningslisten for elementer** (`js/elementer.js`). Felles kort vises for alle typer. Legg til et eget
      kort for typen med `typer: ["<Typen>"]` (som «Bane og konkurranse» for idrett), og flytt valg som bare
      passer typen inn i det. Kort for andre typer skjules, men kan hentes fram med «Vis alle valg».
- [ ] «Er arrangementet gjennomført før?»: teksten i `settErfaringValg()` (andre artister / lag / aktører).
- [ ] Målgruppe, alkohol og befaring: sjekk at eksempeltekstene passer.

## Steg 3 og bekreftelser
- [ ] Bekreftelsesvinduet (`bekreftSending`) er generelt («Dataene du har fylt inn sendes til AI») – trenger normalt ingen endring.
- [ ] Sanitet faktor A: forklaringen for andre typer enn musikk vises automatisk. Legg inn fast nærmeste
      valg for typen i AI-malen (som `faktorA` i `idrett.ts`).

## AI-malen (`supabase/functions/ros-ai/`)
- [ ] Egen fil for typen (som `idrett.ts`): undertyper, felter (samme id-er som i `js/`), research,
      profil, scenarier som alltid vurderes, faste regler og faktor A.
- [ ] `index.ts`: `cleanGrunnlag` (godta typen), `eventContext` (typelinje og malteksten),
      research-prompten for «arrangement», `tema`, antall søk, `kategoriGrupper`, profilprompten,
      og listen over felter AI-en ikke skal spørre om igjen.
- [ ] `sanitet.ts`: eget profilskjema hvis typen ikke skal ha artistprofil (`profilVerktoy`).
- [ ] `mal.ts`: nye kategorier i `KATEGORIER` (rekkefølgen styrer rapporten), og ny `TEMPLATE_VERSION`.
- [ ] Fagord: scene-ord (scenegrav, scenebarrikader, showstop) brukes bare der det er en scene.
      Legg inn riktige fagord for typen i `SYSTEM`.

## Rapport, redigering og eksport
- [ ] `js/ros-render.js` og `js/eksport-word.js`: `typeTxt`, overskrift for research-delen, fakta om typen,
      profilkapittelet og nye nøkler i `NAVN`.
- [ ] `ros.html`: `RES_TITTEL`, `KATEGORIER`, `PROFILLISTER` og redigering av arrangementet (felt som ikke passer, skjules).

## Utrulling
- [ ] Typesjekk av AI-funksjonen.
- [ ] Deploy `ros-ai` med alle filene, og sammenlign det som ligger i Supabase med filene her.
- [ ] Test steg 1–3 og rapporten med Playwright før push.
- [ ] Kjør én ekte analyse av typen og les gjennom spørsmål, hendelser og ordbruk.

## Mine steder (stedsprofiler)

Kunden kan lagre steder under «Mine steder» i kontrollpanelet (tabellen `steder`, bare eieren har tilgang). Det er valgfritt.
Velger kunden et lagret sted i steg 1, sendes en kopi av profilen med som `event.sted_profil`. Kopien endres ikke når profilen endres senere.
AI-en får profilen i konteksten som opplysninger fra arrangøren (går foran researchen), oppfølgingsspørsmålene spør ikke om det som står der,
og researchen om stedet konsentrerer seg om det profilen ikke dekker. Feltene står i `js/steder.js`, `STED_FELT` i `ros-ai/index.ts` og `STED_FELT` i `js/ros-render.js`. Hold dem like.
