# Biome 15 bis 20 spielbar (Geländefassung 7)

Stand 2026-10-30. Ab `config.gelaende` **7** (neuer Standard) sind alle 20 Biome der SSOT (`docs/biome-ssot.md`) im Spiel: 13 Sonderbiome,
`planet` (Art zieht der Seed) und die sechs neuen. Der Audit `docs/audits/terrain-spielgefuehl-2026-10-30.md` (Punkt 6) nannte sie
„nur Bilder, keine Spieldefinition“; das ist hiermit behoben. Optik-Abnahme durch den Auftraggeber steht aus (siehe „Nicht verifiziert“).

## Die Marke

| Fassung | Inhalt |
|---|---|
| 1 bis 6 | unverändert, Bit für Bit (Goldwerte in `tests/langsam/biome-fassung-7.test.js`, gemessen auf `main` vor der Änderung) |
| 7 | zusätzlich ziehen und wählen die sechs neuen Biome; die Ziehung läuft über 20 statt 14 Plätze |

Replays ohne Marke bleiben Fassung 1, mit Marke 1 bis 6 bleiben sie, was sie waren. Neue Aufzeichnungen tragen 7. Die Ziehung benutzt
weiter nur den Seed-Zweig „BIO“ (`config/gelaende.js`, `waehleSonderbiom`), kein `Math.random`. Die Verdrahtung (Replay-Kopf, Lobby,
Server, Persistenz, Client) war für `config.gelaende` schon vorhanden; die Marke 7 braucht dort keine Änderung.

## Die sechs Biome

Quelle: SSOT Abschnitte 15 bis 20 und Manifest (Deck, Kern, Adern, Fluid). Stoffe sind Katalogstoffe (`stoffe.js`, 126), nichts neu angelegt.

| SSOT | Kennung | Name | Kartenform / Himmel | Fluid (Abbildung) | Deck / Kern / Adern (Fassung-7-Rezept) | Kulisse |
|---|---|---|---|---|---|---|
| 15 | `schlackeschmiede` | Vulkanische Schlackeschmiede | `mountains`; terrassiert, steil, Kessel | Industriemagma als `lava` (Schaden) | Schlacke, Basalt / Basalt / Keramik, Bimsstein, Obsidian; Metallschienen als Plattenstreifen | `schlackeschmiede_*` |
| 16 | `kristallarchipel` | Kristallines Schwebearchipel | `islands`; inselig, Eis-Himmel | Eiswasser-Abgrund als `void` | Firnschnee, Klareis / Massivfels / Klareiskristall, Magnetgestein | `kristallarchipel_*` |
| 17 | `tempelstadt` | Bio-Alien-Tempelstadt | `spires`; terrassiert, Sporen | Bio-Säurewasser als `acid` (Schaden), Sumpfschlamm | Humus, Tempelstein / Tempelstein / Alienharz, Pilzmyzel, Organische Tragwurzeln, Metallplatten | `tempelstadt_*` |
| 18 | `tiefsee` | Abyssale Tiefsee | `flooded`; Wasseranteil hoch, Himmel `abyss` | Tiefseegraben als `deep_sea` | Tiefseeschlamm / Tiefseebasalt / korrodiertes Metall, Koralle, Leuchtkristall, Hydrothermalablagerungen | `tiefsee_*` |
| 19 | `dimensionsriss` | Dimensionsriss | `islands`; Bruchstellen, Plasma-Himmel | Zeit-Vortex als `void` | Instabiler Boden / Phasen-Fels / Zeitkristall, Glasfragmente, Metallfragmente, Stabilisatormaterial | `dimensionsriss_*` |
| 20 | `kristallwald` | Fantasywald (vormals Versteinerter Kristallwald; Kennung unverändert) | `hills`; Wald, Binnensee | Binnensee `shallow_lake`, Abgrund `void` | Moos, Versteinertes Holz / Versteinertes Holz / Kristalladern, Kristallblätter, Versteinerte Wurzeln, Leuchtpilzgewebe, Massivfels | `kristallwald_*` |

Physik und Zerstörung folgen den Stoffen: Härte, Haftung, Nachgiebigkeit und die Wirkung je Schadensart stehen in `stoffe.js` und
`docs/terrain-matrix.md` und gelten in allen Biomen gleich (SSOT, Leitregel 5). Die Biome bringen nur Zusammensetzung, Form und Optik mit.
Die Fluide sind Optik und Beschreibung; die Engine ertränkt in jedem Wasser gleich, `lava` und `acid` tragen eine Schadensangabe
(`config/water.js`).

## Der Weg eines Bioms ins Spiel

1. Definition: `src/shared/config/biome-fassung-7.js` (Himmel, Wasser, Landmarken, Ambiente, Boden, `form`, Rückfallrezept, Pflanzen); eingehängt in `NEUE_BIOME` (`biome-neu.js`), damit Kulisse (`SCENERY_BIOMES`), Pflanzen und Hilfe-Tabelle denselben Eintrag lesen.
2. Rezept mit Biom-Materialien: `config/stoff-rezepte-material.js` (`REZEPTE_MATERIAL`, gilt ab Fassung 5; `rezeptFuer` in `stoff-rezepte.js`). Das Rückfallrezept in `NEUE_BIOME` nutzt nur Basisstoffe (ein bestehender Test verlangt das für `NEUE_BIOME`).
3. Ziehung und Wahl: `SONDERBIOM_IDS_FASSUNG_7` in `biome-neu.js`; `waehleSonderbiom`, `normalisiereBiomWahl` in `gelaende.js` (`idsFuer`).
4. Karte: `terrainGen3.formeCharakter` lenkt die Achsen in die `form`-Bereiche; die Kartenart (Bauteilkarte) zieht der Seed wie bisher.
5. Kulisse: `config/backdrops-neu.js` (24 Bilder aus `assets/backdrops-neu`, Stimmungen hell, dunkel, Höhle, Ragnarök; Bodenfarbe aus dem Biom), Zuordnung in `client/sonderKulissen.js` (automatisch hell, dunkel, Höhle), URL über `kulissenUrls.js`.
6. Menü: Gruppe „Neue Biome 15 bis 20“ in der Biomauswahl (`main.js`, `fillBiomOptions`).

## Prüfung

- `tests/langsam/biome-fassung-7.test.js` (29 Tests): Marke, Ziehung (Fassung 6 zieht nie ein neues Biom und bleibt die alte), Definition und Manifest-Rezept je Biom, Spielbarkeit je Biom (Spawn erreichbar, Stoffkarte mit Biom-Materialien, Server gleich Client, zwei Läufe gleicher Zustands- und Stoffhash), Kulissen (Dateien vorhanden, Wahl nach Seed), 27 Goldfälle der Fassungen 1 bis 6 und drei Alt-Replays bit-identisch.
- `node scripts/check-biome.mjs` prüft die Biome jetzt je mit ihrer Fassung (neue mit 7); Optionen `--fassung=N`, `--pro=N`, `--nur=a,b`.
- Befund (nicht durch die Biome verursacht): Mit Fassung 6 und 7 (Bauteilkarten) unterschreiten einzelne Seeds die Kisten-Schwelle von 50 % zu Fuß erreichbar (Seeds 951031, 1080350, 1224883; sie fallen biomunabhängig an, auch bei `vulkan` und `pilzwald`). Der Lauf auf Fassung 3 verdeckte das bisher. `check:biome` meldet bei einem solchen Seed einen Fehler; die Ursache liegt im Generator, nicht in dieser Fassung.

## Offen (bewusst nicht gebaut: das System kennt es nicht)

- **Objekte und Trigger** der SSOT (Förderplattformen, Druckkessel, Dampfventile, Schmelzöfen, Myzelnetz, Wurzelherzen, Druckkammern, Portale, Zeitrisse, Stabilisatoren, Stammsturz, Kristallresonanz …) und die **Sonderwirkungen** (Überdruck, Netzwerkreaktion, Druckentlastung, Zeit-, Dimensions-, Lichtimpuls): hängen an BS-6 (Objekt-/Trigger-System) und BS-7 (Medien) in `MASTERDOTO.md`. Die Biome unterscheiden sich vorerst durch Form, Stoffe, Himmel, Fluid und Kulisse.
- **Biom-Objekte-Sheets** (`assets/biom-objekte`, 15 bis 20): isometrische Pixel-Art, das Spiel ist eine Seitenansicht; nicht eingebunden, braucht Neuzeichnung in Seitenansicht.
- Besondere Feuer-/Lavaregeln gibt es nur im Biom `vulkan` (`feuerSystem.js`); die Schlackeschmiede nutzt sie nicht.
- Die neuen Kulissen stehen nicht im Kulissenmenü der Spieloptionen (es liest nur `BACKDROP_BIOMES`); automatisch gewählt werden hell, dunkel und Höhle. Ragnarök ist im Katalog, aber nicht in der automatischen Wahl (wie bei den klassischen Stimmungen).
- Keine biomspezifische Klangkulisse (Audit Abschnitt 6, K2); keine Hörprobe.
- Die Dateien `kerkergewoelbe.webp`, `risszone.webp`, `wurzeln.webp` (Stoff-Texturen) sind im Arbeitsbaum geändert und wurden hier nicht angefasst. Der Test „Jeder zugeordnete Stoff existiert, jede Textur hat ihre kleine Datei“ schlägt wegen der Größe von `kerkergewoelbe.webp` fehl, auch ohne die Änderungen dieser Fassung (Basislauf vor der Arbeit: 2122 von 2123 grün).
- Folge der Marke: Neue Matches ohne ausdrückliche Marke (Fassung 7) ziehen für denselben Seed ein anderes Sonderbiom als unter Fassung 6, weil die Ziehung über 20 statt 14 Plätze läuft. Das ist gewollt (neue Marke wird Standard); Replays mit Marke bleiben davon unberührt.

## Fantasywald und Biom-Grading (2026-11-11, reine Client-Optik)

Auf Wunsch des Auftraggebers heißt Biom 20 jetzt **Fantasywald** (verzauberter Leuchtwald: bemooste dunkle Stämme, violett-türkise Leuchtpilze und Glühpflanzen, Feenlichter, Riesenfarn, leichter Nebel). Die Kennung `kristallwald` bleibt: Sie steckt in Biomliste, Stoffrezept und Replays, ein Austausch änderte die Ziehung alter Karten (Versionsmarke nötig, AGENTS.md §2). Geändert sind nur Darstellungsdaten: Name und Beschreibung, Himmel-/Landmarken-/Ambiente-Listen, Bodenfarben, Pflanzenarten (ohne `kristall`), Kulissen (`forest/fantasy_glade`, `kristallwald/dunkel`, `kristallwald/hoehle`; Tagbild blau nicht mehr in der Wahl), Panoramen ohne Zuordnung. Form, Wasser, Stoffe, Zerstörung und Gefahren sind unverändert; ein „Fantasy-Stoffrezept“ (z. B. Moos/Erde statt versteinertem Holz) wäre eine Engine-Änderung und braucht eine Gelände-Fassung. Die alten Dateien (`kristallwald_*.webp`, Rezepte) bleiben.

`src/client/biomGrading.js` färbt die Biome 15 bis 20 nach (Maske, Hash und Zufall der Engine unberührt): Lavaadern (15), eisige Facetten (16), Sandstein mit Zierfries (17, 40 px, siehe unten), kaltes Blau mit Leuchtpunkten (18), Fantasywald-Grün mit Leuchtflecken (20) und biomeigene Höhlenfüllung statt Schwarz. Prüfung: `tests/biom-grading.test.js`; Sichtprüfung per Kontaktbogen, nicht automatisch.

## Restmängel der Biome 15 bis 20 (2026-11-11, reine Client-Optik)

Sichtprüfung der Kontaktbögen `/tmp/biome-restmaengel-vorher*.jpg` gegen `-nachher*.jpg` (4704 × 1764, Seeds 11 und 23) und Nahaufnahmen; Prüfung der Daten in `tests/biome-restmaengel.test.js`. Engine, Maske, Hash und RNG bleiben unberührt (AGENTS.md §2).

| Nr. | Befund | Ursache / Maßnahme |
|---|---|---|
| 15 | Schwarzer Streifen oben | Ursache gefunden: Die Quellbilder (1536 × 672) von Schlackeschmiede (hell, dunkel, Höhlenblick) hatten oben und unten 46 bis 80 px reines Schwarz (Erzeugungsrand); dasselbe 36 bis 69 px bei Dimensionsriss/Fantasywald/Tiefsee/Tempelstadt in einzelnen Stimmungen. Neun Dateien in `assets/backdrops-neu/` auf den Bildinhalt zugeschnitten (3 px Sicherheitsrand, WebP Qualität 92). |
| 16 | Facetten wie Gitter | `voronoiFacetten` (`biomGrading.js`): Voronoi-Zellen mit zufälligen Stützpunkten, weich verzerrte Fugen, Neigung je Zelle; kein Dreiecksraster mehr. |
| 17 | Zierfries klein und selten | Fries 40 px hoch (vorher 25) in etwa drei von vier Bändern (vorher etwa jedem zweiten und nur in wenigen Karten sichtbar), Goldkanten, Zickzack mit je Band wechselnder Breite und Phase. |
| 20 | Eigene Deko fehlt | `fantasywaldDeko.js`: Nebelbänke (hinter dem Gelände), Feenlichter (additive Glühpunkte über dem Boden, unter den Figuren), dazu Pflanzenarten `riesenfarn` und `leuchtpilz` (`pflanzenNeu.js`). Bewuchs gilt nach Geländebiom, auch auf der Lichtung `forest/fantasy_glade`. Reduced Motion: Nebel und Lichter stehen still; Grafikstufe < 1 lässt einen festen Teil der Lichter weg. |
| 18 | Seegras kann Figuren überdecken | Das Seegras liegt in der Geländeebene und damit nach der Zeichenreihenfolge (`Renderer.render`: Gelände, dann Figuren) HINTER jeder Figur; eine Überdeckung ist technisch ausgeschlossen. Trotzdem war es bis 46 px hoch und leuchtete stark, die Figur verschwand optisch darin. Jetzt höchstens 20 px (`SEEGRAS_MAX`, = 2 × `PLAYER_HALF_HEIGHT`). |
| 6 | Schmetterlingsrisse | Gespiegelt gekachelte Stofftexturen (`stoffOptik.probe`): je Achse zwei Lagen (unverschoben, um 256 px versetzt und transponiert), Wechsel mit welliger Grenze bei 128 ± 24 px Achsenabstand, eine Probe je Pixel (kein Ghosting). `beton.jpg` ist an den Kanten abgeglichen (Kantenverhältnis 2,23 auf 0,29) und braucht kein Spiegeln mehr. Keramik, Metall, Glas, Kristall bleiben gespiegelt gekachelt, zeigen die Achse aber nicht mehr. |

Offen: Die Schnitte zwischen den Lagen sind in Keramik und Metall als kleine Brüche in Rissen und Platten sichtbar (plausibel als Bruchkanten, aber kein nahtloses Bild); der saubere Weg bleiben neu erzeugte, nahtlose Texturen (Together, Größen- und Nahttests einhalten). Nicht ausgeführt, weil die Client-Maßnahme für die geforderte Wirkung reichte.
