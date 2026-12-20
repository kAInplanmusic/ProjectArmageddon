# MASTERDOTO — stillgelegt

Diese Datei ist **keine Arbeitsliste** mehr. Die einzige offene Liste steht in
[`docs/EndSSOT.md`](docs/EndSSOT.md), welche Quelle verbindlich ist in [`docs/SSOT.md`](docs/SSOT.md); die alte Historie steht unverändert in Git
(`git log -- MASTERDOTO.md`).

Nur die von `check:docs` geprüften Kennzahlen bleiben als Kompatibilitätsvermerk:

<!-- testzahlen:start (erzeugt von scripts/check-docs.mjs --schreiben, nicht von Hand ändern) -->
- Unit/Integration (`npm test`): **3488 Tests**, 3487 grün, 1 übersprungen, 0 rot; 418 Testdateien beim Lauf (2026-12-20, Stand `80c9bfadc797950fd5fd8992d8f6443f13b89ebc`).
- Browser-E2E (`npx playwright test --list`): **425 Tests in 83 Spezifikationen** (Zählung 2026-12-17, Stand `d9bfe1ff`; das ist eine Zählung, kein Lauf).
- Aktuelle Dateizahlen: `npm run check:docs` (zählt die getrackten Dateien). Erfassen: `npm run testlauf:erfassen`. Verlauf: `git log -p -- docs/testlauf.json`.
<!-- testzahlen:ende -->
- **23 Gates in 70.9 s | fehlgeschlagen: 0** (Lauf 2026-11-23)
- Node `>=22` festgeschrieben
- `docs/matrix-terrain-waffen-wirkung.md`: 150 Waffen
- 8 Terrain-Arten mit gemessenem Festanteil
