# Spezifikation: Schwerkraft zur Kartenmitte und schwache Schwerkraft (EndSSOT 2.12a)

Stand 2026-12-01. Grundlage: Entscheidung des Auftraggebers vom 2026-11-28 (`docs/SSOT.md`, Teil D): „Runde Karten:
Schwerkraft zur Kartenmitte; Schwebekarten: keine oder schwache Atmosphäre.“ Diese Datei beschreibt, was gebaut wird, in
welcher Reihenfolge, mit welchen Fassungsmarken und Prüfungen. Sie ändert keinen Code.

## 1. Ziel

| Kartenart | Modus | Wirkung im Spiel |
|---|---|---|
| Runde Karten (Planet, runde Höhle, schwebende Insel in 1:1; `rund: true` aus `terrainRund.js`/`terrainPlanet.js`) | `mitte` | Schwerkraft zeigt überall zum Kartenmittelpunkt; Figuren stehen „auf“ dem Planeten, Geschosse fliegen um ihn herum |
| Schwebekarten (Sonderbiome `schwebinseln`, `surreal`, `kosmos`) | `schwach` | Schwerkraft nach unten, aber nur 0,1 bis 0,3 der normalen (Seed); Sprünge und Rückstoß tragen weit, Geschosse fliegen fast gerade |
| Alle anderen | `unten` | wie heute |

Die Kamera dreht nicht (Entscheidung 2026-11-28).

## 2. Heutiger Stand im Code

- Schwerkraft ist überall ein **Betrag nach unten** (+y):
  - Geschosse: `src/shared/ballistics.js` (`schrittGeschoss`: `vy += gravity * gravityScale`), Motor in
    `src/engine/systems/projectileSystem.js`, Vorschau im Client (`src/client/shotPrediction.js`), Zielhilfe
    `src/engine/physics/ballistics.js`.
  - Figuren: `src/engine/systems/characterSystem.js` (`vy += gravity`, im Wasser ein Viertel), Gehen
    `src/engine/systems/bewegungSystem.js`, Bodenfindung `match.surfaceYAt(x)` / `bodenNahe(x, y)` (immer senkrecht).
  - Weitere Nutzer: Physik der Objekte (`physicsSystem.js`), Seil (`seil.js`), Kistenwurf, Feuerwesen, Trümmer
    (`zerstoerung.js`), Geschütze (`turret.js`), Erreichbarkeit (`src/shared/erreichbarkeit.js`, `reichweite.js`).
- Ein Faktor je Biom existiert schon (Biomregel-Fassung, `BIOM_SCHWERKRAFT` in `src/shared/config/biomregeln.js`):
  Kosmos 0,6, Schwebinseln 0,75, Planeten 0,85, Surreal 0,7–1,3 je Runde. `match.schwerkraft` liefert ihn.

## 3. Reihenfolge (je Schritt ein eigenes Paket mit eigener Fassung)

### Schritt A: schwache Schwerkraft (klein, sofort machbar)

- **Neue Biomregel-Fassung** (`BIOMREGELN_*` in `biomregeln.js`): `BIOM_SCHWERKRAFT` bekommt für `schwebinseln`, `kosmos`
  und `surreal` eine Spanne **0,1–0,3** (aus `mische(seed, 1)`, je Partie fest; Surreal bleibt je Runde wechselnd, aber in
  0,1–0,3). Untergrenze 0,1, damit nichts endlos davonfliegt.
- Keine Änderung an Physik oder Geschossen nötig (der Faktor wirkt dort schon).
- **Prüfen:** Erreichbarkeit (`check:erreichbarkeit` mit `schwerkraftHoechstwert`), Fallschaden (`config/fallschaden.js`:
  bei geringer Schwerkraft fallen Figuren langsamer, Schaden prüfen), Bot-Messung (Partiedauer, Treffer je Schuss) auf
  den drei Biomen, Sichtabnahme.
- Aufwand: klein. Risiko: Geschosse verlassen öfter die Karte (Rand prüfen).

### Schritt B: Geschosse zur Mitte (mittel)

- **Schwerkraft als Vektor** `g(x, y)`: neue reine Funktion `schwerkraftVektor(modus, x, y, karte)` in
  `src/shared/ballistics.js`; `unten` liefert `(0, g)` (bitgleich), `mitte` liefert `g · (m − p) / |m − p|` mit
  Kartenmitte `m`, innerhalb eines Kernradius linear abnehmend (keine Division durch 0).
- `schrittGeschoss` nimmt den Vektor statt des Betrags (`vx += gx·s`, `vy += gy·s`); alle Aufrufer übergeben ihn.
  Die Vorschau im Client nutzt dieselbe Funktion (eine Quelle).
- **Neue Waffenfassung** oder Bewegungsfassung als Marke (AGENTS.md §2); ältere Partien rufen weiter mit `unten`.
- Determinismus: nur `+ − · /` und `Math.sqrt` (in IEEE 754 exakt gerundet, auf allen Plattformen gleich); **keine
  neuen `Math.sin/cos/atan2` im Schritt** (deren Ergebnisse sind nicht garantiert plattformgleich).
- **Prüfen:** Unit-Tests (Kreisbahn um die Mitte, Bitgleichheit `unten`), Replay-Hash, Bot-Messung auf Planetenkarten.

### Schritt C: Figuren stehen auf dem Planeten (groß)

- „Oben“ einer Figur ist `−g(x, y)`. Bodenfindung **radial**: neue Abfrage `bodenEntlang(x, y, richtung)` (sucht entlang
  `g` statt senkrecht); `surfaceYAt` bleibt für `unten`.
- Charakterphysik (`characterSystem.js`): Fallen entlang `g`, Stehen, wenn in Richtung `g` Boden ist; Gehen entlang der
  Tangente (senkrecht zu `g`), Sprung entlang `−g` plus Seitenanteil.
- Zielwinkel **relativ zur Oberfläche** (0° = waagrecht zur Tangente), in der Anzeige gedreht.
- Startplätze (`karteStart.js`), Kisten, Minen, Fässer, Geschütze, Seil: alle „auf dem Boden“-Stellen radial.
- Client: Figur und Gegenstände um den Winkel von `−g` gedreht zeichnen (`renderer.js`, `figuren*.js`); die Kamera dreht
  nicht.
- **Neue Bewegungsfassung** (`config/bewegung.js`). Erst Planetenkarten, danach runde Höhle und schwebende Insel.
- **Prüfen:** neue Unit-Tests je System, Erreichbarkeit mit radialer Bodenfindung, alle Browser-Specs mit runden Karten,
  Sichtabnahme am Gerät.

### Schritt D: Messen und Feinschliff

Bot-Messung über 48 Seeds je Modus (Partiedauer, Schaden, Siegverteilung, Geschosse außerhalb), Fallschaden, Seil.

**Gemessen (2026-12-19, 48 Seeds je Modus, Kit 4, runder Planet, `node scripts/bot-radial.mjs --modus=20|21`):**
Fassung 21 gegen Fassung 20 — Partiedauer Median 4,9 → 4,8 min (P90 11,3 → 9,9, Max 15,5 gleich),
Runden-Median 12 → 11, Schaden je Partie 279,0 → 278,3, Trefferquote 0,33 → 0,34, Schüsse je Partie
27,4 → 26,2, Siegverteilung 24/24 → 25/23, keine offenen und keine unentschiedenen Partien, Geschosse
am Kartenrand 0 in beiden Modi, Fallschaden 2 Ereignisse (3,9 Schaden) in beiden, Seil 0 (der Bot
bedient kein Seil — der Zähler steht als Beleg). Keine Verschlechterung durch die fünf Radialposten.

**Fassung 24 (2026-12-26, Standard):** schaltet Fassung 21 ein und zieht alles zur Mitte, was danach noch nach unten fiel:
Abwürfe, Kisten, Geschütze, Minen und Fässer nach einem Krater, abgetrennte Geländestücke (`src/engine/planetBoden.js`,
Test `tests/planet-boden.test.js`). Geschütze und geworfene Minen liegen jetzt neben der Figur (Fassung 21 deutete die
x-Stelle als Punkt am Kartenrand). Gemessen (48 Seeds je Fassung, `--modus=23|24`): Dauer Median 2,6 → 2,6 min
(P90 7,2 → 8,9, Max 21,2 → 18,5), Schaden je Partie 285,9 → 287,0, Schüsse 18,4 → 20,5, Trefferquote 0,48 → 0,43,
Siege 21/27 → 21/27, keine offene Partie.
Sichtabnahme am Gerät steht noch.

## 4. Entschieden (Auftraggeber, 2026-12-01)

1. Schwebekarten: **0,1–0,3** der normalen Schwerkraft.
2. Figuren drehen sich auf dem Planeten **sichtbar mit** (Kopf nach außen).
3. Anziehung zur Mitte **nur auf Planeten** (und schwebender Insel); runde Höhlen bleiben `unten`.

**Schritt A steht** (Biomregel-Fassung 11, 2026-12-01): Faktor 0,1–0,3 für Schwebinseln, Kosmos (je Partie) und Surreal
(je Runde), wirkt auf Geschosse und Figuren. Bot-Messung (10 Seeds je Biom): Partiedauer Schwebinseln 6,71 → 7,52 min,
Kosmos 6,52 → 7,01 min, Schaden gleich, keine offene Partie. Test `tests/biomregeln-schwach.test.js`.

**Schritt B steht** (Biomregel-Fassung 12, 2026-12-01): Geschosse zum Schwerpunkt der Startkarte, Kern 8 % der kürzeren
Kartenseite; Bot-Messung auf `planet_stein`: Partiedauer 4,2 → 9,3 min, Schaden 321 → 408. Test `tests/schwerkraft-mitte.test.js`.

**Schritt C1 steht** (Biomregel-Fassung 13, 2026-12-01): Fallen, Landen, Stehen und Springen entlang der Schwerkraft zur
Mitte (`src/engine/planetFigur.js`). Bot-Messung (runder Planet): Partiedauer 5,4 → 8,1 min. **C2 steht:** Gehen entlang der Oberfläche (auch
Online-Laufvorhersage). **C4 steht:** Figuren drehen sich im Bild mit (Kopf nach außen, lokal und online, nur Anzeige). **C3 steht** (Biomregel-Fassung 14): Zielwinkel relativ zur Oberfläche (Anzeige und Eingabe im Bild der Figur, zum Motor der Weltwinkel; Motor und Server nehmen auf Planeten den ganzen Kreis an). Bot-Messung (10 Seeds, runder Planet): Partiedauer 8,5 → 8,3 min, Schaden 263 → 279. **Kisten rundum** (Biomregel-Fassung 15): Rundenkisten, Minen, Fässer, Biomobjekte und Druckplatten liegen überall auf der Planetenoberfläche, im Bild gedreht. **Seil, Geschütze, geworfene Minen und Ereignis-Kisten radial** (Biomregel-Fassung 21, 2026-12-19): das Seil zieht zur Kartenmitte (`pendelSchritt(…, zentrum)` in `src/engine/seil.js`), Geschütze (`#deployTurret`), geworfene Minen und abgelegte Fässer (`wirf`/`setzeAn` mit `rundum2` in `src/engine/systems/bodenobjektSystem.js`) sowie die Kisten von Schrotti und Flugzeugabsturz (`kistenPunkt` in `src/engine/match.js`/`src/engine/tierKontext.js`) landen radial auf der Oberfläche; der Client zeichnet Geschütze gedreht (`planetDrehung` in `src/client/renderer.js`). Offen: Schritt D (Bot-Messung 48 Seeds, Sichtabnahme). Test `tests/planet-figur.test.js`, `tests/planet-rundum2.test.js`.

## 4a. Ursprüngliche Fragen

1. Schritt A: Ist 0,1–0,3 der normalen Schwerkraft für Schwebinseln, Kosmos und Surreal richtig (heute 0,75 / 0,6 / 0,7–1,3)?
2. Schritt C: Sollen sich die Figuren auf dem Planeten sichtbar mitdrehen (Kopf zeigt nach außen)? Vorschlag: ja.
3. Gilt `mitte` auch für runde Höhlen (Höhle als Hohlkugel: „unten“ wäre dann außen) oder nur für Planeten?
   Vorschlag: nur Planeten und schwebende Insel; runde Höhle bleibt `unten`.

## 5. Nicht Teil dieser Arbeit

Wind und Strömung als Vektor (bleiben waagrecht), Wasser auf runden Karten (Wasserfeld bleibt nach unten), Mahlstrom.
