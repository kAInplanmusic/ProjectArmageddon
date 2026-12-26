# UI/UX- und Gameflow-Audit (2026-12-25)

Stand: `main` @ 2d19a37. Geprüft mit Chromium: Desktop 1440×900, iPhone 13 quer und hoch (emuliert, kein echtes Gerät).
Web-Zugang: Anmeldeseite live, Rest lokaler Web-Build mit nachgestellter `/api/web`-Antwort.
Entscheidung des Auftraggebers 2026-12-26: **Es gibt kein lokales Spiel** (F6–F9, F11 entsprechend berichtigt).
**Nicht geprüft:** echte Online-Partie, echtes iPhone/Safari, Ton, Spielbalance, Screenreader.
Belege: „gemessen/nachgestellt“ = im Browser; „Code“ = nur gelesen.

## P1 — zuerst beheben

| Nr | Befund | Beleg | Vorschlag |
| --- | --- | --- | --- |
| F1 | Nach Öffnen und Schließen von ⚙ MENÜ schießt die Leertaste nicht; sie öffnet das Menü wieder. Die Zugzeit läuft weiter. | nachgestellt; `src/client/dom.js:153` nimmt `[data-spieltasten-aus]` von der Fokus-Freigabe aus | Beim Schließen per Maus den Fokus vom Menüknopf nehmen; E2E dazu |
| F2 | „Match verlassen?“: Fokus liegt auf **Verlassen**. R, dann Enter (Sprungtaste) verwirft die Partie. | nachgestellt | Fokus auf „Weiterspielen“ (auch bei „Aufgeben“ prüfen) |
| F3 | Registrierung im Handy-Querformat: Überschrift bei y=−60, E-Mail-Feld bei y=−2 und nicht erreichbar scrollbar. | gemessen; `webAnmeldung.js` `.pa-web-deck` zentriert mit `align-items:center` | `align-items:flex-start` und Karte `margin:auto` |
| F4 | Online-Weg versteckt: Nach der Anmeldung zeigt der Startbildschirm nichts vom Server. Die Leiste steckt unter „Anpassen“; am iPhone liegt das Startcode-Feld bei y=1686 (sichtbar: 342 px). | gemessen | Serverstatus und „Online spielen“ auf den Startbildschirm |
| F5 | Startcode-Feld ohne Beschriftung, Platzhalter und Knopf; Start nur per Enter. | gesehen; laut Kommentar Absicht | Sichtbare Beschriftung und Knopf „Server starten“ |
| F6 | „SPIELEN“ startet ohne laufenden Server eine Partie auf einem Gerät, in der eine Person alle Teams steuert. Das ist kein vorgesehener Modus. | nachgestellt (Web-Build, Server aus) | Kein lokales Spiel: ohne Server startet nichts, die Seite sagt, was fehlt |

## P2 — Spielfluss

| Nr | Befund | Beleg | Vorschlag |
| --- | --- | --- | --- |
| F7 | Nirgends steht, dass jedes Team einen Menschen am eigenen Gerät braucht (es gibt keine Bots). | Code, gesehen | Beim Start und im Warteraum sagen |
| F8 | Zugzeit läuft bei offenem Menü und Verlassen-Dialog weiter. Online ist das richtig, aber der Dialog verdeckt die Uhr. | nachgestellt | Hinweis im Dialog, dass die Zugzeit läuft |
| F9 | Neuladen im Match geschieht ohne Rückfrage. | nachgestellt (ohne Server) | Rückfrage des Browsers im laufenden Match |
| F10 | Lobby-ID erscheint nur im Protokoll; kein „Einladen“/„Link kopieren“. „Warte auf Mitspieler“ ist auch nur eine Protokollzeile. | Code | Warteraum mit Plätzen und Einladungslink |
| F11 | Ergebnis: Rangliste nur „P1 (du)“, auch wenn Team 2 gewinnt. | gesehen (ohne Server) | Alle Spieler nach Teams zeigen |
| F12 | Ergebnis am iPhone: Statistik liegt hinter den festen Knöpfen, am Rand angeschnitten; kein Scroll-Hinweis. | gesehen | Kompakte Zeile über den Knöpfen oder Verlauf am Scrollrand |
| F13 | „Drücke eine Taste oder klicke irgendwo“ steht unter zwei Knöpfen, auch am Touch-Gerät. Ein Tipp daneben öffnet „Anpassen“. | nachgestellt | Satz und Klick-irgendwo entfernen |

## P3 — Lesbarkeit und Bedienung

| Nr | Befund | Beleg | Vorschlag |
| --- | --- | --- | --- |
| F14 | „Anpassen“: 79 Bedienelemente; am iPhone 1688 px Inhalt in 328 px Sicht. | gemessen | Reiter: Spiel · Online · Hilfe · Profil |
| F15 | Tastenliste als kleiner Fließtext neben der Einrichtung. | gesehen | In die Hilfe; auf der Seite nur Zielen/Feuern/Laufen |
| F16 | Technische Angaben für Spieler: Server-URL, `127.0.0.1:3000`, „Netz offline“ in lokalen Partien, Build-Hash. | gesehen | Unter „Erweitert“; „Netz“ nur online |
| F17 | Zu kleine Tippziele am iPhone (< 44 px): Kamera 77×18, Übersicht 185×28, Überspringen 85×36, Menü 72×39. | gemessen | Mindesthöhe 44 px |
| F18 | Einführung verdeckt am Desktop Zugzeit und Status; „Zielen“ endet nur durch Winkeländerung, auch ein Schuss zählt nicht. | gesehen, Code `einstieg.js` | Unter die Kopfzeile; Schuss schaltet weiter |
| F19 | Ereignisprotokoll unten sehr blass und klein. | gesehen | Mehr Kontrast, wichtige Ereignisse als Kurzmeldung |
| F20 | Anmeldefenster sieht nach anderem Produkt aus (Systemschrift, Blau statt Grün). | gesehen (live) | Stil des Spiels übernehmen |

## Gut gelöst

Ein-Klick-Start „SPIELEN“; große FEUER-Taste und Waffenleiste am Handy; Waffenmenü nach Gruppen mit Erklärung;
Rückfrage vor Verlassen und Aufgeben; klarer Hinweis zum Drehen im Hochformat; „Revanche“ als Hauptknopf.

## Reihenfolge

F1 bis F3 erledigt 2026-12-26 (PR 79), F4 bis F20 erledigt 2026-12-26. Umgesetzt wie vorgeschlagen, mit diesen Festlegungen:

- **F6:** Die ausgelieferte Seite startet nie lokal (`src/client/onlineEinstieg.js`, `startZiel`). Der lokale Weg bleibt nur im
  Entwicklungsserver für Tests und Werkzeuge; Replays laufen über einen eigenen Weg.
- **F9:** Gefragt wird nur im laufenden Online-Match, nicht im Warteraum (dort setzt ein Neuladen die Sitzung fort). Safari auf
  iPhone und iPad zeigt solche Rückfragen nicht zuverlässig.
- **F10:** Der Spielserver nennt im Lobbystand die Plätze und meldet jeden Beitritt den Wartenden. Einladung: `?lobby=<ID>`.
- **F18:** Die Einführung gab es nur im lokalen Spiel; sie läuft jetzt auch online, nur im eigenen Zug.
- **F19:** Farbe, Größe und Grund des Protokolls; neue Kurzmeldungen sind nicht dazugekommen.
