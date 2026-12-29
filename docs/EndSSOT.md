# ProjectArmageddon — EndSSOT und einzige Aufgabenliste

Stand: 2026-12-26. **Dies ist die einzige Arbeits- und Planliste.** Alle früheren Listen sind hier eingeflossen
(`MASTERDOTO.md`, `docs/p0-balance-offen.md`, `docs/plan-produktion.md`, `docs/letzter-halt-plan.md`, die Übergaben
`docs/UEBERGABE-*.md`, `docs/TODO-report.json`, `bgworker-todo.json`, die Arbeitsliste des Agenten). Ihr alter Inhalt
steht in Git (`git log --all -- <Datei>`). Was welche Datei enthält: `README.md`; welche Quelle verbindlich ist:
`docs/SSOT.md`.

**Regeln für diese Liste:** Neue Punkte nur hier. Erledigtes wird gelöscht (der Beleg steht im Commit). Nichts als
erledigt führen, was nicht nachweisbar lief. Bild und Klang kann keine Maschine abnehmen: sie stehen in Abschnitt 8,
bis der Auftraggeber sie abgenommen hat. Fachliche Spezifikationen bleiben eigene Dokumente (`docs/auftraege/*.md`),
sind aber keine Listen.

## A. So wird jeder Punkt umgesetzt (für alle gleich)

1. **Zweig anlegen:** `git checkout main && git pull --rebase && git checkout -b integration/<kurzname>`.
2. **Regel ändert den Spielablauf?** Dann neue **Fassung**: In der passenden Datei unter `src/shared/config/`
   (z. B. `gelaende.js`, `waffen-fassung.js`, `biomregeln.js`, `loadouts.js`) eine neue Konstante anlegen
   (`GELAENDE_XY = 20`), den `*_STANDARD` darauf setzen und im Code nur `if (fassung >= GELAENDE_XY)` verzweigen.
   Alte Fassungen müssen bitgleich bleiben (alte Replays, `AGENTS.md` §2). Kein `Math.random`/`Date.now` in
   `src/engine` und `src/shared`; Zufall nur über die Seed-Unter-RNGs.
3. **Test schreiben:** `tests/<thema>.test.js` (Node-Test). Er prüft: neue Fassung wirkt, alte Fassung unverändert,
   Standard ist die neueste. Die Tests „Standard ist die neueste“ in den anderen Testdateien (suchen mit
   `grep -rn "_STANDARD" tests | grep neueste`) auf die neue Zahl setzen; Goldwerte alter Tests auf die alte Fassung
   festnageln (`kit: 4`, `gelaende: 18` …), nie löschen oder abschwächen.
4. **Prüfen:** `npm test` (alles grün), `npm run checks`, `npm run check:docs`, betroffene E2E
   (`npx playwright test tests/e2e/<spec> --trace off`). Erzeugte PNGs unter `docs/vergleich-alternativspiele-*`
   danach mit `git checkout -- docs/vergleich-alternativspiele-2026-10-19/` zurücksetzen.
5. **Mergen:** `git pull --rebase origin main`, `npm run paket:stand`, pushen, CI (Lint/Tests/Build,
   Langzeit-Tests, vier E2E-Teile) abwarten. Nur bei grüner CI `git checkout main && git merge --ff-only integration/<kurzname> && git push`.
6. **Diese Liste pflegen:** Erledigtes löschen, Rest genau beschreiben.

## 0. Stand

| Bereich | Stand |
|---|---|
| Fassungen (Standard neuer Partien, Stand 2026-12-02) | Gelände 23 (`GELAENDE_GEHEIM`), Ereignisse 16 (`EREIGNISSE_DEALER`), Waffen 24 (`WAFFEN_BOOT`), Kit 5 (`KIT_AUSRUESTUNG`), Klassen 4 (`KLASSEN_WURF`), Seil 3, Biomregeln 24 (`BIOMREGELN_PLANETBODEN`; 21 bleibt aus), Bodenobjekte 12 (`BODENOBJEKTE_PLATTEN_2`), Feuer 5 (`FEUER_HITZEWAFFE`), Zerstörung 8 (`ZERSTOERUNG_HOLZ`), Zugregeln 3 |
| Zeilenbudgets | `src/engine/match.js` ≤ 2790 Zeilen (`tests/zeilenbudget.test.js`) |
| Tests | `npm test` 2026-12-20: 3488 bestanden, 0 fehlgeschlagen, 1 übersprungen; `npm run check:docs` grün |
| Wunschbild | `docs/SSOT.md`, Teil D (verbindliche Fassung); die Lücken stehen hier unter 2.12 und 2.13 |
| Spieltest mit Menschen (QV-4) | nicht erfolgt |

## 1. Sofort: Fehler und rote Prüfungen

**Rückmeldung des Auftraggebers 2026-11-28 (wiederholt, zum fünften Mal): Die Figuren sehen schlecht aus („verschwommen“).**
Die Besucher (Blondine, Heiler, Strickoma) haben **keine eigene Figur**; im Bild sieht man nur die Sprechblase über einer
Fraktionsfigur. Das ist mit Code allein nicht zu lösen: neue Figurenbilder für Fraktionen und Besucher brauchen Bildmaterial
(Bildbudget, Frage in Abschnitt 9). Bis zur Entscheidung keine weiteren Besucher ohne eigene Figur bauen. **Stand 2026-12-01:** Schritt (2) erledigt: Die Besucher erscheinen im Spiel an der Ereignisstelle (`#besucher` und `#zeichneBesucher` in `src/client/tierBuehne.js`, Bilder über `holeTierPose` in `src/client/tierBilder.js`): Auftritt (0,5 s, eingeblendet, kleiner Hüpfer), Wirkungspose, zum Schluss Stehen und Ausblenden; etwa figurengroß, neben der Figur, Sprechblase über dem Kopf. **Stand 2026-12-21:** Alle Besucherposen werden beim Spielstart vorgeladen (`besucherBildquelle` in `src/client/tierBilder.js`), vorher fehlte ein Besucher in den ersten Bildern seines Auftritts. Browser-Test `tests/e2e/besucher-figuren.spec.mjs` (Vorladen; Blondine, Heiler, Strickoma und wartender Yeti verändern das Bild an der Ereignisstelle; `PA_SHOTS` legt Ausschnitte ab; Auslösen über `__PA__.tierEreignis`). Seit 2026-12-22 tritt der Besucher (samt Sprechblase, auch Biom-Besucher und Dealer) auf die Seite der Figur, die zur Kartenmitte zeigt, und schaut zur Figur (`#seite` in `tierBuehne.js`, Kartenbreite vom Renderer); vorher stand er immer 46 px links und lag im Test halb unter der Teamtafel. Kamera (gemessen 2026-12-22 im Browser mit 1,5 s Zugpause, Ereignis zu Rundenbeginn): Sie fährt zum Besucher, sobald die Automatik führt. Lief noch die Schusswiederholung, blieben ihm nur rund 0,9 s, und zum Dealer fuhr sie nie. Jetzt kommt jedes Besucherereignis in eine Warteschlange (`#wartende` in `tierBuehne.js`) und wird als Ganzes gezeigt (Figur, Blase, Herzchen, Kamerafahrt), sobald die Kamera frei und der vorige Besucher fertig ist; ein Schuss hält es höchstens 5 s auf. Der Dealer holt die Kamera auch. Größe (vom Auftraggeber am 2026-12-22 festgelegt, Körperhöhe im Stehen gegen die Spielfigur): Heiler 0,9; Pilzschamanin und Strickoma 1,0; Blondine 1,05; Schrotthändler 1,1; Dealer 1,2; Yeti 1,5 (vorher 1,25 bis 1,85); Blase und Lebensbalken richten sich nach dem Scheitel, und jeder Besucher steht auf dem Boden neben der Figur (auch am Hang und in Kratern; an Klippen auf der Seite mit Boden) statt auf Höhe ihrer Körpermitte (Test `tests/besucher-groesse.test.js`). Am oberen Kartenrand ragt sie beim Auftritt bis 35 % der Bildhöhe in den Himmel, damit Figur und Blase unter der Kopfleiste liegen (`Camera.himmel`). Tests `tests/besucher-kamera.test.js`, `tests/e2e/besucher-figuren.spec.mjs`; online mit zwei Browsern an einem Server geprüft (2026-12-22: gleicher Ort, nacheinander, auch im frischen Krater): `tests/e2e/besucher-online.spec.mjs`. Offen: Sichtabnahme am Gerät; online prüfen. **Stand 2026-11-30:** Schritt (1) erledigt: `src/client/assets/besucher/<blondine|heiler|strickoma>/` mit den Posen `stehen`, `auftritt`, `wirkung` (256 px, Anker 128/240, Blick rechts, `manifest.json` wie beim Feuerwesen), erzeugt mit Together `openai/gpt-image-2` (`scripts/besucher-erzeugen/blatt-gpt-image-2.py`, geschnitten mit `schneiden.py`). Sichtabnahme durch den Auftraggeber offen; Schritt (2) Einbau in `tierBuehne.js` offen. Schritte, sobald
freigegeben: (1) je Besucher ein Sprite-Blatt (Stehen, Auftritt, Wirkung) unter `src/client/assets/` erzeugen, (2) im Client
an der Ereignisstelle zeichnen (`src/client/tierBuehne.js`, Muster: Cookie/Günther in `rendererOverlays.js`), (3) Schärfe der
Fraktionsfiguren prüfen: Figuren in voller Bildschirmauflösung zeichnen (TODO 4.1), Quellbilder in höherer Auflösung.
**Stand 2026-11-30 (kostenlos, im Code):** Ursache der „verschwommenen“ Figuren gefunden. Die Darstellung war fast 1:1
(Mip-Stufe 192 für 186 px, gemessen), aber das Spiel zeigte für Stehen, Springen, Ducken und Gehen die **ungeprüften
KI-Blätter** (`src/client/assets/sprite-sheets/`): je Frame anders gezeichnet, flach, teils fehlerhaft freigestellt (graue
Füllung zwischen den Beinen). Jetzt: (1) ungeprüfte Blätter werden nicht gezeigt, die Figuren nutzen das detaillierte
Seitenbild mit prozeduraler Animation (`ladeBlatt` in `src/client/figurenBilder.js`; Schalter `__PA_BLAETTER_UNGEPRUEFT__`
nur für Prüfwerkzeuge); (2) jede Mip-Stufe bekommt einen schmalen dunklen Comic-Umriss (`umrande` in
`src/client/figurStufen.js`), das Randlicht misst am Bild ohne Umriss. Offen: Sichtabnahme am Gerät; Blätter prüfen und
freigeben (`identitaet.grundlage: 'sichtpruefung'` im Manifest) oder neu erzeugen (TODO 4.8); Besucherfiguren (Bildbudget,
Skript `scripts/besucher-erzeugen/erzeugen.py`, braucht gültigen Together-Schlüssel). Hinweis: `figuren-feinschliff.spec`
Test 1 und 4 scheitern lokal auch auf dem alten Stand (in der CI grün), nicht durch diese Änderung.

**Bundle-Grenze angehoben (2026-12-01, Entscheidung des Auftraggebers):** `dist` darf jetzt 135 MiB groß werden (vorher
135 000 000 Bytes = 128,75 MiB; gemessen 128,68 MiB, nach dem Dealer-Bild und den Paletten der älteren Besucherbilder 128,43 MiB). Die Grenze bleibt eine Stolperleine gegen Versehen (Sourcemaps, PNG statt
WebP); neue Bilder weiter als Palettenbild oder WebP speichern (`schneiden.py`). Anheben nur mit Messwert und Begründung in
`scripts/bundle-grenzen.json`.

**Erledigt 2026-12-01: Wackler in `online-einschlag.spec`** (lokal 3 von 4 Läufen rot an `kennzahl.runden >= 1`). Ursache:
Online entsteht `MatchStats` erst, wenn Figuren im Zustand stehen; ein Zugbeginn davor ging verloren, die Runde blieb 0.
Jetzt übernimmt `fuettereOnlineKennzahl` (`src/client/onlineKennzahlen.js`) die Runde zusätzlich aus dem Snapshot (nur nach
oben). Test in `tests/online-kennzahlen.test.js`; die Spec lief danach 6 von 6 grün.

**CI-P0 abgeschlossen (geprüft 2026-12-26):** Schutz für `main` ist aktiv, Pflichtprüfung „Lint, Tests & Build“; die
Langzeit-Tests und die vier Browser-Teile laufen daneben mit.

## 2. Spiel: nächste Bauschritte (in dieser Reihenfolge)

**Reihenfolge ab 2026-11-28 (Vorschlag des Agenten, nach Spaß und Aufwand):**
1. 2.12c Revanche auf neuer Karte (steht, 2026-11-28).
2. 2.12b Kartengröße aus Spielerzahl plus Zufall (steht für „Spielen“, 2026-11-28; Menü-Vorgabe offen).
3. 2.13 Ereignissystem: steht bis Fassung 16 (Blondine, Gewitter, Erdbeben, Heiler, Starkregen, Strickoma, Blizzard, Vulkanausbruch, Rattenplage; Besucher als Ziele mit Grabstein-Kiste; Unglücke Flugzeug, UFO, U-Boot; Gewichte je Biom; Biom-Ereignisse und Biom-Besucher; Hurrikan; Tsunami). Götter-Launen für Günther und Cookie stehen (2.13o). Wasser ist online sichtbar (2.13b), Gefrieren/Schmelzen steht (2.12e). Der Dealer steht (2.13m, Fassung 16). Ölteppich und Lawinenschnee stehen seit Ereignisfassung 18 (2026-12-19); die drei letzten Einzelheiten der eigenen Zeilen stehen seit 2026-12-20: sichtbarer Torpedolauf (PR #49), Blizzards Schneeschicht und Wassergefrieren (PR #50), Wasser-Rückstau nach Tsunami mit mitgeschwemmten Fässern und Minen (PR #51).
4. 2.12d Biomelemente (viel Spielspaß, mittlerer Aufwand): steht (Bodenobjektfassung 14, 2026-12-18); 2.12e Gefrieren/Schmelzen steht (Feuerfassung 3).
5. 2.4 Landhöhe variieren: steht (Geländefassung 20).
6. 2.12f Boote, Geheimtunnel, Auslöser.
7. 2.12a Schwerkraft zur Mitte bzw. schwach (größter Umbau; zuerst Spezifikation).
Daneben gilt 2.1 (Sichtabnahme am Gerät) weiter mit Vorrang, sobald der Auftraggeber testen kann.

### 2.1 TOUCH-ZUERST (Vorrang vor allem anderen, Entscheidung 2026-11-25)
- **Steht:** Seilknöpfe nur am Seil, eine Aktionsreihe am Telefon, Touch-Texte, Kamera hält die Figur über der
  Knopfreihe, unverzerrtes Bild ohne schwarze Ränder, Figuren 12 % der Bildhöhe, Gegenstände wachsen mit, kompaktes
  Protokoll, Abwurf-Knopf nur bei abwerfbarer Waffe, Figur am Zug in 0 von 16 Messfällen verdeckt.
- **Offen:** nur die Sichtabnahme am echten Gerät (Abschnitt 8).

### 2.2a GELAENDE-NEUBAU (behoben 2026-12-02)
- **Fund:** Lädt die Stofftextur erst nach dem Matchstart, färbte der Renderer die Geländeschicht aus der STARTkarte neu: lokal fehlten
  danach alle bisherigen Krater im Bild (seit Geländefassung 23 online ebenso auf Karten mit Geheimgang). Jetzt baut
  `Main#farbeGelaendeNach` die Quelle aus dem aktuellen Gelände (lokal Motor-Maske, online Client-Karte) mit gefüllten, noch
  verdeckten Gängen. Browser-Test `tests/e2e/gelaende-neubau.spec.mjs`.

### 2.2 KARTE-WASSER: Seen in Höhlen und auf Inseln, kleine Wasserfälle (steht, Geländefassung 22)
- **Seen in Höhlen stehen (Geländefassung 22, 2026-12-02):** jeder geschlossene Hohlraum über dem Meer (Luft ohne Weg zum Himmel
  oder Kartenrand, ab 40 Wasserzellen) bekommt beim Partiebeginn einen flachen See am Grund (höchstens 8 px, unter der halben Figurenhöhe,
  und 35 % der Raumhöhe: niemand ertrinkt); aufgeschossen läuft er mit dem Wasserlauf aus (`src/engine/hoehlenSeen.js`, Test `tests/hoehlen-seen.test.js`).
  Gemessen (5 Seeds, 2560 × 1440): auf 3 Karten mehr Wasser, Start nicht langsamer; `npm run checks` 23/23 grün.
- **Teiche und Wasserfälle stehen (gleiche Fassung 22):** Mulden der Oberfläche über dem Meer werden flache, ebene Teiche (höchstens
  8 px, ab 4 Zellen Breite), aber nur, wenn sie dicht sind (kein Weg unter dem Pegel in eine Höhle); über einem Teich am Fuß einer
  Felswand (24–320 px, Krone nicht am oberen Rand) quillt ein Wasserfall zwei Zellen breit aus dem Fels, ein Kreislauf pumpt dieselbe
  Menge aus dem Teich zurück (0,3 Zellen je 3 Takte; mehr türmt das Wasser zur Säule). Gemessen (12 Seeds): 32 Teiche, 14 Wasserfälle
  auf 7 Karten; Gesamtwasser bleibt (Kreislauf), Teichwasser bleibt im Teichbereich. Nur autonome Karten, nicht auf runden
  Kartenarten. Online klassifiziert der Client Einschläge jetzt mit dem Wasserfeld vom Server (`wasserAusFeld`), die Wasserlinie aus
  dem Seed ist nur noch der Rückfall. Browser-Test `feuerwesen`: Seed 7 statt 5 (der Gnom verglühte in einem Teich).
  ✅ **Wasserfall im Bild und Geländefassung 24 (2026-12-02):** Die Simulation lässt einen Wasserfall als einzelne Pakete
  fallen (0,3 Zellen je drei Takte, 12 Zellen Abstand) — im Bild war das eine gepunktete Linie. Der Client merkt sich Spalten, in
  denen immer wieder Pakete fallen (`merkeFall`, ab 3 Paketen, 75 Schritte Gedächtnis), und zeichnet ein Band von der Quelle bis
  zum Wasser: blasser Schleier, dichter Kern, zwei Reihen heller Schlieren, die nach unten wandern, Gischt am Fuß (Schaumfleck,
  Tropfen in Bögen; bei „Bewegung reduzieren" nur der Fleck; `zeichneWasserfaelle`/`zeichneGischt` in
  `src/client/kulisseUndWasser.js`). Ein Band nur, wo die Quelle am Fels liegt. **Befunde beim Hinsehen (Fassung 23, 12
  Menükarten):** 13 von 15 Wasserfallquellen schwebten in der Luft (Wand am Rand der Mulde gemessen statt neben dem Wasser), und
  fast jeder Geheimgang war geflutet (9 von 12 Karten, bis 696 Zellen; das Wasser verriet den Gang durch den Fels). **Gelände­
  fassung 24 (`GELAENDE_FALLWAND`, Standard):** Die Wand wird direkt neben der ersten nassen Spalte gemessen (Quelle am Fels),
  Geheimgänge gelten beim Füllen als Fels (`imGeheimgang`, `shared/geheimgang.js`). Gemessen (12 Menükarten): Fassung 23
  27 Seen / 5680 Zellen / 15 Fälle, Fassung 24 16 Seen / 1782 Zellen / 2 Fälle, Teiche gleich (31). Fassung 23 bitgleich; der
  Test `biomregeln-wasserlauf` pinnt Gelände 23 (auf seiner Karte pumpt ab 24 ein Wasserfall). Tests
  `tests/wasserfall-fels.test.js`, Browser `tests/e2e/wasserfall.spec.mjs` (Menü-Seed 32).
  ✅ **Mehr Wasserfälle (Geländefassung 25, `GELAENDE_FAELLE`, Standard; Wunsch des Auftraggebers 2026-12-02):** Neben Teichen
  quellen Wasserfälle jetzt auch aus Höhlenwänden (Quelle in der Ecke knapp unter der Decke, an der Wand, fällt in den Höhlensee)
  und von Klippen ins Meer (Quelle knapp unter der Kante; die Pumpe nimmt aus `WASSERFALL_MEHR.meerBreite` Spalten Meer am Fuß).
  Immer Fels neben der Quelle und freier Fall bis zum Wasser; höchstens `WASSERFALL_MEHR.anzahl` (5) je Karte, die höchsten zuerst,
  mindestens `abstand` (24) Spalten auseinander (`planeMehrWasserfaelle`, `engine/hoehlenSeen.js`; `fuelleHoehlenSeen` meldet dafür
  die Seen als Becken). Gemessen (12 Menükarten): Fassung 24 2 Fälle auf 2 Karten, Fassung 25 22 Fälle auf 8 Karten (19 Höhle,
  2 Teich, 1 Klippe). Die Bild-Erkennung zählt jetzt Pakete, die sich bewegen und unter denen kein Wasser steht (die Ufermaske
  zählt in Höhlen den gemalten Höhlenhintergrund als Fels und übersah die Fälle dort); der Fuß ergibt sich aus dem tiefsten Paket.
  Fassung 24 bitgleich. Tests `tests/mehr-wasserfaelle.test.js` (Höhle, Klippe, Strand ohne Fall, Höchstzahl/Abstand, Menükarten).
  **Offen:** Klippen-Fälle sind selten (1 auf 12 Karten: offene Meeresspalten neben hohen Wänden gibt es kaum).
- **Wo:** `src/shared/terrainKomposition.js` (Zonen bauen; dort entstehen Höhlen und Inseln),
  Wasser-Startfeld in `src/engine/waterField.js`, Fassung in `src/shared/config/gelaende.js`.
- **Wie:** Neue Geländefassung. In Höhlenzonen (Funktion für Höhlen in `terrainKomposition.js`) den tiefsten Hohlraum
  suchen und bis zu einer Höhe mit Wasser füllen; auf Inseln eine Mulde in der Krone ausheben und füllen. Wasserfall =
  schmale Wasserspalte an einer Kante, die ins Becken darunter läuft (Wasserlauf aus Biomregel 5 lässt es fließen).
- **Abnahme:** Test mit festem Seed (Wasserzellen > 0 in Höhle), `node scripts/check-erreichbarkeit.mjs` ohne neue
  unerreichbare Figur, Matchstartzeit nicht schlechter.

### 2.3 KARTE-QUALITÄT
- **Planet mit hohlem Kern steht (Geländefassung 21, 2026-12-02):** der runde Planet hat eine Ringhöhle (bis 0,5 R) um einen festen
  Innenkern (0,22 R), auf dem man mit der Schwerkraft zur Mitte steht, und 2–3 verzweigte Tunnel von den Flanken und der Unterseite
  in die Höhle (nie durch den Stand auf der Kappe); geprüft über 6 Seeds × 960/1920 px: Höhle von außen erreichbar, Stand breit genug
  (`hohlerKern` in `src/shared/terrainRund.js`, Test `tests/planet-tunnel.test.js`; Sichtprobe: Figur steht auf dem Innenkern).
- ✅ **Hintergrund in der Planetenhöhle (2026-12-02, reine Optik):** Die Ringhöhle ist über die Tunnel mit dem All verbunden und galt
  deshalb als offen — die Kulisse schien durch. Jetzt füllt `fuelleHoehlenluft` auf Karten mit Planetenmitte (`renderer.planetZentrum`)
  auch Luft, hinter der in derselben Richtung noch Planetenfels liegt (`planetInneres` in `src/client/gelaendeStil.js`: Polartabelle
  „äußerster Fels je Winkel“ aus den großen Felsstücken ab 5 % des größten plus dem Fels nächst der Mitte; lose Inselbrocken und Monde
  zählen nicht; Raster 4 px auf großen Karten). Gerade nach außen offene Tunnel bleiben offen wie Schächte. Sichtprobe Planet Seeds
  3/5/9 und Schwebende Insel 3/5/9; Kosten auf 2880 × 2880 rund +110 ms beim Aufbau. Test `tests/planet-hoehle-hintergrund.test.js`.
- **Offen:** runde Höhle und schwebende Insel beleben (wie der Planet: Höhlen, Tunnel, Kammern); Rest auf groß 24:9 Seed 7 (Ruinenkammer hinter einem Riss von 176 px; das Durchgangstor
  `src/shared/kartenTor.js` misst auf halber Auflösung nur 90 px); unerreichbare Figuren 8 von 500.
- ✅ **Runde Höhle und schwebende Insel belebt (Geländefassung 26, `GELAENDE_RUND_LEBEN`, Standard, 2026-12-02):** Die runde Höhle
  bekommt 2–3 Seitengrotten (vom großen Raum ±35° um die Waagrechte schräg in die Felswand, bis zur halben Wanddicke, am Ende eine
  Kammer) und 1–3 Felsvorsprünge an den oberen Seitenwänden, nie im Lichtschacht (sonst läge der Stand darauf). Die schwebende Insel
  bekommt einen Seitentunnel von einer Flanke in eine Kammer und eine Grotte in der unteren Hälfte mit Schacht nach unten (er
  läuft durch eine alte Kammer hindurch bis unter die Linse, nicht weiter: darunter schweben Inselchen). `belebeHoehle`/`belebeInsel`
  in `src/shared/terrainRund.js`, Maße `RUND_LEBEN`. Geprüft über 6 Seeds × 960/1920 px: Stand unverändert und gültig, neue Luft zu
  über 95 % vom Raum bzw. von außen erreichbar; Fassung 25 bitgleich. Test `tests/rund-leben.test.js`; Sichtprobe Seeds 3/5.
- **Wie:** Tor auf voller Auflösung messen oder Schwelle anpassen (neue Geländefassung); Planet: Tunnel als
  Verzweigung vom Kern aus graben.
- **Abnahme:** `node scripts/messung-kartenqualitaet.mjs --vergleich=<alte Fassung>`.

### 2.4 GELAENDE-1 (TODO 4.6, Rückmeldung „Landschaft langweilig“)
- **Steht:** Fassung 18 (Inseln mit Tafelberg, Überhang, Schiefe), Fassung 19 (Zonenarten gewichtet: weniger Höhlen
  und Pyramiden, mehr Inseln und Ebenen).
- **Steht seit Geländefassung 20 (2026-12-01): Landhöhe variiert.** Breite Zonenkarten (ab 2800 px): jede Zone wird nach
  dem Bau um eine eigene Höhe aus dem Seed verschoben (−12 % bis +16 % der Kartenhöhe; plus = tiefer, mehr Wasser), die
  Nähte mischen wie bisher. Schmalere Karten (eine Kartenart): die ganze Karte wird so verschoben (nicht Planet, „unmöglich“,
  Hochformat). Prüfung: Übersichtsbild über 8 Seeds, Gates `check:erreichbarkeit`, `check:terrain`, `check:map`,
  `check:reichweite`, `check:biome` grün; Test `tests/gelaende-fassung-20.test.js`. Ein Browser-Test (`online-einschlag`)
  brauchte einen neuen Seed für den Wasserschuss (474 statt 377). **Offen:** Sichtabnahme; Höhe auch innerhalb einer schmalen
  Karte variieren (heute je Karte).
- **Erledigt (alter Befund):** Jede Karte ist ein großer Landblock bis etwa zwei Drittel
  der Höhe. **Wo:** `src/shared/terrainKomposition.js`, dort wo die Grundhöhe je Zone gesetzt wird (Suche nach der
  Stelle, an der die Zonen-Masken zusammengesetzt werden; `masseSchief`/`inselMasse` aus Fassung 18 als Muster).
  **Wie:** Geländefassung 20: je Zone eine Höhe aus dem Seed ziehen (z. B. 35–75 % der Kartenhöhe, mit einem
  `rng.next()` je Zone), dazu tiefe Täler zwischen Zonen. Prüfen mit dem Übersichtsbild
  (Skript im Muster von `scripts/messung-kartenqualitaet.mjs`) und `check:erreichbarkeit`.
- **Offen danach:** Höhlen mit weniger Tunnelgewirr (größere Kammern, weniger Gänge, Höhlenbau in
  `terrainKomposition.js`/`terrainGen3.js`); Licht an Fackeln und Lava (nur Client: `src/client/kulissenLicht.js`,
  `renderer.js`, ein weiches radiales Licht über dem Gelände); Nebelschichten (Client: halbtransparente Bänder in
  `renderer.js` zwischen Kulisse und Gelände).
- **Achtung beim Ändern der Karte:** Diese E2E-Specs hängen im Testaufbau an einer Karte und kippten bei Fassung 19:
  `online-mine` (Fall Seed/Winkel/Kraft mit der Engine neu suchen, Muster im Test), `feuerwesen` (Seed mit Boden in
  Schussrichtung), `waffen-animation` (`SEED_FREIE_SICHT`: Fernbüchse braucht freie Sicht), `gehen` (`stelleFrei`)
  und `seil` (`stelleUnterDecke`). Nach jeder neuen Geländefassung diese fünf zuerst laufen lassen; den **Aufbau**
  anpassen, nie die Prüfung.

### 2.5 QV-6-C/D (Bodenwirkung, Splitter)
- **Glätte auf Eis steht (Biomregel-Fassung 16, 2026-12-02):** Auf Stoff mit `reibung` unter 0,3 (Eis, Klareis,
  Gletschereis, Eisader …) braucht die Figur Anlauf und rutscht nach dem Loslassen weiter, auch über Kanten
  (`GLAETTE` in `src/shared/config/biomregeln.js`, `#glaette` in `src/engine/systems/bewegungSystem.js`). Gemessen
  (flache Strecke): 60 Takte Gehen 59 statt 79 px, danach 31 px Rutschen. In der Eiswüste liegt das Eis unter 14 px
  Schnee: es wird frei, wo Explosionen den Schnee abtragen oder Wasser gefriert. Hinweiszeile „Glatteis“, wenn auf
  mindestens 10 % der Oberfläche Eis bis 24 px tief liegt (Eiswüste: 27 %). Test `tests/eis-glaette.test.js`.
  Online rechnet die Laufvorhersage Anlauf und Rutschen seit 2026-12-26 mit derselben Formel vor (`glaetteSchwung`; Schwung
  aus zwei Snapshots gemessen, `src/client/laufVorhersage.js`, Test `tests/lauf-vorhersage-eis.test.js`).
- **Sumpf steht (Biomregel-Fassung 20, 2026-12-02):** Sumpfschlamm (`swamp_sludge`) wird Moor (`MOOR`): hält fest wie Treibsand,
  schwächer (seitlich ×0,5, Einsinken ×0,6), Springen trägt heraus, Schaden nur untergetaucht und 6 statt 14 Leben je Sekunde.
  Gemessen am `CharacterSystem` im Becken (4 s): Schaden unter der Hälfte, langsamer vorwärts und tiefer, Sprung trägt heraus
  (Test `tests/sumpf-moor.test.js`).
- **Aus Treibsand und Moor herausspringen steht (Biomregel-Fassung 22, 2026-12-22, vom Auftraggeber freigegeben):** Vorher lehnte
  `MatchController.jump` den ersten Sprung eines Zuges ohne Bodenkontakt ab; wer versank, saß fest, obwohl der Hinweis „Springen
  hilft heraus“ sagt. Jetzt trägt der zähe Boden den normalen Sprung wie fester Grund (`stecktImZaehen` in `characterSystem.js`),
  der Rückwärtssalto geht weiter nur vom Boden, gewöhnliches Wasser bleibt wie es war. Fassung 20 bitgleich. Fassung 21 (radialer
  Boden auf dem Planeten) wird NICHT mit eingeschaltet (`planetRundum2` fragt genau 21 ab); wird sie freigegeben, bekommt sie eine
  neue Nummer. Test über den echten Sprungweg: `tests/sprung-treibsand-moor.test.js`. Offen: Spielgefühl am Gerät.
- **Kristalladern splittern mit (Biomregel-Fassung 23, 2026-12-26):** In Kristallhöhle, -archipel, -wald und Dimensionsriss genügt
  Kristall irgendwo im Krater (vorher zählte nur der häufigste Stoff, meist Moos, Schnee oder Fels). Gemessen (Bot-Partien, je
  Biom Seeds 1–3): Archipel 27–63 Splitterkrater je Partie (vorher 0–2), Höhle 27–72 (0–3), Wald 5–22 (2), Dimensionsriss 5–23
  (1–2). Splitterschaden 0–48 je Partie. Fassung 22 bitgleich. Test `tests/langsam/biomregeln-adern.test.js`.
- **Offen:** eine Hinweiszeile zu den Splittern; Spielgefühl der Kristallkarten.
- **Wo:** Biomregeln `src/shared/config/biomregeln.js` (neue Fassung 11), Bewegung `src/engine/physics/`, Stoffe
  `src/shared/config/stoffe.js` (Sprödigkeit), Hinweis `src/client/biomregelAnzeige.js`.
- **Abnahme:** Fassung mit Marke, Goldwerte, `npm run balance:regelkontrolle -- --von=10 --bis=11`.

### 2.6 MENUE-EINFACH ✅ (geprüft 2026-12-02)
- ✅ Erledigt durch den Klappbereich `#cfg-erweitert` („Erweitert — Kulisse, Biom, Format“, standardmäßig zu): Kulisse,
  Kartenvorlage, Tageszeit, Kartengröße, Kartenformat, Biom und Grafik liegen dahinter; sichtbar bleiben nur Teams,
  Einheiten, Seed, die Online-Felder und „Match starten“ / „Überrasch mich“ (Bildschirmfoto 1280×900: alles ohne
  Scrollen). Ein zweiter Knopf „Mehr“ wäre doppelt; die E2E-Specs öffnen den Bereich bereits (`#cfg-erweitert > summary`).
- **Wo:** `src/client/kartenWahlMenue.js`, `menueFelder.js`, Stil in `src/client/styles/`. E2E: Menü-Specs
  (`grep -l "Anpassen" tests/e2e`).

### 2.7 PORTAL-2 (wartet auf Rückmeldung zu Stufe 1)
- Stufe 1 steht (Spezifikation `docs/auftraege/portal.md`). Stufe 2: andere Figur beamen, zwei Enden, Ort an Kiste,
  eigener Klang. **Wo:** `src/engine/portal.js`, `src/client/portalBild.js`, Bodenobjektfassung 9.

### 2.8 DICHTE-RUND (Rest)
- Gegner zwischen 100 und 120 px in 5 von 100 1:1-Partien („mittel“) und 8 von 100 kleinen; gewählte runde Art auf
  kleiner Karte bleibt eng. **Wo:** `src/engine/startFairness.js`, `spawnManager.js`. **Abnahme:**
  `node scripts/messung-kartenqualitaet.mjs`.

### 2.9 LETZTER-HALT (erst nach dem Spieltest, Abschnitt 8)
- Konzept in Git (`git show 109e87e^:docs/letzter-halt-plan.md`).
  Stufe 2 A/B-Test Materiallesbarkeit (2 Teams, 1 Karte, 5 Wiederholungen, Anteil Geländewege > 60 %), Stufe 3
  Bruchbild und Werkzeugklang, Stufe 4 Gegenmaßnahmen, Stufe 5 Rollen-Biome; Rodentia ohne Heim-Biom.

### 2.10 FIGUREN-B-REST
- Echte Kopf-/Oberkörperdrehung (Teilsprites). **Wo:** `src/client/figurAnimation.js`, `figurSheets.js`. Braucht
  neues Bildmaterial (Bildbudget, Frage an den Auftraggeber, Abschnitt 9).

### 2.11 SCHUSS-FAMILIEN
- Eigene Schussbewegungen für Fernkampf (Pumpen, Spannen, Aufziehen) und Magie (Nahkampf ist gebaut); sanfte
  Geschützdrehung (der Zustand trägt keine Zielrichtung: in `src/engine/turret.js` und `stateSnapshot.js` ergänzen,
  Drahtformat mit Marke); HUD-Animationen Kill-Feed, Waffenwahl, wenig Munition; Menü-Übergänge.
  **Wo:** `src/client/figurAnimation.js`, `waffenAnimation.js`, `hud.js`.

### 2.12 VISION-ABGLEICH (Auftraggeber 2026-11-28): Lücken zwischen Wunschbild und Code
Das Wunschbild steht verbindlich in `docs/SSOT.md`, Teil D. Hier die Lücken mit Befund im Code (2026-11-28); je Lücke
ein eigenes Paket mit Fassungsmarke (Abschnitt A):

| ID | Wunsch | Stand im Code | Was fehlt, wo, wie |
|---|---|---|---|
| 2.12a SCHWERKRAFT-RUND | Runde Karten: Schwerelosigkeit oder Anziehung zur Kartenmitte | Schwerkraft zeigt überall nach unten, nur der Betrag ändert sich je Biom (`src/shared/config/biomregeln.js`, `schwerkraftFuer`) | Schwerkraft als Vektor statt Zahl: `src/engine/systems/physicsSystem.js`, `characterSystem.js`, `src/engine/physics/ballistics.js` (`integrateStep`), Geschosse in `match.js`. Modus je Kartenart (Entscheidung 2026-11-28): **runde Karten `mitte`** (Vektor zur Kartenmitte, Stärke wie heute), **Schwebekarten (Schwebinseln, surreale Schwebewelt) `schwach`** (keine oder schwache Atmosphäre: Schwerkraft 0 bis 0,3 der normalen, aus dem Seed; Sprünge und Rückstoß tragen weit, Geschosse fliegen fast gerade), alle anderen `unten` (heute). Figuren stehen dann „auf“ dem Planeten: Bodenfindung (`surfaceYAt`) radial, Zielwinkel relativ zur Oberfläche, Kamera dreht nicht. Neue Bewegungsfassung, Planet-Karten zuerst. Groß: eigenes Paket. **Spezifikation steht (2026-12-01): `docs/auftraege/schwerkraft-rund.md`** — Schritt A schwache Schwerkraft (klein, Biomregel-Fassung), B Geschosse zur Mitte (Vektor, deterministisch nur mit `+ − · /` und `sqrt`), C Figuren stehen auf dem Planeten (groß, Bewegungsfassung), D Messen; Fragen entschieden (2026-12-01: 0,1–0,3; Figuren drehen mit; nur Planeten). **Schritt A steht** (Biomregel-Fassung 11: Schwebinseln, Kosmos, Surreal ziehen mit 0,1–0,3, auf Geschosse und Figuren; Bot-Messung: Partien rund 10 % länger, Schaden gleich). **Schritt B steht** (Biomregel-Fassung 12): auf Planetenkarten (Kartenarten `planet`, `rundPlanet`, `schwebendeInsel`, Sonderbiome `planet_*`) ziehen Geschosse zum Schwerpunkt der Startkarte (`src/shared/schwerkraftMitte.js`); Motor, Zielvorschau, Geschütze und Online-Vorhersage rechnen mit derselben Funktion, das Zentrum geht in `gelaendeFelder` an die Clients. Bot-Messung (10 Seeds, `planet_stein`): Partiedauer 4,2 → 9,3 min, Schaden 321 → 408 (Geschosse fallen nicht mehr aus der Karte, Abstürze seltener). **Schritt C1 steht** (Biomregel-Fassung 13): auf Planeten fallen, landen und stehen Figuren zur Mitte, Sprünge gehen nach außen und seitlich entlang der Tangente, Fallschaden entlang der Schwerkraft (`src/engine/planetFigur.js`, radialer Zweig in `characterSystem.js`, `isGrounded`/`jump` in `match.js`). Bot-Messung (10 Seeds, runder Planet): Partiedauer 5,4 → 8,1 min, Schaden etwa gleich. **C2 steht:** Gehen folgt der Planetenoberfläche (Tangente, Stufen und Abstiege wie am Boden, `gehSchrittRadial`), auch in der Online-Laufvorhersage. **C4 steht:** Figuren drehen sich im Bild mit, Füße zur Mitte, Kopf nach außen (lokal und online; nur Anzeige, `planetDrehung` in `src/client/rendererOverlays.js`, die Kamera dreht nicht). **C3 steht** (Biomregel-Fassung 14): Zielen relativ zur Oberfläche — der Winkel wird im gedrehten Bild der Figur eingestellt (0° = waagrecht zur Oberfläche, Anzeige zeigt diesen Winkel), zum Motor geht der Weltwinkel; Motor und Server nehmen auf Planeten Winkel aus dem ganzen Kreis an (`zielVollkreis`, `validateCommand(…, { vollkreis })`), sonst und in Fassung 13 bleibt es bei 0 bis π (`src/client/zielRelativ.js`, Test `tests/planet-zielen.test.js`). Bot-Messung (10 Seeds, runder Planet, Bots zielen ab Fassung 14 im ganzen Kreis): Partiedauer 8,5 → 8,3 min, Schaden 263 → 279, Treffer 10,1 → 10,7 je Partie. **Kisten rundum steht** (Biomregel-Fassung 15): Rundenkisten landen auf dem Planeten überall auf der Oberfläche statt nur oben (dieselbe Ziehung, umgedeutet als Punkt am Kartenrand, von dort zur Mitte bis zum Boden: `planetBodenpunkt` in `src/engine/planetFigur.js`); ebenso liegen Minen, Fässer, Biomobjekte und Druckplatten des Kartenaufbaus und abgeworfene Fässer rundum (`freierPlatz` mit `planetPunkt`, Abstände dort als echte Entfernung); der Client zeichnet Kisten, Minen, Fässer und Platten auf dem Planeten gedreht (Test `tests/planet-rundum.test.js`). **Seil, Geschütze, geworfene Minen und Ereignis-Kisten radial steht** (Biomregel-Fassung 21, 2026-12-19): das Seil zieht zur Kartenmitte (`pendelSchritt(…, zentrum)`), Geschütze (`#deployTurret`), geworfene Minen und abgelegte Fässer (`wirf`/`setzeAn` mit `rundum2`) sowie die Ereignis-Kisten von Schrotti und Flugzeugabsturz (`kistenPunkt`) landen radial auf der Oberfläche; der Client zeichnet Geschütze gedreht (Test `tests/planet-rundum2.test.js`). **Schritt D gemessen (2026-12-19, 48 Seeds je Modus, Kit 4, runder Planet, `scripts/bot-radial.mjs`):** Fassung 21 gegen 20 — Partiedauer Median 4,9 → 4,8 min (P90 11,3 → 9,9), Schaden je Partie 279,0 → 278,3, Trefferquote 0,33 → 0,34, Siegverteilung 24/24 → 25/23, keine offenen Partien, Geschosse am Kartenrand 0, Fallschaden 2 Ereignisse in beiden, Seil 0 (der Bot bedient kein Seil); keine Verschlechterung. **Biomregel-Fassung 24 (2026-12-26, Standard):** Fassung 21 war gebaut, aber nie eingeschaltet (22 und 23 schließen sie aus), und Geschütze und geworfene Minen landeten dort irgendwo auf dem Planeten statt neben der Figur. 24 schaltet die Regeln der 21 ein und schließt die Lücken (`src/engine/planetBoden.js`): Geschütze und Minen liegen neben der Figur, Geschütze zielen rundum; abgeworfene Waffen fliegen und landen zur Mitte; Kisten, Geschütze, Minen und Fässer sacken nach einem Krater zur Mitte (vorher fielen sie an Flanke und Unterseite aus der Karte); abgetrennte Geländestücke fallen zur Mitte und nehmen Figuren, Kisten und Geschütze mit (Logeintrag `['v', dx, dy, …]`, Anzeige lokal und online). Hangrutsch und Setzen wirken nur an der Oberseite, Aufprallbruch gibt es auf dem Planeten nicht. Messung (48 Seeds je Fassung, `scripts/bot-radial.mjs --modus=23|24`): Dauer Median 2,6 → 2,6 min (P90 7,2 → 8,9), Schaden je Partie 285,9 → 287,0, Siege 21/27 → 21/27, keine offene Partie. Test `tests/planet-boden.test.js`. **Offen:** Sichtabnahme am Gerät |
| 2.12b KARTENGRÖSSE-ZUFALL | **Entschieden 2026-11-28:** Die Spielerzahl (Teams) gibt den Bereich vor: 2 → klein bis mittel, 3 → mittel bis groß, 4 → groß, 5 → groß bis riesig, 6 und mehr → riesig; der Zufall verändert das Ergebnis um −25 % bis +50 % | **Steht (2026-11-28):** Größenwahl „Automatisch“ (`MAP_GROESSE_AUTO`, `kartenMasseFuer` in `src/engine/karte.js`): Bereich nach Spielerzahl, Mischung und Faktor 0,75–1,5 aus einem eigenen Seed-Strom (die übrigen Ziehungen der Partie bleiben gleich), Faktor auf die lange Seite (1:1 beide), Raster 32 px, Fläche höchstens 16,8 Mio. px (iPhone/iPad-Grenze); Zugzeit nach der Stufe mit der nächsten Fläche. „Spielen“ und „Überrasch mich“ wählen „Automatisch“; online schickt der Server die Maße mit (`mapWidth`/`mapHeight`, `src/server/lobbySession.js`, `src/client/terrainPreview.js`). Feste Stufen bitgleich. Test `tests/kartengroesse-auto.test.js` | **Steht (2026-12-20):** Offen(1) erledigt: die Menü-Vorgabe in `index.html` ist „automatisch“ (44 Start-Klicks in 33 E2E-Specs wählen vorher ausdrücklich `gross`; Specs mit Teams-Änderung oder eigener Größe behalten ihr Verhalten). Änderungen an Teams lassen die Automatik stehen, weil der Motor die Teamzahl direkt berücksichtigt (`kartenVorschlag.js` greift nur bei fester Größe); „Überrasch mich“ nutzt die Automatik ebenfalls. Tests `tests/kartengroesse-auto.test.js`, `tests/e2e/karten-wahl.spec.mjs`. | **Steht (2026-12-20):** Offen(3) erledigt: Zugzeit aus der Fläche (`getTurnDurationForFlaeche` in `turnSystem.js`, lineare Interpolation auf der Kante zwischen den Stufenankern, geklemmt 30–55 s); „automatisch“ rechnet in Motor (`match.js`, über `kartenAuto`) und Lobby (`lobby.js`) aus `kartenMasseFuer` — dieselbe Zahl wie der Motor, feste Stufen bleiben bitgleich über die Tabelle. Test `tests/zugzeit-kartengroesse.test.js`. | **Offen:** (2) bei 6 Spielern deckelt die iPhone-Grenze das Wachstum, bis die Kachelung (4.2) steht; |
| 2.12c KEINE-KARTE-ZWEIMAL | Jede Partie eine neue Karte | **Steht (2026-11-28):** Revanche startet mit denselben Teams und Regeln auf einer neuen Karte, das Seed-Feld wird dabei geleert (`src/client/revanche.js`, `#seedFuerRevanche` in `main.js`). Das Seed-Feld bleibt im Menü (Vorgabe leer = neue Karte), weil über 100 E2E-Tests es füllen und Nachspielen damit möglich bleibt | – |
| 2.12d BIOM-ELEMENTE | Elemente je Biom in Varianten, mit Eigenschaften (beweglich, zerstörbar, explosiv) | **Bodenobjektfassung 9 (2026-12-01):** jedes Sonderbiom hat jetzt ein Biomobjekt anstelle des Fasses (`BIOMOBJEKTE_3`): Kaktusbündel (Dünen), Seeigel (Riff, Gift), Treibmine (Tiefsee), Antimateriekapsel (All, Leere), Windsteinsäule (Schwebinseln, Wind, stößt weit), Pulverfass (Burg), Schlackekübel (Schlackeschmiede, Feuer), Resonanzkristall (drei Kristallbiome, Strom), Rissplitter (Surreal, Dimensionsriss), Meteoritenbrocken (sechs Planeten); je eigene Form im Client (`src/client/biomobjektBild.js`), Test `tests/bodenobjekte-fassung-9.test.js`. Vorher: Spielwirksame Biomobjekte nur in 7 von 20 Biomen, je eins (`ALLE_BIOMOBJEKTE` in `src/shared/config/bodenobjekte.js`: explodieren); `docs/biome/gesamtliste.md` beschreibt 111 Objekte und 32 Auslöser. Bäume und Pflanzen sind nur Bild (`src/client/pflanzen.js`), nicht zerstörbar, brennen nicht. **Bodenobjektfassung 14 (2026-12-18, TODO 2.12d):** jedes der 25 Sonderbiome legt die 2–4 Objekte seiner Liste (`BIOMOBJEKTE_LISTEN`, aus der Gesamtliste; jedes erste Objekt ist das bekannte Biomobjekt der Fassung 9, 57 Profile in `BIOMOBJEKTE_4`), einmal je Liste in Reihenfolge, Variante (Größe/Farbe/Form) aus dem Seed. Eigenschaften: `hp` (zerstörbar: je Explosionsreichweite ein Lebenspunkt; ohne `schaden` kein Auslösen), `beweglich` (eine Explosion schiebt 26 px, nicht in den Fels), `brennbar` (Feuer zündet über `feuerSystem.brenntBei`, nach 42 Takten weg; explosiv: in Flammen auf und Kettenexplosion), `baum` (Versteinerter Baumriese und Kolossstamm im Fantasywald: brennen und fallen um, Richtung aus dem Seed). Drei neue Ereignisse (`objekt_zerstoert`, `objekt_brennt`, `objekt_bewegt`), Zustand um `variante`/`hp`/`brennt` erweitert — nur ab Fassung 14, Fassung 12 bleibt bitgleich; der Client zeichnet Profil, Variante und Flamme. Noch nicht Standard (wie Fassung 13: Boote warten auf ihr Bild). Test `tests/bodenobjekte-biomelemente.test.js` | Je Biom 2–4 Objekte aus der Gesamtliste in den Motor holen: Eigenschaften `beweglich` (Physik wie Fass), `zerstoerbar` (Lebenspunkte), `explosiv` (wie Fass), `brennbar` (Feuersystem). Bäume als Objekt mit Stamm aus Holz (brennt, fällt um). Varianten (Größe/Farbe/Form) aus dem Seed. Bodenobjektfassung 9; Bilder in `src/client/assets/biom-objekte/` (19 vorhanden) |
| 2.12e STOFF-REAKTIONEN | Wasser gefriert, Eis schmilzt oder zersplittert, Holz brennt | Holz/Pflanzen brennen und werden Asche, Lava erstarrt, Nässe und Kälte löschen (`src/engine/systems/feuerSystem.js`); spröde Stoffe brechen (Biomregel 10). **Steht seit Feuerfassung 3 (2026-12-01):** ein Kältetreffer (Eiswaffen, Gruppe `kaelte`) lässt Wasser im Radius zu begehbarem Eis gefrieren (Gelände, Überlagerung Eis, Ereignis `wasser_gefriert`, das Wasser verschwindet); ein Hitzetreffer schmilzt Eis im Radius (Loch, Wasser an seiner Stelle, `feuer_schmilzt`), auch natürliches Eis der Eisbiome. Test `tests/gefrieren-schmelzen.test.js`. **Offen:** Eis zersplittert bei Wucht (spröde, Biomregel 10 prüfen), Sichtabnahme | Im Feuersystem (oder neuem `kaelteSystem.js`): Kältetreffer wandelt Wasserzellen (`waterField.js`) im Radius in Stoff `eis` (begehbar), Hitze/Feuer schmilzt Eis zu Wasser. Biomregel- oder Feuerfassung mit Marke |
| 2.12h STOFF-WUNSCH-2026-12-02 | Wunsch des Auftraggebers 2026-12-02: „Beton, Granitstein machen mehr Fallschaden, Sand, Erde, Waldboden weniger. Eisen brechen oder schmelzen, Holz brechen oder brennen. Sand kann weggewaschen oder weggeblasen werden. Brücken können zusammenbrechen, Felsvorsprünge herunterstürzen, und so weiter“ | **Fallschaden je Boden steht (Biomregel-Fassung 17, 2026-12-02):** Faktor nach Härte des Landestoffs (weich 0,6, normal 1, hart 1,3, sehr hart 1,45; Erde 0,75), `AUFPRALL_BODEN` in `src/shared/config/biomregeln.js`, `src/shared/aufprallBoden.js`, Test `tests/fall-boden.test.js`. **Steht schon:** Holz/Pflanzen brennen zu Asche (`feuerSystem.js`); abgetrennte Geländestücke (gekappte Brücken, Überhänge) stürzen und nehmen Figuren, Kisten, Geschütze mit (`zerstoerung.js`); Splitter (Biomregel 10). **Flugsand steht (Biomregel-Fassung 18, 2026-12-02):** zu jedem Zugbeginn trägt starker Wind (ab halber Höchststärke) lose Oberfläche (Sand, Feinsand, Asche, Pulverschnee, Regolithstaub) 1–2 px tief bis 24 px weiter, der Sandsturm 5 px tief; nicht in Figuren, nicht auf Planeten; Ausgabe als Setzrutsch (`['r', …]`, `terrain_slumped` mit `art: 'wind'`), der Client verschiebt die Pixel samt Farbe und zeigt Staubwolken; Hinweiszeile „Flugsand“ ab 25 % verwehbarer Oberfläche (`src/engine/sandWehe.js`, Test `tests/sand-wehe.test.js`). Gemessen (Dünen, Seed 5, 6 Runden): rund 13 000 verwehte Pixel in 4 windstarken Zügen. **Wasser spült Sand (gleiche Fassung 18):** alle 30 Takte trägt fließendes Wasser (Pegel ab 0,5, Strömung ab 0,08) das oberste Sandpixel seines Betts 6 px stromab (`wascheSand`, `art: 'wasser'`). **Metall glüht und schmilzt (Feuerfassung 4, 2026-12-02):** Metallzellen (`METALL_SCHMELZEN.stoffe`, nicht das unzerstörbare `metall`) neben Flammen (+1 Hitze je Feuerschritt und Flammennachbar) oder ruhender Lava (+3) glühen ab 4 (Anzeige `metall_glueht`/`metall_kalt`, roter Schimmer in `client/feuerOptik.js`) und schmelzen ab 10: die Zelle wird frei (`terrain_removed`, `art: 'schmelzen'`) und an ihrer Stelle fließt Lava, die wie jede Lava erstarrt; ohne Hitze kühlt eine Zelle um 1 je Schritt. Gemessen: Metallplatte mitten in brennendem Holz schmilzt nach rund 1 s. Test `tests/metall-schmelzen.test.js`. Kisten und Geschütze sacken auf verwehtem Sand schon nach (`zerstoerung.js#objekteFallen`). **Bodenobjekte sacken nach (Bodenobjektfassung 11, 2026-12-02):** fehlt unter einer Mine, einem Fass, einem Biomobjekt oder einer Druckplatte in 8 px der Boden (Krater, Flugsand, geschmolzenes Metall), fällt es mit 4 px je Takt, bis es wieder aufliegt; aus der Karte gefallen ist es weg; nicht auf Planeten (`#sackeNach` in `bodenobjektSystem.js`, Test `tests/objekte-sacken.test.js`). **Holz bricht (Zerstörungsfassung 8, 2026-12-02):** faseriger Stoff (Holz, Holzaufbauten, Pilzbrücke, Wurzeln, Kolossstamm) bekommt unter Wucht 1,25-fache Krater und 3 Splitterlöcher (`HOLZ_BRUCH`, `stoffWirkung`); gemessen: ein Sprengkrater von 20 px trägt in Holz über 40 % mehr ab, in Erde gleich viel. Test `tests/holz-bricht.test.js`. **Offen, in dieser Reihenfolge:** **Hitzewaffen erhitzen Metall (Feuerfassung 5, 2026-12-02):** ein Treffer der Gruppe `hitze` gibt Metallzellen im Radius 5 Hitze, zwei Treffer schmelzen sie (Test in `tests/metall-schmelzen.test.js`). Eine Hinweiszeile „Morsche Brücken“ zu Partiebeginn lohnt nicht: gemessen (8 Biome × 6 Seeds) liegen am Anfang nur 0,3 % der Oberfläche dünn über Luft; dünne Brücken entstehen erst durch Krater, die Protokollzeile beim ersten Nachgeben erklärt es. **Einsturz unter Last steht (Biomregel-Fassung 19, 2026-12-02):** zu jedem Zugbeginn gibt Boden unter einer stehenden Figur nach, wenn er höchstens 4 px (Holz 6 px) dick ist und darunter Luft liegt: Krater 7 px unter den Füßen, ein abgetrenntes Stück stürzt samt Figur (Inselsuche der Zerstörung); Meldung `last_bricht` im Protokoll; nicht auf Planeten (`src/engine/lastBruch.js`, Test `tests/einsturz-last.test.js`). Nachgesackte Bodenobjekte melden ihre neue Lage dem Online-Client (`bodenobjekt_sackt`). | eigene Fassungen je Schritt (Biomregeln oder Feuer), Bot-Messung |
| 2.12f STRUKTUREN | Brücken, Boote, Geheimtunnel, Ereignisse, Teleport-Auslöser, getrennte Inseln | Brücken zwischen Landmassen (Geländefassung 11), getrennte Inseln (Archipel, Inselgruppe), Kartenportal (Bodenobjektfassung 8, 20 % der Partien), Ereignisse (Günther, Cookie, Hagel, Mahlstrom). **Auslöser steht (Bodenobjektfassung 10, 2026-12-01):** 1–2 Druckplatten je Karte; eine Figur darauf löst einmal aus, Wirkung aus dem Seed: Steinschlag (drei kleine Einschläge), Falle (Explosion unter der Platte) oder Kistenfund (zwei Kisten); Explosionen lösen Platten nicht aus. Test `tests/druckplatten.test.js`. **Platten mit Ereignis und Portal stehen (Bodenobjektfassung 12, 2026-12-02):** zwei weitere Wirkungen — `ereignis` startet sofort ein Zufallsereignis (dieselbe Ziehung wie zu Rundenbeginn, `EreignisSystem.sofort`), `portal` beamt die Figur zum Kartenportal (`portal_sprung`; ohne Portal Kistenfund). Gemessen (60 Seeds): Kisten 24, Falle 12, Ereignis 11, Steinschlag 9, Portal 4. Test `tests/langsam/platten-ereignis.test.js`. **Geheimgänge stehen (Geländefassung 23, 2026-12-02):** durch bis zu zwei breite Hügel (80–1400 px) führt ein Gang (24 px hoch), an beiden Enden mit 4–16 px Wand verschlossen; im Motor Luft, im Bild gefüllt (der Client baut die Geländeschicht aus einer Kopie mit gefüllten Gängen, so verraten ihn weder Umriss noch Zapfen), ein Krater daran öffnet ihn mit Protokollzeile „Ein Geheimgang tut sich auf!“. Gemessen (20 Menü-Seeds): 17 Gänge auf 13 Karten. Ohne Zufall (übrige Ziehungen gleich), nicht auf runden Karten (`src/shared/geheimgang.js`, `src/client/geheimgang.js`, Test `tests/geheimgang.test.js`; Pixelprobe im Browser: vorher deckend, nachher frei). **Schlauchboot über Wasser steht (Waffenfassung 24, 2026-12-02, Entscheidung des Auftraggebers: Variante 2):** liegt in Zielrichtung innerhalb von 80 px Wasser, folgt die Fahrt dem Wasser und legt am ersten trockenen Ufer an (höchstens 600 px, `src/engine/bootFahrt.js`, Meldung `boot_fahrt`); sonst versetzt es wie bisher 50 px. Test `tests/schlauchboot.test.js`. BAL-12-Matrix neu erzeugt (`tools/waffenbalance-kollisionsmatrix.mjs`). **Boote als schwimmende Plattformen, fertig (Bodenobjektfassung 13, seit 2026-12-19 Standard):** `src/engine/boote.js` — 1–2 Boote auf offenem Meer (Seed-Zweig `BOOTE`), Deck 3 px über der Oberfläche, treiben mit Wind/Strömung, halten am Fels, laufen ohne Wasser auf, Figuren stehen/gehen auf dem Deck (`figurTerrain` für Charakter, Gehen, `isGrounded`) und fahren mit, Explosion zerstört (`boot_zerstoert`); 4 von 12 Menükarten mit Boot; Test `tests/boote.test.js`. **Bootsbild und Online stehen (2026-12-19):** der Client zeichnet aus `state.boote` (`src/client/bootBild.js`, Import und Aufruf zeilenneutral in `renderer.js`), der Server schickt die Bootslage als Steuernachricht `boote` (`CONTROL.BOOTE`, Taktung und Änderungsschluss wie `wasser`), der Netzclient leitet sie weiter und der Online-Ansichtszustand trägt `boote`; `BODENOBJEKTE_STANDARD` ist jetzt 13. Test `tests/boote-online.test.js`. **Offen:** – | Boot: schwimmendes Objekt auf der Wasseroberfläche (Treiben aus Biomregel 6), Figur kann darauf stehen. Geheimtunnel: in `terrainKomposition.js` ein schmaler Gang hinter dünner Wand zwischen zwei Zonen. Auslöser: Bodenobjekt `ausloeser` (Druckplatte), das Portal, Falle oder Ereignis startet (`src/engine/portal.js` als Muster) |
| 2.12g HINTERGRÜNDE | Die hochgeladenen Hintergründe je Biom, verbessert, mit Effekten | 81 Kulissen unter `src/client/assets/backdrops*`; ob jede auf eine hochgeladene Vorlage zurückgeht, ist nicht belegt (siehe 4.5) | Tabelle Biom → Kulissen → Herkunft (Upload/erzeugt) in `docs/biome/kulissen.md` anlegen; fehlende Uploads einsetzen (4.5) |

### 2.13 EREIGNISSE-UND-BESUCHER (Wunsch Auftraggeber 2026-11-28)
**Grundlage für alle:** Ein neues Ereignissystem `src/engine/systems/ereignisSystem.js` nach dem Muster von Günther
(`src/shared/config/guenther.js`, `src/engine/guentherRad.js`): Zu Rundenbeginn zieht der Seed-Unter-RNG `ereignisse`
höchstens **ein** Ereignis (Grundchance je Runde z. B. 25 %, Gewichte je Biom: Vulkanausbruch nur in Vulkan-Biomen,
U-Boot nur mit Wasser, Blizzard nur in kalten Biomen). Neue Regelfassung `src/shared/config/ereignisse.js`
(`EREIGNISSE_STANDARD`, Replay-Kopf, AGENTS.md §2), Ereignisse über den Ereigniskanal an die Clients
(`src/shared/ereigniskatalog.js`, `src/shared/protocol.js`), Hinweiszeile im HUD (`src/client/hud.js`), Bild und Klang
im Client (`src/client/effects.js`, `sound.js`). Jedes Ereignis: Unit-Test (Wirkung, Replay-Hash gleich), Bot-Messung
(`scripts/bot-partien.mjs`: Partiedauer, Schaden je Partie), Sichtabnahme (Abschnitt 8).

**Stand 2026-12-01: Ereignisfassung 16 ist Standard** (2: Blondine, Gewitter, Erdbeben; 3: Blitz entzündet, Beben reißt Risse; 4: Heiler; 5: Starkregen; 6: Strickoma; 7: Blizzard; 8: Vulkanausbruch; 9: Rattenplage; 10: Besucher sind Ziele, siehe unten; 11: Unglücke; 12: Gewichte je Biom; 13: Biom-Ereignisse und Biom-Besucher; 14: Hurrikan, UFO-Kiste mit seltener Waffe; 15: Tsunami; 16: Dealer). Grundlage seit Fassung 2 (`src/shared/config/ereignisse.js`, `src/engine/systems/ereignisSystem.js`,
Zweig `EREIGNISSE` in `src/shared/seed.js`, Aufruf in `match.js#onRoundStart`, Replay-Kopf, Server, Sicherung, Menü):
ab Runde 2 mit 30 % Chance je Runde ein Ereignis, gewichtet Blondine 1, Gewitter 1, Erdbeben 0,8. Gewitter und Erdbeben töten
nie (wie Hagel), die Blondine darf. Anzeige bisher nur als Protokollzeile (`client/ereignisse.js`, Art `ereignis`); Schaden,
Heilung und Krater zeigen ihre eigenen Ereignisse. Test `tests/langsam/ereignisse-fassung2.test.js`. **Anzeige (2026-11-28):** die
Kamera schwenkt kurz hin (`AUFTRITTE` in `src/client/tierBuehne.js`), Blondine mit Sprechblase „Mwah! 💋“ und Herzen oder
„HAHAHA! 😂“, Blitzstrahl (Strahloptik des Tesla-Turms) mit Einschlagfunken und Donner, Erdbeben als Bildschirmbeben mit
Grollen; Klänge aus dem vorhandenen Mischpult. **Fassung 3 (2026-11-28, Standard):** Blitz entzündet Brennbares (`feuerSystem.einschlag`, Gruppe „hitze“), Erdbeben
reißt 6 kleine Risse in die Oberfläche, abgetrennte Überhänge brechen ab (Inselsuche der Zerstörung). **Bot-Messung**
(24 Seeds, 2 × 2, `scripts/bot-partien.mjs`): 2,5 Ereignisse je Partie, Dauer unverändert 6,0 min, Schaden 214 statt 206
(+4 %), Siegverteilung unverändert. **Offen:** eine gezeichnete Blondine (Figur, braucht Bildmaterial, Abschnitt 9). Jedes weitere Ereignis wird eine neue Art in `ereignisSystem.js` und
damit eine neue Ereignisfassung (3, 4, …).

**Fassung 10 (2026-12-01, Entscheidung des Auftraggebers): Besucher sind Ziele.** Blondine, Dr. Stilzchen-Rumpel und
Strickoma erscheinen zu Rundenbeginn bis 120 px neben einer zufälligen Figur (Ereignis `besucher_kommt`, Sprechblase, Kamera),
stehen die ganze Runde mit **40 Leben** und Lebensbalken da und wirken erst **am Ende der Runde** (zum nächsten Rundenbeginn,
vor der nächsten Ziehung) an ihrer Stelle. Explosionen treffen sie (Explosionsradius + 18 px, Schaden linear zum Rand; synchroner
Beobachter `EventBus.beobachte` in `src/engine/events.js`). Stirbt ein Besucher vorher, wirkt er nicht, und an seiner Stelle
liegt eine zufällige Kiste als **Grabstein** (`besucher_tot`, „Aaargh!“, Protokoll „🪦 … hinterlässt eine Kiste“). Bricht der
Boden unter ihm weg, ist er ohne Kiste weg. Der wartende Besucher steht im Zustand (`state.besucher`, nur solange einer steht:
Hashes der Fassungen 1–9 unverändert); die Anzeige folgt den Ereignissen `besucher_kommt`, `besucher_treffer`, `besucher_tot` (online wie lokal, `src/client/tierBuehne.js`). Die Ratten bleiben ein sofortiger Schwarm (kein Ziel). Test
`tests/ereignisse-besucher.test.js`. ✅ **Direkte Treffer (Ereignisfassung 17, 2026-12-02):** Der wartende Besucher hat einen
Körper (`besucherKoerperBreite` 9 px halbe Breite, `besucherKoerperHoehe` 32 px, Füße am Boden; `EreignisSystem.trifftBesucher`).
Geschosse (Kugeln, Nahkampf, Würfe) halten an ihm an wie an einer Figur und detonieren dort ohne Figurenziel
(`projectileSystem.js`, Abtaster über `services.match.besucherKoerper`); Strahlen enden an ihm und treffen ihn mit dem vollen
Schaden samt Klassenfaktor und Buff (`match.js #resolveHitscan` → `direktTreffer`); eine Explosion, deren Mitte im Körper
liegt, wirkt voll statt mit Abfall. Bis Fassung 16 fliegt alles durch ihn hindurch (bitgleich). Test
`tests/besucher-direkt.test.js`. **Offen:** Bot-Messung der Fassung 10; Sichtabnahme (Abschnitt 8).

**Fassung 11 (2026-12-01): Unglücke** (Flugzeugabsturz, UFO, U-Boot, je unten). Bilder: Together `openai/gpt-image-2`,
3 Blätter mit je drei Posen (intakt, Angriff/Sturz, Wrack), Budget des Auftraggebers höchstens 2 $ (freigegeben 2026-12-01),
**echte Kosten aus der Abrechnung nachtragen**; geschnitten nach `src/client/assets/besucher/<flugzeug|ufo|uboot>/`
(`scripts/besucher-erzeugen/`). Test `tests/ereignisse-ungluecke.test.js`. Offen: Bot-Messung, Sichtabnahme.

**Fassung 13 (2026-12-01, Wunsch des Auftraggebers: „3–5 Unglücktypen, die das ein oder andere Biom betreffen oder
überschneiden, und 2–3 neue Besucher“):** nur in ihren Biomen (`BIOM_NUR` in `src/shared/config/ereignisse.js`), Gewicht 1,6
bzw. 1,4, alle Schäden nie tödlich.

| ID | Art | Biome | Wirkung |
|---|---|---|---|
| 2.13p METEORITENSCHAUER | Unglück | All, alle Planeten, Schwebinseln, Dimensionsriss, Kristallarchipel | 4–7 Einschläge vom Himmel (Strahl, Feuer), Krater 22, Brand, 12–22 Schaden im Umkreis 50 |
| 2.13q SANDSTURM | Unglück | Dünen, Sandplanet, Schrott, Rostplanet | volle Windstärke, Sandwind im Bild, 3 Schaden für jede Figur im Freien |
| 2.13r LAWINE | Unglück | Eiswüste, Gebirge, Eisplanet | Figuren im Freien nehmen 8–15 und werden mitgerissen; Schneetreiben, starkes Beben; ab Fassung 18 legt die Lawine echten Schnee ins Gelände (Überlagerung Stoff `schnee` auf dem festen Boden, `lawineSchneeRadius` 40 px je Trefferstelle, sonst eine zufällige Oberfläche) |
| 2.13s SPORENWOLKE | Unglück | Pilzwald, Dschungel, Dschungelplanet, Surreal | Gift 3 je Zug für 2 Züge im Umkreis 220 einer zufälligen Figur; grün-violette Wolke |
| 2.13t KRISTALLREGEN | Unglück | Kristallhöhle, -wald, -archipel, Dimensionsriss | 6–10 Splitter, kleine Krater, 6–10 Schaden, Getroffene frieren zu 30 % einen Zug ein |
| 2.13u YETI | Besucher (Ziel) | Eiswüste, Gebirge, Eisplanet | am Rundenende je Figur im Umkreis 220: Umarmung (+15) oder Schneeball (1 Zug eingefroren) |
| 2.13v PILZSCHAMANIN MORCHELLA | Besucher (Ziel) | Pilzwald, Dschungel, Dschungelplanet, Surreal | am Rundenende je Figur im Umkreis 200: Heiltrank (+20, 60 %) oder Gift |
| 2.13w SCHROTTI, DER SCHROTTHÄNDLER | Besucher (Ziel) | Fabrik, Schrott, Rostplanet, Burg | am Rundenende 2–3 Kisten an seiner Stelle |

Besucher wie in Fassung 10 (40 Leben, abschießbar, Grabstein-Kiste). Test `tests/ereignisse-biomwelt.test.js`. **Offen:**
Kosten der drei Besucherbilder aus der Abrechnung nachtragen (erzeugt 2026-12-01 nach Freigabe, Together gpt-image-2,
3 Blätter; Posen berührten sich, `schneiden.py` trennt jetzt notfalls mit einer gebogenen Naht; ohne geladenes Bild zeichnet
die Bühne ein Ersatzzeichen 🦍, 🍄, 🧰); Lawine als echter
Schnee im Gelände; Bot-Messung; Sichtabnahme.

**Bot-Messung der Ereignisse (2026-12-01, 16 Seeds, 2 × 2, Kit 4, `scripts/bot-partien.mjs`, Ereignisfassung 1 gegen 15):**
Partiedauer 7,41 → 6,39 min (−14 %), Schaden je Partie 455 → 452 (gleich), 3,8 Ereignisse je Partie (davon rund ein Besucher
als Ziel), Siege Team 0: 5 → 7 von 16 (Rauschen bei 16 Seeds). Die Partien werden etwas kürzer, ohne dass das Schadensniveau
steigt; die Ereignisse verschieben die Figuren (Stoß, Entführung, Flut) und beschleunigen so die Entscheidung. Kein Handlungsbedarf;
Wiederholung mit 48 Seeds, wenn sich Gewichte ändern.

**Naturereignisse und Unglücke:**

| ID | Ereignis | Wirkung im Spiel | Wo / Wie |
|---|---|---|---|
| 2.13a SCHNEE/BLIZZARD | Schneefall, als Blizzard mit Sturm | **Blizzard steht (Ereignisfassung 7, 2026-11-30):** volle Windstärke aus zufälliger Richtung (bis zur nächsten Windziehung), Kälte 4 für jede Figur unter freiem Himmel (Höhlen und Überhänge schützen, nie tödlich), im Client 12 s dichter Schnee mit Sturm. **Schneeschicht und Gefrieren stehen (Ereignisfassung 18, 2026-12-20):** Der Blizzard legt flächig Schnee auf den offenen Boden (`feuerSystem.schneeVonBlizzard`: nur oberste trockene Schicht, bestehende Überlagerungen bleiben; Meldung `schnee_auf_boden`) und friert die Wasseroberfläche (`gefriereWasserOberflaeche`, zweipassig — sonst kaskadiert die Säule — über dieselbe `#kaelteZelle` wie die Kältewaffe; `wasser_gefriert` + `terrain_added`, Wasser darunter bleibt flüssig). Gehen wird langsamer über den bestehenden Weg: `stoffAm` liest die Überlagerung, Schnee `bremst` 0.4 → `bodenTempoFaktor` (Biomregel 9, Faktor 0.8); Bewegungscode unverändert. Gate `>= EREIGNISSE_OEL` wie die Lawine. Tests `tests/blizzard-schicht.test.js` | `src/engine/systems/ereignisSystem.js` (`#blizzard`) |
| 2.13b REGEN | Starkregen | **Steht (Ereignisfassung 5, 2026-11-28):** löscht jeden Brand (Feuersystem „nass“ entlang der Oberfläche) und lässt an 40 Stellen Wasser auf den Boden fallen, das in Mulden zusammenläuft; im Client 12 s Starkregen über das Wetterbild (`ereignisWetter` in `src/client/wetterLicht.js`), beim Gewitter 8 s Sturm. **Offen:** (1) erledigt 2026-11-28: das Ereigniswetter setzt sofort ein, der Starkregen zeichnet dreimal so viele, dickere und deckendere Striche unter dunklerem Himmel (`zeichneRegen(…, stark)` in `src/client/wetterZeichnen.js`); Sichtabnahme am Gerät steht aus (Abschnitt 8); (2) erledigt 2026-12-01: **online** schickt der Server das Wasserfeld als Steuernachricht `wasser` (16 Stufen, lauflängenkodiert, `src/shared/wasserNetz.js`): alle ~0,5 s, wenn es sich geändert hat, und mit jedem Vollsnapshot; der Client zeichnet es wie lokal (`onlineWasser` in `src/client/main.js`). Regenwasser, Tsunami und Wasserlauf sind damit online sichtbar. Test `tests/wasser-online.test.js` | `src/engine/systems/ereignisSystem.js` (`#regen`) |
| 2.13c TSUNAMI/HURRIKAN | Welle von einem Kartenrand, Wirbelsturm | **Hurrikan steht (Ereignisfassung 14, 2026-12-01):** volle Windstärke, Sturm und Regen im Bild, Figuren im Freien werden gestoßen (kein Schaden), liegende Kisten im Freien wehen 80–220 px in Windrichtung; nicht im All, in Höhle und Tiefsee. **Tsunami steht (Ereignisfassung 15, 2026-12-01):** nur mit Wasser an mindestens 3 Stellen; an jeder Wasserstelle türmen sich 6 Wasserzellen auf und laufen über die Ufer, Figuren im Freien bis 220 px neben dem Wasser werden in Wellenrichtung gestoßen (6–12 Schaden, nie tödlich), Beben und Wellenring im Client. **Rückstau und Objekte stehen (2026-12-20):** Das aufgetürmte Wasser sinkt nach 2 Zügen von selbst (`#rueckstau` im Ereignissystem, Prüfung zu jedem Rundenbeginn vor der Ereignisschwelle; die aufgetürmten Zellen lagen über dem Wasser und versickern auf 0) — sichtbar über die bestehende Wasser-Synchronisation (`#sendeWasser`, TODO 2.13b). Fässer und Minen in `tsunamiReichweite` werden `tsunamiObjektMin`–`tsunamiObjektMax` px (60–180) mit der Welle geworfen (`bodenobjektSystem.weheFaesserUndMinen`, Meldung `objekt_bewegt`, Anzahl in der Ereignismeldung und im HUD); Druckplatten und weiter entfernte Objekte bleiben stehen. Tests `tests/tsunami-rueckstau.test.js` | `#hurrikan`, `#tsunami` in `ereignisSystem.js`, `weheFaesserUndMinen` in `src/engine/systems/bodenobjektSystem.js` |
| 2.13d GEWITTER | Blitze | 1–3 Blitze je Runde schlagen am höchsten Punkt oder in Metall ein: 15–25 Schaden im kleinen Radius, Holz entzündet sich | Einschlag wie eine Waffe (`src/engine/explosion.js`), Ziel aus dem Gelände (höchste Stelle) per Seed |
| 2.13e ERDBEBEN | Beben | Kamera wackelt, lose Überhänge brechen ab und fallen, Figuren rutschen ein Stück, 5 Schaden für alle am Boden | Abbruch über `src/engine/zerstoerung.js` (freischwebende Inseln fallen), Kamera `src/client/kameraEffekte.js` |
| 2.13f VULKANAUSBRUCH | Ausbruch (Vulkan-Biome) | **Steht (Ereignisfassung 8, 2026-12-01):** nur in `VULKAN_BIOME` (vulkan, schlackeschmiede); 3–6 Lavabomben: Krater, Brand (Feuersystem „hitze“), 12–20 Schaden im Umkreis 45 px (nie tödlich); Feuer-Einschläge, Grollen, starkes Beben, Kamera schwenkt hin. **Offen:** fließende Lava (das Feuersystem kann Lava heute nicht direkt setzen: Methode in `src/engine/systems/feuerSystem.js` ergänzen); Ereignisgewichte je Biom: **steht (Ereignisfassung 12, 2026-12-01)**, Faktoren je Biom in `BIOM_EREIGNIS_FAKTOREN` (`src/shared/config/ereignisse.js`): kein Blizzard im Vulkan, kein Regen in Wüste und auf trockenen Planeten, im All und in Höhle und Tiefsee kein Wetter und kein Flugzeug, im All und im Surrealen öfter UFOs, im Meer öfter U-Boote, in Eiswüste und Gebirge öfter Blizzard, in Dschungel und Pilzwald öfter Regen, in Fabrik und Schrott öfter Ratten; Vulkanausbruch auch auf dem Lavaplaneten. Test `tests/ereignisse-biome.test.js` | `src/engine/systems/ereignisSystem.js` (`#vulkan`, `#mitBiom`) |
| 2.13g RATTENPLAGE | Schwarm Ratten | **Steht (Ereignisfassung 9, 2026-12-01):** 6–10 Ratten rennen über 640 px um eine zufällige Figur; Figuren am Boden auf der Strecke werden mit 60 % gebissen (2–5, nie tödlich), eine Kiste auf der Strecke wird aufgefressen. Rattenbild: `src/client/assets/besucher/ratte/` (zwei Laufschritte, Biss; Together gpt-image-2, 1 Bild, Kosten aus der Abrechnung nachtragen), Schwarm läuft im Client den mitgeschickten Bodenpfad entlang (`#zeichneSchwarm` in `src/client/tierBuehne.js`), „Quiiiek!“, Kamera schwenkt hin | `src/engine/systems/ereignisSystem.js` (`#ratten`) |
| 2.13h FLUGZEUGABSTURZ | Flugzeug stürzt ab | **Steht (Ereignisfassung 11, 2026-12-01):** ein Frachtflugzeug stürzt bis 200 px neben einer zufälligen Figur ab: Krater 40, Brand, 30–45 Schaden im Umkreis 90 px (nie tödlich) mit Stoß nach außen, 1–2 Kisten fallen heraus. Im Client fliegt es schräg ein, stürzt („Mayday! Mayday!“), starkes Beben, das Wrack brennt 4 s. **Offen:** Trümmer als lose Objekte | `src/engine/systems/ereignisSystem.js` (`#flugzeug`), Bild `src/client/assets/besucher/flugzeug/` |
| 2.13i UFO / UFO-ABSTURZ | UFO erscheint oder stürzt ab | **Steht (Ereignisfassung 11):** zur Hälfte entführt es eine zufällige Figur und setzt sie an einer trockenen Stelle mindestens 250 px entfernt ab (Traktorstrahl an beiden Stellen, „Wir kommen in Frieden!“); sonst stürzt es ab: Krater 26, Brand, 15–25 Schaden im Umkreis 60 px (nie tödlich), eine Kiste. **Seit Fassung 14** liegt nach dem Absturz eine Kiste mit epischer oder legendärer Waffe (`legeSelteneWaffenkiste` in `src/engine/systems/lootSystem.js`) | `#ufo`, Versetzen wie `src/engine/portal.js` (`beameZumPortal`), Bild `assets/besucher/ufo/` |
| 2.13j U-BOOT-UNFALL | U-Boot (nur Karten mit Wasser) | **Steht (Ereignisfassung 11):** nur wenn Wasser an der Oberfläche liegt (Raster 24 px); taucht an einer Wasserstelle auf und feuert zu 60 % einen Torpedo auf die nächste Figur (Krater 24, 20–30 Schaden im Umkreis 55 px, nie tödlich), sonst explodiert es an der Oberfläche (gleiche Werte, Brand). **Ölteppich steht (Ereignisfassung 18, 2026-12-19):** beim Auftauchen läuft Öl aufs Wasser (Überlagerung Stoff `oel`, `oelRadius` 48 px) — die Explosion darunter entzündet die Schicht, ein Torpedo lässt sie liegen; sie brennt auf dem Wasser weiter (Unterwasser löscht nicht, Wasserwaffen schon) und wird beim Ausbrennen zu Asche. **Erledigt (Torpedolauf, 2026-12-20):** sichtbarer Torpedolauf im Client — die Strahlart `torpedo` wandert mit wanderndem Kopf vom Abschuss zum Ziel (`waffenOptikZeichnen`), `erzeugeStrahl`/`addBeam` tragen wählbare `life`/`decay` (Zeilenbudget `renderer.js` 2299/2300 gehalten); das `uboot`-Event spawn die Bahn und verschiebt Einschlag + Knall auf die Ankunft (640 ms) — vorher explodierte das Ziel, bevor der Torpedo sichtbar war; die Oberflächenexplosion knallt weiter sofort. Tests `tests/torpedolauf.test.js`. | `#uboot`, `#wasserstellen`, `oelVerteilen` in `feuerSystem.js`, Bild `assets/besucher/uboot/` |

**Besucher (Figuren ohne Team, wie Günther):**

| ID | Besucher | Wirkung | Wo / Wie |
|---|---|---|---|
| 2.13k HEILER | **Dr. Stilzchen-Rumpel** (Name entschieden 2026-11-28; Anspielung auf das Grimm-Märchen, frei nutzbar) | **Steht (Ereignisfassung 4, 2026-11-28):** erscheint am Boden nahe einer zufälligen Figur und heilt alle im Umkreis 260 px um +15 bis +30 (nie über das Maximum); Sprechblase „Rumpel-di-pumpel, heil ist der Kumpel!“, grüne Herzen, Heilklang, Kamera schwenkt hin. Test in `tests/langsam/ereignisse-fassung2.test.js`. Offen: gezeichnete Figur (Bildmaterial, Abschnitt 9) |
| 2.13l STRICKOMA | Alte, verwirrte Landstreicherin, strickt und isst Gummibärchen | **Steht (Ereignisfassung 6, 2026-11-28):** taucht neben einer zufälligen Figur auf; jede Figur im Umkreis 140 px bekommt ein Gummibärchen (+5, 55 %), wird eingestrickt (1 Zug eingefroren, 30 %) oder hustet vom Mief (2 Schaden je Zug für 2 Züge, 15 %). Sprechblasen („Gummibärchen, Schätzchen?“, „Zwei rechts, zwei links …“), Herzen und Mief-Wolke, Kamera schwenkt hin. Offen: als wandernde Figur mit Laufweg (heute ein Auftritt) und gezeichnete Figur (Bildmaterial, Abschnitt 9) | `src/engine/systems/ereignisSystem.js` (`#strickoma`) |
| 2.13m DEALER | Dünner, verpeilter Händler | **Steht (Ereignisfassung 16, 2026-12-01):** zu Rundenbeginn bietet er einer zufälligen Figur ein Geschäft an, gültig bis zum nächsten Rundenbeginn: es gibt kein Geld, bezahlt wird (Entscheidung des Auftraggebers 2026-12-01) mit **Leben** (30 gegen eine epische/legendäre Waffe), einer **anderen Waffe** (die aktive, sonst die erste begrenzte; unbegrenzte Startwaffen nimmt er nicht; gegen eine seltene oder bessere) oder einer **geopferten Einheit** des eigenen Teams (die mit den wenigsten Leben stirbt; gegen eine legendäre Waffe). Annehmen ist die Eingabe `dealer` (`CONTROL.DEALER`, `handleDealer` in `src/server/lobbySession.js`: nur eigene Figur, die der Kunde ist; Ablauf und Preis prüft der Motor in `dealerAnnehmen`), im Replay aufgezeichnet. Client: Angebotsfenster `src/client/dealerFenster.js` („Deal!“ / „Nein danke“, er redet kaputt: „Du … Knarre gib, ich … geb. Tausch. Ehrlich. Glaub.“), Protokollzeilen, Auftritt mit Bild (dürr, verpeilt, dumm wie Brot, zeigt die Waffen im Mantel; `src/client/assets/besucher/dealer/`, Together gpt-image-2, 1 Bild auf Wunsch des Auftraggebers, Kosten aus der Abrechnung nachtragen). Test `tests/ereignisse-dealer.test.js`. **Browser-Test steht (2026-12-20):** `tests/e2e/dealer-fenster.spec.mjs` (Seed 32, Runde 2) — Fenster mit Text und Schaltern, „Nein danke“ schließt nur die Anzeige, „Deal!“ nimmt an: 30 Leben ab, Waffe dazu, HUD-Zeile. **Bot-Messung steht (2026-12-20, 24 Seeds, Kit 4, `--ereignisse`):** 5 Angebote in 5/24 Partien, 0 Handel (die Bots nehmen nicht an), 4 Angebote weitergezogen; die Partien laufen unbeeinflusst (Median 5,4 min, 24/24 vor Valhalla) | `src/engine/systems/ereignisSystem.js` (`#dealer`, `dealerAnnehmen`) |
| 2.13o GÖTTER-LAUNEN | Günther und Cookie kommen und gehen nach eigenem Ratschluss (Entscheidung 2026-12-01) | **Steht (Günther- und Cookie-Fassung 5, 2026-12-01):** je Partie zieht der Motor aus dem Zweig `GOETTER` eine Laune: Ruhe (keiner, 12 %), Günther flackert (3 Besuche à 1 Runde, 12 %), Cookie flackert (ebenso, 12 %), gewohnt (Günther 1–3 Besuche à 3 Runden, Cookie die ganze Partie, 26 %), Cookie als Dauergast (10 %), Günther als Dauergast (8 %), Chaos (beide 3–5 Besuche à 1–2 Runden, 20 %). Eine Runde zu zweit dauert etwa 2 min. Abwesend wirkt Cookie nicht (kein Hunger, keine Berührung); er erscheint an neuer Stelle („Miau. Die Götter sind da.“) und verschwindet in Staub („Tschüss, Sterbliche.“). Beide bleiben unsterblich. Test `tests/goetter-launen.test.js`. **Bot-Messung steht (2026-12-20, 24 Seeds, Kit 4, `--ereignisse` in `scripts/bot-partien.mjs`):** Launen ruhe 3, Günther flackert 4, gewohnt 5, Chaos 6, Günther Dauergast 3, Cookie flackert 2, Cookie Dauergast 1; **Günther in 18/24 Partien (48 Besuche), Cookie in 14/24 (39 Besuche); Schaden je Partie mit Günther 208,8 vs. ohne 263,1, Dauer 5,6 vs. 7,4 min** — keine Verschlechterung, alle 24 Partien vor Valhalla. **Offen:** Sichtabnahme | `src/shared/config/goetter.js`, `src/engine/goetterLaune.js`, `guentherSystem.js`, `cookieSystem.js` |
| 2.13n BLONDINE | Süße Blondine | trifft die Figur am Zug: Verhältnis 8 : 1, also in 8 von 9 Fällen Kuss (+10 bis +50 Leben, gleichverteilt aus dem Seed, nicht über die Höchstlebenspunkte), in 1 von 9 lacht sie aus (−69 Leben, kann töten) | Ziehung über den Seed-RNG, Wirkung im Motor, Sprechblase und Klang im Client. Kein anzüglicher Inhalt: Comic-Kuss mit Herzchen |

## 3. Balance (immer: messen, dann ändern, Freigabe)

| ID | Arbeit | Wo / Wie |
|---|---|---|
| 3.1 BIOM-WERTE | Schwerkraft 0,6–0,85, surreal 0,7–1,3, Strömung 0,5/0,35/0,5, Gefahrenwasser sind erste Ansätze; Sturzflut nur in einer Rinne gemessen | `npm run balance:biome`, `node scripts/messung-wasserlauf.mjs`, `node scripts/balance-rollen.mjs --stufe=standard`; Werte in `src/shared/config/biomregeln.js` (neue Fassung) |
| 3.2 ROLLEN (BAL-14) | Kein Vorsprung des Okkultisten mehr nachweisbar: 52 % auf kleiner Karte (96 Partien, 2026-12-26), 46 % auf mittlerer (24), 56 % auf großer (64, 2026-12-22); keine Wertänderung. **Offen:** mittlere Karte mit mehr Partien, Urteil aus dem Spieltest | `docs/balance-nahkampf-2026-12-26.md`, `scripts/balance-rollen.mjs` |
| 3.3 NAHKAMPF | Klassenfassung 4 (2026-12-26): Der Nahkämpfer wirft so weit wie der Fernkämpfer; 13 bis 18 von 100 Projektilwaffen erreichen den Startabstand (vorher 0), Siegquote unverändert. **Offen:** Spielgefühl im Spieltest | `docs/balance-nahkampf-2026-12-26.md` |
| 3.4 BAL-1 | (Anzeige „bei neutralem Profil“ steht seit 2026-12-22.) Scout-Bewertung (Beweglichkeit ohne Netto-Vorteil); 6 Klasse/Archetyp-Kombinationen messen (`npm run balance:classes`); `ARCHETYPE_LAUNCH_BASE = 1,2` normalisieren (verschiebt etwa 8 %); Wurfweiten-Deckel (465 Kombinationen) | Anzeige: `src/client/waffenMenue.js` mit `src/shared/reichweite.js`; Rest Balance-Skripte unter `scripts/` |
| 3.5 BAL-15/17 | Abnahme der Waffen in Browser und Touch (Symbole 24/64/128 px, Kontrast, Zielen links/rechts, Bewegung); Abdeckung Karten × Fraktionen × Partien staffeln, nichts aus Stichproben behaupten | E2E unter `tests/e2e/waffen-*.spec.mjs`; Abdeckungsmatrix als Bericht unter `docs/` |
| 3.6 HAGEL | Schaden je Partie messen (Lagenanteil 20 %, 50 % gezielte Körner), ggf. senken | `src/engine/hagel.js`, Fassung in `src/shared/config/hagel.js` |
| 3.7 TIERE | N-51: Balance-Nachmessung (Code und Tests stehen) | `src/engine/tierWirkung.js`, `npm run balance:biome` |
| 3.8 MESSGRENZE | N-17 Messleiter feiner; N-48 Flake-Risiko der Balance-Tests | `docs/balance-messgrenze.md`, Balance-Tests unter `tests/balance-*.test.js` |
| 3.9 AUSRÜSTUNG | Kit 5 und Geschütze nach dem Spieltest nachmessen (Bot-Messung: Kit 5 6,6 min/12 Runden) | `node scripts/bot-partien.mjs`; Zuordnung neu mit `node scripts/ausruestung-zuordnen.mjs` |

## 4. Grafik und Optik

| ID | Arbeit | Wo |
|---|---|---|
| 4.1 GRAFIKSTUFE-1 | `flaechenBudgetMio` im Renderer durchsetzen; Figuren immer in voller Bildschirmauflösung (bei `kolossal` „krätzig“); Ultra besser | `src/client/grafikStufe.js`, `renderer.js` |
| 4.2 KACHELUNG | Gelände-Canvas in Kacheln ≤ 4 Mio. px (hebt die iOS-Sperre für `kolossal` auf); iOS-Gäste in einer `kolossal`-Lobby klären | `renderer.js`, `src/engine/kartenWahl.js` (Sperre) |
| 4.3 N-31 | Übergänge statt harter Kanten: Lippe/Überhang an Oberkanten, Mischzonen, Konturlinien an Materialgrenzen | `src/client/gelaendeStil.js`, `gelaendeDetails.js` |
| 4.4 N-32 | Gebaut 2026-12-26 (`scripts/comic-texturen.py`): alle 15 Foto-Texturen im Comic-Stil. Offen: Sichtabnahme (`docs/abnahme/bilder-2026-12-26/`) | `src/client/assets/stoff-texturen/` |
| 4.5 HINTERGRÜNDE | Hintergründe des Auftraggebers (`uploaded/`, `IMG_*`) einsetzen; Wasser `foam_lines`/`oil_slick`; dynamische Himmelsfarbe; Stil der Foto-Kulissen; Menügruppe Panoramen | `src/client/kulissenQuelle.js`, `kulissenUrls.js`, `panoramen.js`, `bodenMotiv.js` (Boden nach Motiv) |
| 4.6 BIOM-15-20 | 15 Streifen oben, 16 Facetten gitterartig, 17 Fries klein, 18 Tiefsee-Feinschliff, Fantasywald-Deko; Kristallarchipel-Grading 1,1 s → 0,4 s | `src/client/sonderKulissen.js`, `biomGrading.js`, `fantasywaldDeko.js` |
| 4.7 NAHTEN | Keramik und Metall: sichtbare Brüche, nahtlos neu | `src/client/stoffTexturen.js`, Texturen |
| 4.8 SPRITES | Pixel-Blätter gesichtet und sauber, Rollen berichtigt, Feuerfüchse einheitlich orange, „besiegt“ für 33 und „getroffen“ für 12 Figuren freigegeben (2026-12-26). Gehzyklus von `pixel/00_nullpointer-exception` freigegeben (Auftraggeber, 2026-12-27). Offen: Glättung je Fraktion für Pixelkunst (`figurStufen.js`) | `docs/abnahme/bilder-2026-12-26/`, `sprite-sheets/manifest.json` |
| 4.9 LOOK-3 | Prüfbild mit gefüllter Lava gegen `ref-3-vulkanschmiede-hud` | `tests/e2e/visuell.spec.mjs` |
| 4.10 BESTÄNDE | Ungenutzte Texturen, Normalmap, Intro-Video, 73 ungenutzte Stoffe, isometrische Biom-Objekte: als Referenz kennzeichnen, nichts löschen (Entscheidung 2026-11-11) | `docs/n34-ungenutzte-bestaende.md` |
| 4.11 FIGUREN-NEU | 45 Figuren neu erzeugt und eingebaut (2026-12-27), Sgt. Acid-Xeno und Voltclaw neu gestaltet. Die fünf fehlenden Gehzyklen und Harrys Hock-/Sprungbild kommen aus der Gliederpuppe (`figuren-puppe.py`). 15 weitere Figuren mit altem Bogen laufen ebenfalls als Gliederpuppe; fünf falsch herum schauende Seitenbilder gedreht; 158 geprüfte Zellen der Zustandsbögen (Hilferuf im Wasser, Siegerposen) und die Gesten Waffenwechsel und Schulterzucken verkabelt. Seit 2026-12-28 haben Datastream, Harbinger und Drone Theta neue Aktionsblätter und der Recon-Luchs seine Ruhezellen; dazu 29 Posen (Treffer 20, Niederlage 6, Sprung 3) für 20 Figuren und 236 weitere Zellen für 58 Figuren: Alle 81 Figuren haben jetzt Hilferuf und Siegerposen. Seit 2026-12-29 haben auch die letzten 19 Figuren acht Gangbilder; 68 Figuren laufen mit Zwischenbildern in 16 Schritten, acht Figuren sind im Gang jetzt so groß wie im Stand. Offen: Sichtabnahme | `docs/abnahme/figuren-2026-12-27/BERICHT.md` |

## 5. Technik und Qualität

| ID | Arbeit | Wo |
|---|---|---|
| 5.2 OPT-1/2/7 | Match-Code wird seit 2026-12-22 im Leerlauf vorgeladen, Kartentexturen kommen vor Effekt-Sheets (Match läuft ab Klick 2,97 → 1,18 s bei 1,6 Mbit/s). Seit 2026-12-29 wiegt das Logo 62 statt 132 kB (gleiche Maße, WebP Qualität 45): „Menü bedienbar“ 3,49 → 3,12 s (Median aus 5, 1,6 Mbit/s, 150 ms). **Offen:** Für deutlich mehr müsste der Renderer-Stapel (rund 854 von 2015 kB unminifiziert) erst nach dem Menü geladen werden, großer Umbau an `main.js` und der Debug-API der E2E-Specs. Die Bilder der Tiere und Besucher sind seit 2026-12-22 keine einzelnen Module mehr (`tierBilder.js`: 85 → 20 Skriptdateien im Bau, Hauptbaustein 387 → 384 kB gepackt) | `src/client/main.js`, `src/client/spielCode.js` |
| 5.4 ENG-12 | `renderer.js` in `node --test` nicht ladbar (`import.meta.glob`): Logik in eigene Module | `src/client/rendererLogik.js` als Muster |
| 5.5 QA-5 | Geprüft 2026-12-22 (Profil ohne GPU): Speicherbereinigung nur rund 0,1 ms je Bild, Wasser-ImageData wird schon wiederverwendet, Partikel sind gedeckelt. Vignette, Sturm und Dunst werden jetzt einmal gemalt statt je Bild. **Offen:** Auflegen der Geländeschicht (6–8 ms) und skalierte Nebeltexturen am Telefon (rund 10 ms) sind die größten Posten; Gewinn auf echten Geräten messen (`PA_URL=… node scripts/browser-perf.mjs --telefon`). Zwischenbild der generativen Kulisse verworfen: p95 teils schlechter | `renderer.js`, `wetterZeichnen.js` |
| 5.6 KLEIN | N-46, ENG-6 und ENG-7 sind im Code schon umgesetzt (geprüft 2026-12-22). **Offen:** eigene Integrationsschleife der Zielsuche in `shooting.js` neben `integrateStep`; TER-2 `pruefeSpielbarkeit` „zu nadelig“; TER-3 Doku-/Ordnungspunkte I–L | `src/engine/` |
| 5.7 SKALIERUNG | 4K in `MAP_SIZES` mit Kamera, Strukturtests statt Wertetests; Snapshot-Strides sparen | `src/engine/karte.js` (`MAP_SIZES`), `src/engine/stateSnapshot.js` |
| 5.8 E2E-VOLLLAUF | Volle E2E-Suite (CI, vier Teile) nach jedem größeren Merge; QA-1/QA-3 Black-Box auf dem Produktionsbau | `.github/workflows/ci.yml` |
| 5.9 G1 | Spielgefühl messen: Eingabe bis Bild, lokal und online mit Latenz | `scripts/browser-perf.mjs` |
| 5.10 ÜBERSETZUNG | (später) Englisch per Einstellung; zuerst alle Texte in eine Tabelle ziehen | `src/client/` |
| 5.11 TESTZAHLEN | Erfasst am 2026-12-17: Unit `npm test` 3.396 bestanden, 0 fehlgeschlagen, 1 übersprungen; E2E-Vollauf 397 bestanden, 0 fehlgeschlagen, 28 vorgesehene Überspringungen (425 Tests, 83 Specs). `docs/testlauf.json` und erzeugte Blöcke in README/MASTERDOTO aktualisiert; keine Tests gelöscht oder abgeschwächt. | `docs/testlauf.json` |
| 5.12 DETERMINISMUS-SAFARI | Gemessen 2026-12-22: 64 Karten (Zufall, groß, alle runden Arten) mit künstlich gestörten Ergebnissen von `sin`, `cos`, `atan2`, `hypot`, `exp` und `pow`. Abweichungen von 1 ulp und sogar 1e-6 (relativ) ändern keine Zelle und keinen Stoff; erst ab 1e-3 kippen einzelne Pixel (höchstens 0,004 %). Ein Umbau ist nicht nötig. **Offen:** Gegenprobe in einer Online-Partie auf echtem iPhone (Protokoll ohne „Terrain-Hash weicht ab“). Falls doch: `#baueKarteNeu` baut aus demselben Seed neu und käme aus einer echten Abweichung nicht heraus | `src/client/terrainPreview.js`, `src/client/main.js` |
| 5.13 DEEP-REVIEW / ABHÄNGIGKEITEN | Erledigt 2026-12-17: Abhängigkeiten innerhalb der bestehenden Versionsbereiche aktualisiert (`package-lock.json`); `npm audit` ohne Schwachstellen, `npm outdated` ohne veraltete Pakete. | `package-lock.json` |
| 5.14 DEEP-REVIEW / CODE | Erledigt/triagiert 2026-12-17: `scripts/check-syntax.mjs` verwendet `fileURLToPath`; `messseite.js` ist direkt in `messung.html` eingebunden, `webStart.js` wird vom Web-Build bzw. Web-Zugangstest dynamisch geladen. `MUNITION_STUFEN` hat keine aktuelle Verwendung, bleibt aber als vorbereitete AAB-11-Regel im internen Modul und ist nicht Teil des Engine-Barrels. Die übrigen statischen Zählungen (109 Exporte, 15 Namensdopplungen, Ausnahme `TOENE`, 191 TODO/FIXME) sind Heuristiken/Bestandsaufnahmen, keine bestätigten Laufzeitfehler. | `scripts/check-syntax.mjs`, `src/client/`, `src/engine/aab.js` |
| 5.15 DEEP-REVIEW / MESSUNG | Ausreißer 2026-12-22 profiliert und gesenkt (bitgleich): Sandverwehung beim Zugbeginn und Geländetests trockener Wasserzellen. Große Karten, 21 660 Ticks: Maximum 73,8 → 27,6 ms, p99 10,2 → 5,1 ms, Ticks über 16,7 ms 27 → 2. **Offen:** Restspitze rund 27 ms (Speicherbereinigung und Wasser) auf stabilem Rechner nachmessen | `src/engine/waterField.js`, `src/engine/sandWehe.js` |
| 5.17 NETZ | Seit 2026-12-22: Herzschlag (30 s), Rückstau-Grenzen, Kompression ab 1 KiB. **Offen:** CPU-Last der Kompression bei vielen Clients messen (`npm run measure:load`), Betrieb hinter Caddy und auf dem iPhone prüfen; `createDistHandler` liefert ohne Proxy unkomprimiert aus | `src/server/netzGrenzen.js`, `src/server/herzschlag.js` |
| 5.16 DEEP-REVIEW / TESTS | Erledigt 2026-12-17: Rate-Limit-Test vertraut einem expliziten Proxy; Paketstand-Test umgeht nicht die Signaturpflicht; Kartenwahl prüft den Lite-Sperrhinweis getrennt. `npm test`: 3.396 bestanden, 0 fehlgeschlagen, 1 übersprungen. E2E-Vollauf: 397 bestanden, 0 fehlgeschlagen, 28 vorgesehene Überspringungen. Vite-Persistenz für Testserver deaktiviert (`PA_PERSISTENCE=off`); Reconnect wartet auf erneute Verbindung und Vollsnapshot. Figuren-E2E wartet auf gerenderte Pose, HUD-Test auf Ende der Tier-Kamerafahrt, Terrain-Preset isoliert Seeds in Browserkontexten. Messseiten-E2E nutzt für den nicht aussagekräftigen Testlauf eine kleinere Ansichtsfläche, behält aber alle sieben Szenen und Prüfungen bei (der bisherige Lauf endete im größten Szenario mit einem speicherbedingten Browserabsturz). Keine Tests gelöscht oder abgeschwächt. | `tests/`, `tests/e2e/`, Playwright/Vite-Testaufbau |

## 6. Konten, Web-Zugang, Betrieb

| ID | Arbeit |
|---|---|
| 6.1 WWW-1 | Projekt, D1-Bindung `DB`, `nodejs_compat` und beide Domains stehen (geprüft 2026-12-26). `PA_REGISTRIER_HASH` ist seit 2026-12-26 als Secret eingetragen, die zwei überflüssigen Felder sind gelöscht; ab der nächsten Auslieferung ist die Registrierung offen. Offen beim Auftraggeber: erstes Konto anlegen; alte Netlify-Seite `proarmgame` abschalten, falls noch vorhanden. Erste Abnahme: Rechenzeit der Passwortprüfung im kostenlosen Tarif, Dauer des Not-aus-Aufrufs (`docs/zugang-www.md`) |
| 6.7 RECHT | Nutzer löschen ihr Konto selbst (2026-12-26). **Offen (Auftraggeber):** Impressum und Datenschutzerklärung; dafür braucht es Name und Anschrift des Betreibers und eine rechtliche Prüfung |
| 6.2 KONTO-2/3 | **Steht (2026-12-26):** Profil mit Foto, Biografie und angepinnter Einheit („Mein Profil“ im Reiter „Online“), Namen der Rangliste öffnen das Profil; Sprünge, Selbsttreffer, Schaden je Einheit und Waffe werden erfasst, gemeldet und gezeigt (`src/client/webProfil.js`, `scripts/betrieb/web/nutzer.mjs`, `src/shared/stats.js`, Test `tests/web-profil.test.js`). **Offen:** erste gewertete Partie auf dem Live-Server als Nachweis |
| 6.3 ABBILD | Abbild am 2026-12-22 aufgefrischt (aefaba8, Smoke-Test 7 von 7, Selbstabschaltung nachgewiesen), Webseite auf demselben Stand. Seit 2026-12-23 gleicht der Server seinen Stand bei jedem Start selbst mit der Webseite ab (`tests/server-stand-abgleich.test.js`). Testlauf 2026-12-23 auf echtem Hetzner: Abgleich aus altem Abbild bestätigt (4d19b4f → 138220c, rund 2 min), Kette mit zwei Konten als E2E (`web-kette.spec.mjs`). **Offen:** Start und Not-aus einmal per Knopf auf der Live-Seite; GitHub-Secret `HCLOUD_TOKEN` fehlt, darum prüft der Zeitplan von `server-hochfahren.yml` nichts |
| 6.4 KNOTEN | Nur wenn der Auftraggeber mietet (`AGENTS.md` §5/§7): Firewall `deploy/firewall.nft`, Zertifikat, systemd-Units und Idle-Timer, Marker `ist-gemietet`, Belege in `docs/betrieb-INSTANZ.md`, `systemctl list-timers` als Nachweis |
| 6.5 PERSIST-1 | Eine JSON-Datei ohne Sperre (`src/server/persistence.js`): bewusst so bis zur zweiten Serverinstanz |
| 6.6 Z579 | Messung `messung.html` auf iPhone und Asus-Laptop (Auftraggeber), danach Grafikstufen-Grenzen festlegen |

## 7. Entscheidungen des Auftraggebers (gelten)

| Datum | Entscheidung |
|---|---|
| 2026-11-04 | Nur Querformat; Telefone hochkant zeigen „Bitte Gerät drehen“; Hochformat-HUD bleibt weg; ⚙-Menü für Musik, Effekte, Verlassen, Aufgeben |
| 2026-11-05 | Alles bis zur Produktionsreife; Entscheidungen trifft der Agent nach Spaß und Flow, nur Unentscheidbares geht zurück. **Es gibt keine Bots** (Mess-Skripte simulieren nur). Rangliste mit Elo; Revanche als echter Neustart; Musik „intensiv“ in der Schlussphase; Fortsetzen nach Neuladen; Tempo: eine Figur fällt nach 3–4 guten Treffern |
| 2026-11-05 | Hosting Hetzner, höchstens 1 €/h, Löschen nach 15 min ohne Spieler (Spielstand vorher außerhalb sichern); Bildbudget +10 € |
| 2026-11-11 | Versionsmarken bleiben Pflicht; Materialoptik-Shader gestrichen; „rund“ = 1:1 (Planet, runde Höhle, schwebende Insel), Auflösung bis 33 Mio. px; ungenutzte Bestände als Referenz, nichts löschen; GP-1/GP-2-Entscheidungen 8–25 (umgesetzt in Waffenfassung 21/22); Seil Fassung 3 „wie Worms“; Biome 15–20 freigegeben; Stil: alles Comic |
| 2026-11-12 | Wurffass entfällt, 150 Waffen bleiben; Wetter immer zufällig; Menü vereinfachen (2.7) |
| 2026-11-17 | Kein Netlify; Hosting des Web-Zugangs auf Cloudflare |
| 2026-11-25 | Startausrüstung (ersetzt EXKL-1): jede Figur trägt 5 feste Startwaffen mit unbegrenzter Munition (Auswahl durch den Agenten, gemessen), 2 Gimmicks (Seil 5×, Gleitschirm pa_114 5×; das Seil ist eine der 150 Waffen) und eine Spezialwaffe aus den übrigen 143: legendär 1 Schuss, stark 2, normal 3. Stufen nach Seltenheit (legendary; epic/rare; common/uncommon). Je Fraktion (9 Figuren): 1 legendär, 2 stark, 6 normal. TURRET-1: 2 bis 3 vorhandene, selten genutzte Waffen bekommen die Turm-Mechanik (Waffenfassung mit Marke, gemessen) |
| 2026-11-25 | Das Seil (Ninjaseil) ist der Enterhaken pa_111. Bedienung: Handy und iPad zuerst, Tastatur an zweiter Stelle |
| 2026-11-27 | Mindestens zehn legendäre Waffen: 11 (die 3 legendären und die 8 bisher epischen), jede Fraktion eine eigene. Gelände: Mittelweg zwischen „düsterer“ (2026-10-27) und hell — Tiefe halb so dunkel, Gestein je Bodenart |
| 2026-11-28 | Wunschbild des Spiels festgehalten (`docs/SSOT.md`, Teil D). Runde Karten: Schwerkraft zur Kartenmitte; Schwebekarten: keine oder schwache Atmosphäre. Keine Karte zweimal: die Revanche zieht eine neue Karte (das Seed-Feld bleibt für Tests und Nachspielen, Vorgabe leer). Kartengröße aus Spielerzahl plus Zufall (genaue Regel in der nächsten Zeile). Neue Ereignisse und Besucher wie in EndSSOT 2.13 beschrieben; Blondine Kuss : Auslachen = 8 : 1 |
| 2026-11-28 | Der Heiler (EndSSOT 2.13k) heißt **Dr. Stilzchen-Rumpel** |
| 2026-12-01 | Schwerkraft (EndSSOT 2.12a): Schwebekarten (Schwebinseln, Kosmos, Surreal) mit 0,1–0,3 der normalen Schwerkraft; auf Planeten zieht sie zur Mitte und die Figuren drehen sich sichtbar mit; runde Höhlen bleiben „unten“. Dealer (2.13m): kein Geld, bezahlt wird mit Leben, einer anderen Waffe oder einer geopferten Einheit. Bundle-Grenze `dist` 135 MiB |
| 2026-12-01 | **Alle Besucher kann man töten.** Sie wirken am Ende der Runde; wer vorher getötet wird, tut nichts, dafür bleibt eine zufällige Kiste (Waffe, Heilung usw.) als „Grabstein“ (umgesetzt: Ereignisfassung 10). **Günther und Cookie sind Götter und unsterblich:** sie kommen und gehen nach eigenem Ratschluss, manchmal kommt keiner, manchmal einer von beiden dreimal für 2 min, oder ganz anders (umgesetzt: Günther- und Cookie-Fassung 5, Götter-Launen, EndSSOT 2.13o) |
| 2026-11-28 | Kartengröße: Spielerzahl gibt den Bereich (2 klein–mittel, 3 mittel–groß, 4 groß, 5 groß–riesig, 6 riesig), Zufall −25 % bis +50 % (ersetzt −30 %/+80 %). Agent: gilt für „Größe: automatisch“ (Vorgabe und „Spielen“), eine ausdrücklich gewählte Größe bleibt fest |
| 2026-11-24 | Zugtempo (Agent nach EndSSOT 2.8, vom Auftraggeber bestätigt: „make it as you think“): Zugpause 3 → 1,5 s (ändert die Entscheidung vom 13.10.), Schusswiederholung online 2 → 1,5 s, Rückzugsfrist 5 → 3 s (Zugregelfassung 3). Gemessen: Warten je Zug 8 → 4,5 s |
| 2026-11-23 | Registrierung mit E-Mail (eindeutige Namen und Adressen, Anmeldung mit Name oder E-Mail); Web-Zugang mit schwächerem Hash (PBKDF2, 20 000 Runden) statt bezahltem Cloudflare-Tarif |
| 2026-12-18 | **P1-3 Origin-Policy:** Default bleibt startbar — Warnung (Log + `healthz`-Feld) bei offener Origin-Policy plus Non-Loopback-Bind; harte Verweigerung des Starts nur mit `PA_ORIGIN_STRENG=1` ohne Liste. `Dockerfile`/`compose` bleiben startbar, Strenge-Env im Example nur als Kommentar (Rev.-2-Plan, Entscheidungspunkt 2) |
| 2026-12-18 | **P1-2 `sitzungenAufraeumen`:** verdrahten — Periodik alle 60 min in `GameServer` (Env `PA_SESSION_SWEEP_MIN`, `0` = aus), Log-Ereignis mit `entfernt: N`, flacher Test, Intervall in `docs/betrieb.md` (Rev.-2-Plan) |
| 2026-12-18 | **P3-1 Repo-Gewicht:** Phase A jetzt (generierte Reports `docs/waffenbalance-*/**` raus aus Git — bleiben lokal liegen, `.gitattributes` für künftige Schwergewichte) + Phase B (History-Rewrite/LFS) **nur als Runbook**; Ausführung des Rewrites bleibt beim Auftraggeber (Rev.-2-Plan, Entscheidungspunkt 3) |
| 2026-12-18 | **P3-3a `scripts/auslagern/lauf.mjs`:** löschen — nirgends referenziert, Auto-Commit mit hartcodierter Attribution (Rev.-2-Plan, Entscheidungspunkt 4) |
| 2026-12-18 | **P3-2 LICENSE:** ISC eintragen mit Rechteinhaber **„kAInplanmusic, 2026“** (Commit-Signatur), danach README-Lizenzabschnitt, `CREDITS.md`-Verweis, GitHub-Erkennung prüfen (Rev.-2-Plan) |
| 2026-12-18 | **Bildbudget:** Neues Bildmaterial (Figuren, Geländetexturen, Teilsprites für 2.10) **darf** aus dem freigegebenen +10-€-Budget erzeugt werden; danach Sichtabnahme durch den Auftraggeber. Ersetzt die offene Frage aus Abschnitt 9 |
| 2026-12-19 | **TODO 4.8 Teilstand:** Emotionsblätter der 8-Bit-Fraktion (9/9 mit `identitaet.grundlage: 'sichtpruefung'`), Luchs-Emotionszellen und die zwei gesperrten Walk-Zellen waren bereits erledigt (Tests grün); `pixel/00_nullpointer-exception` jetzt **nur mit Tod-Rolle** (Manifest `identitaet.rollen`: alles `false` außer `tod: true`, Gehzyklus aus — fällt bis zur B1-Neuerzeugung auf Seitenbild mit prozeduraler Animation zurück). Offen in 4.8: Glättung je Fraktion; B1-Neuerzeugung der pixel-Walk-/Aktionsblätter (Bildschlüssel im Agenten-Lauf abwesend, Erzeugung daher nicht möglich — kein Schlüssel im Repo oder Chat) |
| 2026-12-19 | **2.13 rest: Ölteppich + Lawinenschnee (Ereignisfassung 18):** Stoff `oel` (Kennung 126, Ans Ende des Katalogs) als brennbare Wasserschicht — `oelVerteilen` legt ihn beim U-Boot-Auftauchen, Hitze entzündet, Unterwasser löscht nicht, Ausbrand wird zu Asche; die Lawine deckt mit `schneeVonLawine` den festen Boden der Trefferstellen zu (nur oberste Schicht). Katalog-Test 127 Stoffe, `EREIGNISSE_STANDARD` = 18; Tests `oelteppich` + `lawine-schnee` |
| 2026-12-20 | **B1-Pilot erprobt:** `bilder-b1-pilot.yml` erstmals ausgelöst (Run 50664577669) — Setup, Python und Pillow laufen, der Erzeugungs-Schritt endet sofort ohne Artefakt: das vom Workflow gelesene Secret **`TOGETHERAI_TOKEN` fehlte** (damals kein passender Name eingetragen; `tog.py` liest die Env `TOGETHER_API_KEY`, die der Workflow aus dem Secret durchreicht — der Name des Secrets und der Env-Variable dürfen verschieden sein). `tog.py` meldet bei leerer Env „nicht gesetzt“ und liefert `ERR …`, wodurch der Lauf ohne Bilder grün endet — Log- und Artefakt-Downloads sind aus der Sandbox wegen gesperrter Blob-Adressen nicht lesbar, der Befund folgt aus dem leeren Ergebnis und den 0 s des Schritts. **Erledigt:** Secret liegt jetzt als `TOGETHERAI_TOKEN` (Bildbudget +10 € ist freigegeben, Entscheidung 2026-12-18); der Workflow wurde auf den Namen umgestellt — das Artefakt `b1-pilot` (Rohbilder, 8-Bit-Fassungen, Kontaktbogen) geht an die Sichtfreigabe |
| 2026-12-21 | **2.1-Vorabnahme (Auftraggeber):** Die Live-Preview wurde gesichtet — „passt erstmal“. Vorläufige Annahme der Optik; die vollständige Abnahme aus Abschnitt 8 (Spieltest mit Menschen, Klänge, Einzelpunkte) bleibt offen. **Owner-Settings:** Allow-all für Actions und Required Check „Lint, Tests & Build“ für `main` waren laut Aussage am 2026-12-18 eingestellt — die API-Prüfung bleibt für den Agenten gesperrt (403 „not accessible by integration“). **B1 Neulauf (Run 50760827385):** wieder ohne Artefakt — Ursache später geklärt: der Schlüssel lag unter dem Namen **`TOGETHERAI_TOKEN`**, der Workflow fragte aber `secrets.TOGETHER_API_KEY` (Secrets sind nur über den exakten Namen sichtbar); der Pilot-Workflow bekommt deshalb einen fail-fast-Guard (Schritt „Schlüssel prüfen“: rote Annotation und Job-Ausfall, wenn die Env leer ist) und liest das Secret `TOGETHERAI_TOKEN` — ein leerer Lauf endet nicht mehr grün |
| 2026-12-28 | **Release 0.100.1 „Baalbek“:** Version und Codename stehen in `package.json`; der Agent darf den Tag `v0.100.1` setzen. Intro-Video (nur beim ersten Besuch, überspringbar) und die gemalten Grabsteine sind eingebunden und gelten nicht mehr als reine Referenz (N-34). Fehlende Figurenbilder: Der Lauf auf Vast brachte nichts (`docs/betrieb-INSTANZ.md` Abschnitt 11); am selben Tag über Runware (FLUX.1-Kontext-dev) erzeugt, rund 0,59 $ aus vorhandenem Guthaben. Danach auf „Versuch den Rest zu generieren“: 29 weitere Posen, insgesamt rund 1,12 $. |
| 2026-12-29 | **Release 0.100.2 „Baalbek“:** Auftraggeber sagt „Ja klar“ zu einer Fassung mit den neuen Bildern (Hilferuf und Siegerposen für alle 81 Figuren, Gangbilder für die letzten 19; CometAPI, zusammen rund 6 $ aus vorhandenem Guthaben). Der Tag `v0.100.2` entsteht über `.github/releases.txt`. |

## 8. Abnahmen durch den Auftraggeber (maschinell nicht möglich)

Spieltest mit Menschen (QV-4: Wasserlauf, Sturzflut/Dammbruch, Treibsand, Treiben, Strömung, Lesbarkeit der Hinweise, Windpfeil) · Sicht: Figuren
(Randlicht, Hocke, 8-Bit-pixel, Angst, Tod-Epilog-Sprüche), Waffenoptik im Flug und im Nahkampf (N-09, N-10, N-14,
N-15, GP-8), Wetter und Hagel, Kameraeffekte, Spielgefühl (Trefferstopp, gestaffelte Schadenszahlen, Kill-Kamera, Kettenzähler), Mine und Fass (MINEN-1/2), Biomobjekte (Druckkessel, Giftblüte, Sporenbovist, Runenstein), Kartenportal (Ring, Sprung), Einstieg der ersten Partie (Texte, Lage), Grabstein, Seil am Touch-Gerät, Menü `kolossal`
am Telefon, Biome 15–20, später jedes Ereignis und jeder Besucher aus 2.13 (Bild, Häufigkeit, Spaß) · Hören: alle Klänge (K4, AUDIO-2, QA-2), Funkenkugel, Mine, Hagel, Titellied.

## 9. Fragen an den Auftraggeber

| Frage | Warum |
|---|---|
| Rückmeldung zu Portal Stufe 1 (2.7) | Stufe 2 wartet darauf |

## 10. Branches

Ziel: nur `main`. **Stand 2026-12-18:** Alle zehn verbliebenen `integration/*`-Branches wurden einzeln auf
Patch-Äquivalenz zu `origin/main` geprüft (`git cherry` markierte alle Commits mit `-`), die vollständigen Unit-Tests
und `check:docs` liefen erfolgreich; danach wurden die Remote-Branches und der temporäre lokale Integrationsbranch
gelöscht. Es gibt keine Integrationsänderungen mehr nachzuziehen. Andere Branches, die nicht zu diesem Integrationssatz
gehören, werden dadurch nicht berührt. Löschen allgemein über den Workflow **„Branches aufräumen“**
(`.github/workflows/branch-aufraeumen.yml`; Listen `.github/branch-loeschliste.txt` für vollständig enthaltene,
`.github/branch-verworfen.txt` für geprüfte, überholte), weil das direkte Löschen per `git push --delete` aus der
Agentenumgebung abbricht.

| Branch | Befund |
|---|---|
| `integration/bundle-grenze` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/einsturz-last` | Gelöscht; Commits patch-äquivalent zu `main` |
| `integration/eis-glaette` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/ereignis-messung` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/fall-boden` | Gelöscht; Commits patch-äquivalent zu `main` |
| `integration/holz-bricht` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/metall-hitzewaffen` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/objekte-sacken` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/schwerkraft-schwach` | Gelöscht; Commit patch-äquivalent zu `main` |
| `integration/spez-schwerkraft` | Gelöscht; Commit patch-äquivalent zu `main` |
| `claude/e2e-await-timeout` | Überholt: Home-Bypass (`tests/e2e/helfer/test-basis.mjs`), `await startMatch` (`messlauf.js`), Dezimalkomma (`kartenWahl.js`), Fraktionsanzeige und Texturendung (`main.js`) stehen in `main` |
| `claude/regelkontrolle-skript` | Übernommen: `scripts/regel-kontrolle.mjs`, `npm run balance:regelkontrolle` |
| `claude/repo-aufraeumen-reddit` | Übernommen: `docs/werbung/reddit-post.md`; Probe-Workflow `bildvergleich-probe.yml` entfernt |
| `experiment/boden-hell` | Verworfen: Auftraggeber wählte am 2026-11-27 den Mittelweg (in `main`) |
| `claude/qv6-*`, `claude/wasserlauf-ausbau`, `claude/balance-rollen-2026-11-18`, `integration/splitter`, `integration/menue-einfach`, `paket/startfairness` | Inhalt gleichwertig in `main` (rebasiert gemergt) |
| `claude/opt-motor` (2ab2890), `copilot/endssot-kartengroesse-default` (35cabb9, PR 41) | Geprüft 2026-12-26: Inhalt in `main` (PR 62 bzw. PR 54); steht in `branch-verworfen.txt`. **Offen (Auftraggeber):** Workflow „Branches aufräumen“ mit `verworfene: true`, `dry_run: false` starten |
| `origin/pr/33`, `origin/pr/34` | Veraltete PR-Refs; die Inhalte sind laut vorherigem Branch-Review bereits in `main`, kein erneuter Merge |

Falls nach dem Lauf noch ein Branch übrig ist: `git fetch --prune`, dann für ihn `git cherry origin/main origin/<branch>`;
Zeilen mit `+` sind Änderungen, die in `main` fehlen. Jede einzeln prüfen (steht sie in anderer Form schon in `main`?),
übernehmen oder hier als verworfen mit Grund eintragen, danach den Branch in `branch-verworfen.txt` eintragen und den
Workflow mit `verworfene: true`, `dry_run: false` starten.

## 11. Offene Punkte aus Einzelaufträgen — zentraler Status

Die fachlichen Aufträge bleiben als **Spezifikationen und Abnahmekriterien** erhalten; ihr Status und jede daraus
resultierende Arbeit wird ausschließlich hier geführt. Die folgenden Punkte ergänzen bzw. präzisieren die Abschnitte
oben, sie sind keine zweite Aufgabenliste.

| Spezifikation | Offener Rest / Status | Verknüpfte Aufgabe |
|---|---|---|
| [`auftraege/schwerkraft-rund.md`](auftraege/schwerkraft-rund.md) | Sichtabnahme am Gerät (alles andere steht seit Biomregel-Fassung 24, 2026-12-26). | 2.12a |
| [`auftraege/portal.md`](auftraege/portal.md) | Stufe 2 (andere Figur beamen, zwei Portalenden, Portal an einer Kiste, eigener Klang) bleibt bis zur Rückmeldung/Abnahme von Stufe 1 zurückgestellt. | 2.7, 8, 9 |
| [`auftraege/kamera.md`](auftraege/kamera.md) | Beben, Knapp-vorbei-Zoom, Wasser-Sturz, Kettenzähler und Menü am Gerät abnehmen. Zeitlupe C3 ist ausdrücklich nicht gebaut und bleibt ein eigener Vorschlag, kein zugesagter Auftrag. | 8 |
| [`auftraege/seil.md`](auftraege/seil.md) | Optional die angenommenen Werte an einer echten Worms-Armageddon-Installation durch Einzelbildmessung belegen; Fassung 2/3 nicht nachträglich ändern. | 8 |
| [`auftraege/look4-innenraeume.md`](auftraege/look4-innenraeume.md) | Status vor einer Fortsetzung gegen `main` neu prüfen. Der letzte dokumentierte Stand (2026-10-25) sagt: `etagen` ist nur Werkzeug-/Testkarte, Startplätze können kollidieren; Etagen/Treppen erst nach Abnahme der Ruinenstufe. | 2.3 |
| [`auftraege/bildagenten-2026-11-09.md`](auftraege/bildagenten-2026-11-09.md) | Bildpakete B1–B6 (Pixel-Fraktion, Comic-Texturen, Stillbilder, Hocke/Zustandsblätter, Waffenanimationen, Geschosszellen) sind nur dann noch offen, wenn sie nicht bereits umgesetzt und abgenommen wurden; Iststand anhand der Abnahmeberichte prüfen. Keine Bildkosten schätzen oder bezahlte Erzeugung ohne Freigabe. | 4.4, 4.8, 8, 9 |
| [`auftraege/minen-faesser.md`](auftraege/minen-faesser.md) | Der Auftrag ist älter als die Bodenobjektfassungen 4–13; seine alten offenen Punkte nicht ungeprüft wieder aufnehmen. Maßgeblich sind die aktuellen Restpunkte in 2.12f/2.12h. | 2.12f, 2.12h |
