# Balance: weiterer Wurf des Nahkämpfers, Okkultist auf kleinen Karten (2026-12-26)

Rohdaten: `docs/balance-nahkampf-2026-12-26.jsonl`. Gemessen mit `messeSpiel()` aus `scripts/balance-rollen.mjs`, Format 24:9,
Bot `statisch`, Seeds `20261111 + 131 * i`, jede Paarung mit beiden Sitzordnungen. Fassung 3 und 4 mit denselben Seeds.

## Reichweite des Nahkämpfers (100 Projektilwaffen, volle Kraft, bester Winkel, ebener Boden)

| Kartenbreite | Startabstand | Fassung 3: Waffen, die hinkommen | Fassung 4 | Median-Wurfweite F3 → F4 |
|---:|---:|---:|---:|---|
| 1280 | 427 px | 0 | 18 | 208 → 352 px |
| 2560 | 853 px | 0 | 17 | 392 → 659 px |
| 4704 | 1568 px | 0 | 13 | 679 → 1130 px |

## Siege

| Karte | Rolle | Fassung 3 | Fassung 4 |
|---|---|---|---|
| klein (je 144 Partien) | Nahkampf | 50 von 96, 52 % (42–62) | 48 von 96, 50 % (40–60) |
| | Fernkampf | 44 von 96, 46 % (36–56) | 45 von 96, 47 % (37–57) |
| | Okkultist | 50 von 96, 52 % (42–62) | 49 von 96, 51 % (41–61) |
| mittel (38 und 36 Partien, an der Zeitgrenze beendet) | Nahkampf | 15 von 26, 58 % (39–74) | 14 von 24, 58 % (39–76) |
| | Okkultist | 11 von 24, 46 % (28–65) | 11 von 24, 46 % (28–65) |

In Klammern der 95-%-Bereich nach Wilson.

## Entscheidung

- **Nahkampf:** Klassenfassung 4 gibt ihm die Wurfweite des Fernkämpfers (`launch` 1,00 statt 0,75). Schaden, Leben und
  Beweglichkeit bleiben. Die Siegquote ändert sich nicht messbar, er kann aber von Anfang an mitspielen.
- **Okkultist:** keine Änderung. Der frühere Vorsprung (69 %, 36 Partien) ist auf kleiner und großer Karte nicht bestätigt
  (52 %, 56 %).

## Grenzen

Der Bot steht und schießt; er nutzt weder Laufen noch Seil. Mittlere Karten sind nur grob gemessen, die große Karte in
Fassung 4 gar nicht. Ob sich der Nahkämpfer gut anfühlt, zeigt erst der Spieltest.
