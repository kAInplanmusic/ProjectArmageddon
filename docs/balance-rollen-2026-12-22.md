# Balance je Rolle: Duelle mit getauschten Plätzen (2026-12-22)

Rohdaten: `docs/balance-rollen-2026-12-22.jsonl` (80 Partien). Gemessen mit `messeSpiel()` aus
`scripts/balance-rollen.mjs`, Karte 24:9 groß (Menü-Standard), Bot `statisch`, Klassenfassung 3, Seeds
`20261111 + 131 * i` für i = 0 bis 15. Jeder Seed lief fünfmal: Nahkampf gegen Nahkampf sowie Okkultist gegen
Nahkampf und gegen Fernkampf, jeweils mit beiden Sitzordnungen. Es wurde kein Spielwert geändert.

## Ergebnis

| Paarung | Siege Okkultist | Anteil | 95-%-Bereich (Wilson) |
|---|---:|---:|---|
| gegen Nahkampf | 16 von 32 | 50 % | 34 bis 66 % |
| gegen Fernkampf | 20 von 32 | 63 % | 45 bis 77 % |
| zusammen | 36 von 64 | 56 % | 44 bis 68 % |

- Von 80 Todesfällen waren 47 Ertrinken (59 %). Der Bot macht auf dieser Karte je Zug nur 0,8 bis 3,2 LP Schaden.
- In 5 von 16 Seeds gewinnt in allen fünf Aufstellungen derselbe Platz (Zufall ohne jeden Einfluss: rund 1 von 16).
  Karte und Startplatz bestimmen also einen spürbaren Teil des Ausgangs, unabhängig von der Klasse.

## Aussage und Grenzen

- Der Vorsprung von 69 % aus `balance-rollen-2026-11-18.md` ist auf der großen Karte **nicht bestätigt**, aber auch
  nicht widerlegt: Die Bereiche überlappen, und damals zählten drei Kartengrößen mit. Ob er von den kleineren Karten
  kommt, ist nicht gemessen.
- 32 Partien je Paarung sind eine Stichprobe. Bot-Duelle ersetzen keinen Spieltest mit Menschen.
- Vorschlag: Okkultist jetzt nicht abschwächen. Erst mittlere und kleine Karte mit getauschten Plätzen messen.
- Nahkampf (Startabstand außer Reichweite): Er gewinnt gegen den Okkultisten trotzdem die Hälfte, weil er länger lebt.
  Das ist ein Problem des Spielgefühls, nicht der Siegrate. Entscheidung offen: Wurfweite erhöhen oder näher starten.
