/**
 * Die Gates — mit dem, was sie schützen.
 *
 * Quelle der Wahrheit für die Anzahl der Prüfwerkzeuge. Ausgelagert aus
 * `scripts/checks.mjs` (P1-1, Rev.-2-Plan), weil `check:docs` die Zahl gegen
 * die Doku prüfen muss — `checks.mjs` führt bei Import aber ALLES aus
 * (Top-Level-`for`), es darf also nicht importiert werden. Dieses Modul hat
 * keine Seiteneffekte: nur Daten.
 *
 * `schnell` trennt die Läufe unter zwei Sekunden von den Messungen, die länger
 * dauern. Beide laufen, aber die Aufteilung macht die Ausgabe lesbar und
 * erlaubt später ein `--schnell` für enge Zeitfenster.
 */
export const GATES = [
  { skript: 'check:docs', schuetzt: 'Zahlen in der Doku' },
  { skript: 'check:syntax', schuetzt: 'Syntax aller Skripte, Laden der Node-Module (fehlende Exporte)' },
  { skript: 'check:effects', schuetzt: 'Wirkfeld ohne Motorleser' },
  { skript: 'check:fuses', schuetzt: 'Zünder-Absicht (timed/impact)' },
  { skript: 'matrix:check', schuetzt: 'veraltete Wirkungs-Übersicht' },
  { skript: 'check:targeting', schuetzt: 'Zielarten der Waffen' },
  { skript: 'check:damage-types', schuetzt: 'Schadensart und Sichtlinie der Waffen' },
  { skript: 'check:range', schuetzt: 'Reichweiten-Konsistenz' },
  { skript: 'check:terrain', schuetzt: 'Terrain-Erzeugung' },
  { skript: 'check:map', schuetzt: 'Kartenmaße' },
  { skript: 'check:camera', schuetzt: 'Kameraführung' },
  { skript: 'check:sizes', schuetzt: 'Figuren- und Zuggrößen' },
  { skript: 'check:reichweite', schuetzt: 'Erreichbarkeit der Figuren' },
  { skript: 'check:simultaneous', schuetzt: 'gleichzeitige Züge (nicht gebaut)' },
  { skript: 'balance:classes', schuetzt: 'Klassen-Balance' },
  { skript: 'check:biome', schuetzt: 'Kulisse passt zum Kartencharakter' },
  { skript: 'check:crates', schuetzt: 'Loot-Kisten' },
  { skript: 'check:achievements', schuetzt: 'erreichbare Erfolgs-Schwellen' },
  { skript: 'check:autonom', schuetzt: 'Autonomie der Figuren' },
  { skript: 'check:maelstrom', schuetzt: 'Mahlstrom-Abbruch' },
  { skript: 'check:time', schuetzt: 'Matchdauer' },
  { skript: 'check:erreichbarkeit', schuetzt: '30 Partien ohne unerreichbare Figur' },
  { skript: 'check:bundle', schuetzt: 'Bundle-Größe und Sourcemaps im Produktionsbau' },
];
