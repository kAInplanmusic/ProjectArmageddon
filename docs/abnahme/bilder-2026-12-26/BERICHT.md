# Bildpaket 2026-12-26 (B1, B2, B4, B6)

Stand: erzeugt, automatisch geprüft, **Sichtabnahme durch den Auftraggeber offen**. Bogen: `kontaktbogen.png`.
Keine bezahlte Bilderzeugung: Alles ist per Skript gezeichnet oder war schon im Repo.

| Paket | Was | Ergebnis |
|---|---|---|
| B2 | 15 Foto-Texturen des Bodens im Comic-Stil | `scripts/comic-texturen.py`; 512 px, WebP, unter 120 kB, Kantenverhältnis höchstens 2,32 (Schwelle 4,5) |
| B6 | 23 Waffen mit eigenem Flugbild statt gleicher Leuchtkugel, Rakete oder Patrone | `scripts/geschosse-eigen.py`; Lage und Größe im Atlas unverändert. Nach `waffen-sprites.py` erneut ausführen |
| B1 | Pixel-Fraktion | Blätter gesichtet: Lauf- und Aktionsblätter sind sauber. Feuerfüchse waren in Porträt und HD grün, sonst orange: umgefärbt |
| B1 | Rollen der Pixel-Blätter | Hocke lag auf Zelle 3, 4 oder 6 (Sprung, Landung, Sturz), Sprung auf Zelle 2 (Hocke): berichtigt auf Hocke 2, Sprung 3 |
| B4 | „Besiegt“ und „Getroffen“ | 33 Figuren mit „besiegt“, 12 davon auch mit „getroffen“ freigegeben, vier Vierbeiner mit Gehzyklus |

## Abweichung vom Auftrag

Die Helligkeit der Texturen weicht bei `fels`, `kies`, `kohle` und `schnee` um mehr als 10 % von der alten Datei ab: Die Fotos
waren fast schwarz bzw. überwiegend braun. Im Spiel zählt nur das Verhältnis Pixel zu Mittelwert, die Stofffarbe bleibt.

## Weiter gesperrt

- Bilder, die eine andere Figur, ein Menschengesicht oder keine passende Pose zeigen, z. B. `xeno/00`, `xeno/01`, `xeno/11`,
  `rodentia/22`, `beasts/21`. Dort bleibt die gezeichnete Bewegung des Seitenbilds; neue Bilder brauchen eine Bild-KI.
- `pixel/00_nullpointer-exception`: Gehzyklus bleibt aus (Entscheidung zu TODO 4.8); das Blatt wirkt heute lesbar, Freigabe nur
  durch den Auftraggeber.
- B4 Hocke: Alle Zweibeiner haben eine Hocke. Vierbeiner, Schwebende und Kettenfahrzeuge brauchen nach den Regeln keine.
