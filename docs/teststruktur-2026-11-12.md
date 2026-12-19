# Test-Struktur 2026-11-12

> **Stand: 2026-11-12 — Snapshots.** Seit 2026-12-18 gilt die Aufteilung in
> `tests/*.test.js` (Schnellteil) und `tests/langsam/*.test.js` (20 Langzeit-Dateien,
> ab 30 s je Datei gemessen); Befehle und Laufzeiten stehen maßgeblich in
> `docs/entwicklung.md`, Messgrundlage in `docs/testgrenzen.md` (Abschnitt 2026-12-18).
> Die Zahlen unten stammen vom 2026-11-12 und sind überholt.

## Überblick

Die Test-Suite ist in zwei Teile unterteilt:

### `npm run test:unit` (Schnellteil)

Unit- und Integrations-Tests, die ohne Browser/DOM laufen — **ohne** die 20
Dateien in `tests/langsam/` (siehe unten):
- PRNG, Seed-System
- Loot-System
- Ballistik (geteilt/führend)
- Kollisionsmatrix
- Waffenfassungen (BAL-10 bis BAL-16)
- Figurenanimationen
- Schadenssystem
- Effekte
- Engine-Tests (ENG-1, ENG-6, ENG-7, ENG-12)
- UI-Elemente (ohne E2E)

**Laufzeit**: ca. 1-2 Minuten (Behauptung von 2026-11-12; **gemessen 2026-12-18:
5,9 min auf 2 Kernen**, `--test-concurrency=4` — siehe `docs/testgrenzen.md`)

### `npm run test:full` (vollständig)

Alle Tests inklusive E2E-Spezifikationen:
- `test` (Schnellteil + `tests/langsam/`) + `test:e2e`
  (Korrektur 2026-12-18: die alte Angabe `--jobs=1` erreichte Playwright nie —
  npm frisst die Flag, Playwright kennt es nicht. Korrektur 2026-12-19 (P3-3c):
  `test:e2e` ketten selbst `--project=chromium` und `--project=messend
  --workers=1`; ein angehängtes `--workers=1` wäre dort doppelt und wird
  nicht mehr mitgeführt)

**Laufzeit**: E2E lokal mit zwei Workern in der Hauptrunde, die vier
messenden Dateien danach serial (`docs/entwicklung.md`: ~40 min für die
E2E allein)

## E2E-Parallelität (P3-3c, 2026-12-19)

**Audit:** Kein Spec hat mehr feste Ports — alle 11 Server-Specs holen sich
`await freierPort()` (Helfer `tests/e2e/helfer/freier-port.mjs`, Kommentare
„früher fest 32xx"). Der alte Grund für reine Serialität („feste Ports,
5173/5174") ist damit gegenstandslos.

**Jetzt:**
- `playwright.config.mjs`: `workers: 2` lokal (`PA_E2E_WORKERS` überschreibbar),
  `workers: 1` in CI — der Shard-Lauf in `ci.yml` bleibt unverändert.
- Zwei Projekte: `chromium` (402 Prüfungen, 79 Dateien) und `messend`
  (23 Prüfungen in `profiling`, `dynamik`, `wasser-spiegelung`,
  `waffen-animation` — die bildzeitmessenden, LASTempfindlichen Dateien).
  `npm run test:e2e` führt `chromium` zuerst aus und `messend` danach mit
  `--workers=1`; die Messdateien laufen nie unter paralleler Last.
- Akzeptanznachweis „zwei Läufe mit workers > 1 ohne neue Flakes":
  Workflow `.github/workflows/e2e-workers2.yml` (manuell per
  `gh workflow run e2e-workers2.yml`).

**Bekannte Flakes** (unverändert, auch mit zwei Workern zu beobachten):

1. **online-sprung-abwurf Timeout**: Der Test `gehen-online.spec.mjs` prüft das Abschalten von Online-Spielen. Bei langsamer Netzwerk-Emulation kann es zu Timeout kommen.
2. **profiling 60-Hz-Budget**: Tests wie `profiling.spec.mjs` prüfen die Frame-Zeit. Auf überlasteten CI-Runnern kann der 60-Hz-Budget (16,7 ms) unterschritten werden. (Grund, warum `messend` serial läuft.)

### Retries

In CI-Modus (`CI=true`) werden einzelne Tests mit `--retries 1` wiederholt, um flüchtige Fehler zu kompensieren.

## Dateien

- Unit-Tests: `tests/*.test.js` + `tests/langsam/*.test.js` (410 Dateien: 390 flach, 20 in `tests/langsam/`; Zählung `scripts/lib/testzahlen.mjs`, Stand 2026-12-19)
- E2E-Tests: `tests/e2e/*.spec.mjs` (83 Spezifikationen, Stand 2026-12-18; die Zahl von 2026-11-12 war 79)
- Test-Harness: `tests/test-harness.js`
- Hilfsdateien: `tests/helfer/`