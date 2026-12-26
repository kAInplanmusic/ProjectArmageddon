# ProjectArmageddon

Ein rundenbasiertes Artillerie-Spiel für den Browser. Zwei oder mehr Teams stehen auf einer zerstörbaren Karte und
schießen abwechselnd aufeinander. Jeder Schuss reißt Gelände weg, und was weg ist, bleibt weg. Wind, Wasser,
Kisten, Minen und Fässer sorgen dafür, dass keine Runde wie die andere läuft. Gespielt wird am Handy, am Tablet oder
am Rechner, online gegeneinander.

**Im Browser:** <https://www.projectarmageddon.de> (Anmeldung nötig; ein Spielserver muss laufen).

## Auf einen Blick

| | |
|---|---|
| **Spielart** | Rundenbasiert, 2D, ein Zug je Team, Zugzeit begrenzt |
| **Geräte** | Handy und iPad zuerst (Touch-Bedienung), Tastatur und Maus ebenso; nur Querformat |
| **Mehrspieler** | Nur online über einen Server (Lobby-ID teilen, beitreten). Es gibt keine Computergegner und kein Spiel ohne Server: Jedes Team spielt ein Mensch |
| **Welten** | 20 Biome, darunter Vulkan, Kristallhöhlen, Dschungel, Eiswüste, Korallenriff, Asteroidenfeld, Planet und Tiefsee. Manche ändern die Regeln: Strömung, geringe Schwerkraft, fließendes oder giftiges Wasser |
| **Karten** | Jede Karte entsteht aus einer Zahl (Seed): Inseln, Höhlen, Schluchten, Ruinen, runde Planeten. Größen von „klein“ bis „kolossal“, mehrere Formate (quer, 1:1, breit) |
| **Fraktionen** | 9 Fraktionen mit je 9 Figuren (81 Figuren) |
| **Waffen** | 150 Waffen. Jede Figur startet mit 5 festen Waffen ohne Munitionsgrenze, Seil und Gleitschirm und einer eigenen Spezialwaffe. 11 Waffen sind legendär, jede Fraktion hat eine. Weitere Waffen kommen aus Kisten |
| **Besonderes** | Elemente wirken aufeinander (Feuer, Eis, Gift, Lava, Wasser), aufstellbare Geschütze, ein Kartenportal, Günther und Cookie als Störenfriede, Mahlstrom zum Partieende |

## Klassen

| Klasse | Stärken | Schwächen |
|---|---|---|
| **Nahkampf** | Hält am meisten aus, springt am höchsten | Trifft schwächer |
| **Fernkampf** | Überall in der Mitte | Keine besondere Stärke |
| **Okkultist** | Trifft am härtesten, schießt am weitesten | Wenig Leben, springt am niedrigsten |

In den Testpartien gewinnen alle drei etwa gleich oft (`docs/balance-nahkampf-2026-12-26.md`).

## Auf dem eigenen Rechner starten

```bash
npm install
npm run server     # Spielserver auf Port 3000
npm run dev        # Spiel unter http://127.0.0.1:5173
```

Im Menü unter **Server** `http://127.0.0.1:3000` eintragen. Der erste Spieler erstellt die Lobby, die anderen treten mit
der angezeigten Lobby-ID bei. Ohne Serveradresse startet nur der Entwicklungsmodus eine Partie; er dient zum Ausprobieren. Ohne Origin-Liste
(`PA_ERLAUBTE_ORIGINS`) nimmt der Server jeden Origin an — beim öffentlichen Binden warnt er beim Start
(`origin_policy_offen`), mit `PA_ORIGIN_STRENG=1` startet er ohne Liste gar nicht; Details `docs/betrieb.md`.

## Welche Datei enthält was

| Datei | Inhalt |
|---|---|
| `README.md` | Diese Übersicht |
| [`docs/EndSSOT.md`](docs/EndSSOT.md) | **Die einzige Aufgabenliste und EndSSOT.** Alles Offene, jede Entscheidung des Auftraggebers, Abnahmen und nächste Bauschritte |
| [`docs/SSOT.md`](docs/SSOT.md) | **SSOT = „Single Source of Truth“, die eine maßgebliche Quelle.** Sagt für jedes Thema, welche Datei verbindlich ist, wenn zwei Stellen sich widersprechen; Teil D ist das Wunschbild des Spiels |
| [`AGENTS.md`](AGENTS.md) | Arbeitsregeln für alle, die am Projekt arbeiten (auch KI-Agenten): Prüfen, Mergen, nichts mieten |
| [`docs/entwicklung.md`](docs/entwicklung.md) | Handbuch für Entwickler: alle Befehle, Steuerung im Detail, Architektur, Protokoll, Spielregeln, Waffenkatalog |
| [`ARCHITECTURE.md`](ARCHITECTURE.md), [`CONTRIBUTING.md`](CONTRIBUTING.md) | Aufbau des Codes und Ablauf für Beiträge |
| [`CREDITS.md`](CREDITS.md) | Herkunft von Musik und anderem fremdem Material |
| `project_armageddon_weapon_index.csv` | Liste aller 150 Waffen |
| [`docs/biome-ssot.md`](docs/biome-ssot.md), `docs/biome/` | Beschreibung jedes Bioms (Materialien, Objekte, Gefahren) |
| [`docs/werbung/reddit-post.md`](docs/werbung/reddit-post.md) | Vorstellungstext für Reddit (englisch) |
| `docs/betrieb*.md`, `deploy/` | Betrieb eines Servers (wird nur auf Anweisung des Auftraggebers gemietet) |
| `docs/archiv/`, `ARCHIVED.md`, `MASTERDOTO.md` | Altbestand, nur zum Nachlesen; `MASTERDOTO.md` ist keine Liste mehr |
| `uploaded/` | Vom Auftraggeber hochgeladenes Material (Hintergründe, frühe Entwürfe) |

## Wichtig zu wissen

- **Es ist ein Entwicklungsstand**, kein fertiges Spiel. Die Balance ist gemessen, aber noch nicht mit Menschen
  getestet (siehe `docs/EndSSOT.md`, Abschnitt 8).
- **Konto:** Wer auf der Webseite angemeldet ist, kann sein Konto im Reiter „Online“ selbst löschen.
- **Fortschritt liegt im Browser.** Profil, Erfolge und Statistik werden lokal gespeichert; im Profil gibt es
  „Fortschritt sichern“ und „Sicherung laden“.
- **Alte Aufzeichnungen bleiben abspielbar.** Jede Regeländerung bekommt eine Fassungsnummer; eine Partie spielt immer
  mit den Regeln, mit denen sie begonnen wurde.
- Eine Übersicht über die Wirkung jeder der 150 Waffen auf jedes Gelände steht in
  `docs/matrix-terrain-waffen-wirkung.md`.

## Lizenz

Die Software steht unter der **ISC-Lizenz** — voller Text in [`LICENSE`](LICENSE),
Copyright (c) 2026 kAInplanmusic. Fremdmaterial (Musik, Grafiken, Auftragsmaterial)
bleibt bei den in [`CREDITS.md`](CREDITS.md) genannten Rechteinhabern und ist
nicht von der ISC-Lizenz erfasst.

## Stand der Prüfungen

<!-- testzahlen:start (erzeugt von scripts/check-docs.mjs --schreiben, nicht von Hand ändern) -->
- Unit/Integration (`npm test`): **3488 Tests**, 3487 grün, 1 übersprungen, 0 rot; 418 Testdateien beim Lauf (2026-12-21, Stand `d14860d80f0eeaeed8d5dad1e0665913b125c3e6`).
- Browser-E2E (`npx playwright test --list`): **425 Tests in 83 Spezifikationen** (Zählung 2026-12-17, Stand `d9bfe1ff`; das ist eine Zählung, kein Lauf).
- Aktuelle Dateizahlen: `npm run check:docs` (zählt die getrackten Dateien). Erfassen: `npm run testlauf:erfassen`. Verlauf: `git log -p -- docs/testlauf.json`.
<!-- testzahlen:ende -->
