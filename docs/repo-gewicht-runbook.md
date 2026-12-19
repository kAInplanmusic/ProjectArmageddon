# Repo-Gewicht — Runbook Phase B (Owner-Entscheidung)

> **Status:** Phase A ist erledigt (siehe unten). Phase B ist ein
> **History-Rewrite** und wird **nicht** aus einer Agenten-Session
> ausgeführt — Session-Regeln verbieten Force-Push auf `main` und
> Umbauen der Historie. Dieses Dokument ist die Vorbereitung für den
> Owner; die Entscheidung (LFS ja/nein, welche Kandidaten) steht aus.

## Ist-Stand (gemessen 2026-12-19, `git count-objects -vH`)

| Größe | Wert |
|---|---|
| `.git`-Pack | **452,68 MiB** (size-pack, vor und nach Phase A gleich — erwartbar, Phase A ändert nur HEAD) |
| Objekte | count 156 (lose) |
| Working Tree (nicht Ziel von LFS!) | `src/client/assets` 240 MB (build-nötig), `assets/` 178 MB, davon `assets/weapons/source` 152 MB Handyfotos |

**Ehrliches Ziel nach Phase B:** `.git`-Pack **< ~150 MB**. LFS
verkleinert *nicht* den Working Tree — Dateien bleiben nach dem Checkout
liegen. Nur das Rausnehmen von Reports und (optional) Quellfoto aus der
Historie senkt das Pack.

## Phase A — erledigt in dieser Runde (kein Rewrite)

1. **Kandidaten getrennt** (Freigabe-Prüfung 2026-12-19):
   - *build-nötig (bleibt):* `src/client/assets/**`, `public/**` — alle
     `import.meta.glob`-Muster liegen unter `src/client/assets/`;
     `grep -rn "assets/" vite.config.mjs index.html src/` zeigt keinen
     Zugriff auf das Wurzel-`assets/`.
   - *Quellmaterial (Phase-B-Kandidat, bleibt vorerst im Git):*
     `assets/weapons/source/**` (152 MB), `assets/logos/logoanimationstart.mov`
     (1,1 MB), `assets/ui design/**` (4,3 MB), `assets/fraktionen/**`
     (16 MB, `grep` = 0 Treffer im Build).
   - *generierte Reports (raus):* `docs/waffenbalance-2026-11-09/**`
     (29 von 41 Dateien, ~14,4 MB — nur HEAD-Schrumpfung, das Pack bleibt).
     **Ausnahme nach Fund:** 12 Test-Fixtures bleiben getrackt
     (`freistellung/**` + `kollisionsmatrix.json`, ~1,6 MB), weil
     `tests/bal-12-kollisionsmatrix.test.js` und
     `tests/waffen-freistellung.test.js` sie ohne Ausfall lesen — der erste
     Versuch (alles raus) war auf CI mit genau diesen beiden rot.
2. **Reports aus Git:** `git rm -r --cached` + `.gitignore`
   (`docs/waffenbalance-*/`) — lokal bleiben sie liegen; Zahlen daraus
   sind in `docs/vorschlaege-waffen-2026-11-11.md` zitiert.
3. **`.gitattributes`:** binär-Markierungen für künftige Schwergewichte
   aktiv; LFS-Regeln stehen auskommentiert darin — aktiv erst mit Phase B,
   sonst brechen Klonen ohne installiertes LFS.

## Phase B — Owner-Schritte (Reihenfolge)

```bash
# 0. Frischer Klon der Historie (shallow reicht NICHT für migrate —
#    volle Historie ziehen), Arbeitskopien sichern:
git clone git@github.com:kAInplanmusic/ProjectArmageddon.git pa-rewrite
cd pa-rewrite

# 1. Anschauen, was wiegt (ehrliche Bestandsaufnahme):
git lfs migrate info --include="assets/weapons/source/**,*.mov"

# 2. Quellmaterial nach LFS (optional, Owner-Entscheidung):
git lfs migrate import --include="assets/weapons/source/**,*.mov,assets/ui design/**"

# 3. Generierte Reports aus der GESAMTEN Historie — ABER die zwei
#    Test-Fixtures NICHT anfassen (sonst ist die Suite rot):
#    freistellung/** und kollisionsmatrix.json vorher nach tests/fixtures/
#    verschieben und die Tests umstellen, ODER gezielt nur der Rest raus:
java -jar bfg.jar --delete-files "index.html" --delete-files "messung-150.json" pa-rewrite.git
git filter-repo --path-glob 'docs/waffenbalance-*/index.html' \
                --path-glob 'docs/waffenbalance-*/messung-*.json' \
                --path-glob 'docs/waffenbalance-*/bodenprobe.json' \
                --invert-paths

# 4. Aufräumen und neu vermessen:
git reflog expire --expire=now --all && git gc --prune=now --aggressive
git count-objects -vH          # Ziel: size-pack < ~150 MB

# 5. Alles pushen (OWNER-AKTION, braucht Freigabe — kein Force-Push aus
#    Sessions heraus) und ALLE bestehenden Klonen neu klonen:
git push --force origin main   # nur nach schriftlicher Owner-Freigabe

# 6. CI anpassen: actions/checkout mit `lfs: true` (sonst sind
#    LFS-Dateien im Build Plätze/Pointerr-Dateien und der Build bricht).
```

**Danach, ehrlich:**
- Jede alte Klonung zeigt nach dem Rewrite verworfene Historie — alle
  Klonen (auch die des Owners) werden neu geklont.
- Der Working Tree wird **nicht** kleiner (LFS legt Dateien weiterhin
  vollständig ab); kleiner wird nur `.git`.
- Ohne LFS-Entscheidung nur Schritt 3 allein ausführen — das bringt den
  größten Teil (Reports + ggf. Altlasten) ohne neue Bruchstellen.

## Prüfung nach Phase B

- [ ] `git count-objects -vH` → `size-pack` < ~150 MB (Beleg ins
      `docs/TODO-rev2-2026-12-18.md` eintragen)
- [ ] frischer Klon baut (`npm ci && npm run build`) und `npm test` grün
- [ ] GitHub zeigt die Lizenz unverändert, alle PRs offen
- [ ] CI auf `main` grün, `actions/checkout` mit `lfs: true` (falls LFS)
