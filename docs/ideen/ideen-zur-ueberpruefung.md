# Ideen zur Überprüfung

> **Rohfassung.** Gültige, konsolidierte Fassung und Entscheidungen:
> `ideen-analyse.md` (Abschnitt 0 und B–F). Bei Widersprüchen gilt diese.

Stand: 2026-12-01. Ideensammlung des Auftraggebers, ausformuliert zur späteren
Prüfung und gegebenenfalls Umsetzung in einer eigenen Sitzung. **Nichts davon ist
beschlossen oder umgesetzt.** Jede Idee nennt Ziel, Bausteine, Berührungspunkte mit
den Repo-Regeln (`AGENTS.md`) und offene Fragen.

Leitgedanke: Das Spiel lebt von Zufall und Chaos. Können, Technik und Erfahrung
sollen trotzdem einen kleinen, spürbaren Vorteil bringen.

Allgemein für alle Ideen:

- **Determinismus (§2):** Jeder Zufall läuft über die Seed-Sub-RNGs. Regeln, die alte
  Replays verändern, bekommen eine Versionsmarke im Replay-Kopf.
- **Server autoritativ (§6):** Auslöser, Belohnungen, Punkte und Statistiken werden nur
  auf dem Server berechnet. Der Client zeigt sie nur an.

---

## 1. Druckschalter und Ereignisse

**Ziel:** Bodenschalter, offen sichtbar oder versteckt, lösen Ereignisse aus.

**Mögliche Ereignisse:**

- Teleport des auslösenden Wurms (oder aller Würmer in einem Bereich)
- Veränderung der Karte (Brücke fährt aus, Wand bricht weg, Wasser steigt/sinkt)
- Besucher erscheinen: neutrale NPCs, feindliche Gegner oder verbündete Helfer
- Wirkung auf den auslösenden Wurm (Buff, Debuff, Waffe, Schaden, Heilung)
- Biomwechsel oder Wetterwechsel für eine begrenzte Zahl von Zügen
- Seltene, ausgefallene Sonderereignisse

**Bausteine:** Schalter-Entität mit Auslösebereich, Auslöser (betreten, beschießen,
Gewicht), Sichtbarkeit (offen/versteckt), Einmal- oder Mehrfachnutzung,
Ereignistabelle mit Gewichten je Biom.

**Offene Fragen:** Wie viele Schalter pro Karte? Dürfen Waffen/Explosionen auslösen?
Sieht der Gegner versteckte Schalter nach der ersten Auslösung? Wie verhält sich ein
Schalter, wenn der Boden darunter zerstört wird?

---

## 2. Biome mit Eigenleben

**Ziel:** Die 20 Biome unterscheiden sich spielerisch deutlich, nicht nur optisch.
Elemente können biomeigen oder biomübergreifend sein.

**Bausteine je Biom:**

- **Gegenstände:** herumliegend, benutzbar oder nur Kulisse
- **Lebewesen:** Personen, Tiere, Fantasiewesen (neutral, feindlich, hilfreich)
- **Naturphänomene und Bodenbeschaffenheit:** Eis (rutschig), Sumpf (bremst),
  Lava (Schaden), Sand (weich, leicht zerstörbar) usw.
- **Physikwerte:** Schwerkraft, Wind, Anziehungskräfte je Biom verschieden
- **Waffenwirkung je Biom:** mehr, weniger oder kein Schaden, im Einzelfall sogar
  Heilung (z. B. Feuer im Eisbiom schwächer, Wasserwaffen im Wüstenbiom heilend)
- **Versteckte Bereiche:** geheime Kartenabschnitte, Erweiterungen, „Karte in der
  Karte“ (z. B. Höhle oder Portal zu einem Unterlevel)
- **Wechselwirkungen:** NPCs, Gegenstände, Waffen, Flora und Fauna beeinflussen
  einander und teilweise auch Dinge außerhalb des Bioms

**Vorschlag zur Struktur:** eine Tabelle Biom × Element (Schadensart) mit
Multiplikator; eine Liste biomübergreifender Elemente mit Biomgewichten.

**Offene Fragen:** Wie stark dürfen Biom-Modifikatoren sein, ohne dass ein Biom eine
Fraktion oder Waffe dominiert? Wie erkennt der Spieler die Biomregeln (Anzeige im Spiel)?

---

## 3. Waffen: Tiefenprüfung und Balancing

**Ziel:** Die 150 Waffen vollständig prüfen, korrigieren und ausbalancieren.

**Arbeitsschritte:**

1. Bestandsaufnahme jeder Waffe: Seltenheit, Stufe, Drop-Chance, Schaden,
   Schadensart, Element, Typ, Reichweite, Stärke, Sonderfähigkeit.
2. Prüfen, dass Werte und Zuordnungen zu 100 % stimmen (Daten = Beschreibung = Wirkung).
3. Seltenheit am Waffen-Icon kennzeichnen (Rahmenfarbe oder Markierung je Stufe).
4. Balancing über alle Waffen.
5. **Stärken-Schwächen-System:** Jede Waffe, jede neue Funktion und jeder der drei
   Einheitentypen hat eine Schadensart oder Zielart, gegen die sie etwas mehr
   Schaden macht (Schere-Stein-Papier-Prinzip, kleiner Bonus).

**Offene Fragen:** Wie groß ist der Bonus (z. B. +10 % / +20 %)? Gibt es auch Mali?
Wer legt die Seltenheitsfarben fest?

---

## 4. Götter-, Helden- und Superheldenstatus

**Ziel:** Ein sehr seltenes Ereignis verwandelt einen Wurm bis zum Spielende (oder
für eine feste Dauer) in eine Übergestalt: digitalisiert, göttlich, Roboter,
Superheld o. Ä.

**Auslöser (eine oder mehrere Varianten):** extrem seltene Kiste, seltene
Fähigkeit, geheime Aufgabe, zufällige Auswahl.

**Wirkung (Beispiele):** mehr Lebenspunkte, mehr Schaden, mehr Verteidigung,
Fliegen, Schwimmen, eine ultimative Fähigkeit.

**Gegenmittel („Kryptonit“), damit ein Katz-und-Maus-Spiel entsteht:**

- eine seltene Waffe, die die Verwandlung aufhebt
- eine eigene Schwäche (Element/Schadensart), mit der der Held tötbar bleibt
- entschieden: Status hält bis Spielende (siehe `ideen-analyse.md`, B)

**Offene Fragen:** Wie selten genau? Höchstens ein Held pro Spiel? Wie sichtbar ist der
Status für alle?

---

## 5. Geheimaufträge mit Punktesystem

**Ziel:** Jedes Team bekommt zufällig verschiedene geheime Aufträge, klein im HUD
eingeblendet. Erledigte Aufträge geben Punkte, die gegen Belohnungen eingelöst werden.

**Vorschlag:** Punktesystem nach Schwierigkeit (bevorzugt vom Auftraggeber).

| Punkte | Belohnung (Vorschlag) |
|---|---|
| 1 | zufällige Waffenkiste |
| 3 | Waffenkiste mit Seltenheit „selten“ oder höher |
| 5 | alle eigenen Einheiten auf 100 Lebenspunkte |
| 10 | gefallene Einheit wiederbeleben; sind alle am Leben: zusätzliche Einheit |

Weitere Belohnungsideen: beliebigen Feind vernichten, Heldenstatus (siehe 4).

Alternative aus dem Gespräch (drei Stufen): 1 Auftrag → Waffenkiste, 2 Aufträge →
Volle Heilung, Hauptpreis → Wiederbelebung/Zusatzeinheit.

**Bausteine:** Auftragskatalog mit Schwierigkeit/Punkten, Zuteilung per Seed-RNG,
nach Erledigung sofort neuer Auftrag, Einlösen als eigene Aktion im Zug.

**Offene Fragen:** Sehen Gegner, dass ein Team einen Auftrag hat (aber nicht welchen)?
Kostet das Einlösen den Zug? Verfallen Punkte am Spielende?

---

## 6. Statistiken, Erfolge, Ranglisten und Visitenkarten

**Ausgangslage (bereits vorhanden):** 9 Fraktionen, je 9 Einheiten in 3 Klassen;
Fraktion, Klasse und Einheit haben je eine Besonderheit, jede Einheit eine Standardwaffe.

### 6.1 Persönliche Übersicht

Für jeden Spieler: Spielzeit, gespielte Spiele, Lieblingsfraktion/-einheit/-waffe,
eigene Rekorde, Fortschritt der Erfolge.

### 6.2 Globale Rangliste (weltweit, persistent)

Top 10 je Kategorie, für alle gleich sichtbar, z. B.: meiste Siege, meister Schaden in
einem Spiel, meister erlittener Schaden in einem Spiel, meiste Kills, meiste Tode.

### 6.3 Erfolge (Achievements)

**200 Kategorien** mit je **vier Stufen**:

- **150 Waffenkategorien:** eine je Waffe (z. B. Treffer, Kills oder Schaden mit dieser Waffe)
- **50 allgemeine Kategorien**, z. B. getötete Würmer, geworfene Granaten, gewonnene
  und verlorene Spiele, geöffnete Kisten

Stufen und Belohnung in **Armageddon-Marken**:

| Stufe | erreichbar | Marken |
|---|---|---|
| 1 | nach einer Weile Spielen | 1 |
| 2 | nach längerem Spielen | 3 |
| 3 | nach langem Spielen | 5 |
| 4 | für Freaks | 10 |

Maximum: 200 Kategorien × 19 Marken = **3.800 Marken**.

**Stufenwerte allgemeine Kategorien (Vorschlag).** Faustregel: Stufe 1 nach wenigen
Abenden, Stufe 2 nach einigen Wochen, Stufe 3 nach Monaten, Stufe 4 nach Jahren
(grob Faktor 5–10 je Stufe).

| Kategorie | Stufe 1 | Stufe 2 | Stufe 3 | Stufe 4 |
|---|---|---|---|---|
| Würmer getötet | 50 | 500 | 2.500 | 10.000 |
| Granaten geworfen | 100 | 1.000 | 5.000 | 10.000 |
| Spiele gewonnen | 10 | 100 | 500 | 1.000 |
| Spiele verloren | 25 | 200 | 1.500 | 5.000 |
| Spiele gespielt | 25 | 250 | 1.500 | 5.000 |
| Kisten geöffnet | 100 | 1.000 | 10.000 | 50.000 |
| Schaden verursacht (gesamt) | 10.000 | 100.000 | 500.000 | 2.000.000 |
| Schaden erlitten (gesamt) | 10.000 | 100.000 | 500.000 | 2.000.000 |
| Spielzeit (Stunden) | 5 | 50 | 250 | 1.000 |
| Eigene Würmer verloren | 50 | 500 | 2.500 | 10.000 |
| Würmer ertrunken (Gegner) | 10 | 100 | 500 | 2.000 |
| Geheimaufträge erfüllt | 5 | 50 | 250 | 1.000 |
| Siegesserie (Siege in Folge) | 3 | 5 | 10 | 20 |
| Spieltage (Tage mit mind. einem Spiel) | 7 | 30 | 180 | 365 |
| Siege im Versus-Modus | 10 | 100 | 500 | 1.000 |
| Perfekte Siege (kein eigener Wurm verloren) | 1 | 10 | 50 | 200 |
| Siege mit dem letzten eigenen Wurm | 1 | 10 | 100 | 500 |
| Siege in verschiedenen Biomen | 1 | 5 | 10 | 20 |
| Doppelkills (2 Würmer mit einem Schuss) | 10 | 100 | 500 | 2.000 |
| Mehrfachkills (3+ Würmer mit einem Schuss) | 1 | 10 | 50 | 200 |
| Volltreffer (direkter Treffer ohne Abprall) | 50 | 500 | 5.000 | 20.000 |
| Weitschüsse (Kill über große Distanz) | 5 | 50 | 500 | 2.000 |
| Kills durch Sturz (Fallschaden/Abgrund) | 10 | 100 | 500 | 2.000 |
| Kills durch Physik (Trümmer, Felsen, Bäume) | 5 | 50 | 250 | 1.000 |
| Eigene Würmer selbst erledigt | 10 | 100 | 500 | 2.000 |
| Teampartner getroffen (Versus) | 5 | 50 | 250 | 1.000 |
| Fässer gesprengt | 50 | 500 | 5.000 | 20.000 |
| Heilung gesamt (Lebenspunkte) | 1.000 | 10.000 | 100.000 | 500.000 |
| Waffen „selten“ oder höher gefunden | 10 | 100 | 1.000 | 5.000 |
| Legendäre Waffen gefunden | 1 | 10 | 100 | 500 |
| Verschiedene Waffen eingesetzt | 10 | 50 | 100 | 150 |
| Druckschalter ausgelöst | 10 | 100 | 1.000 | 5.000 |
| Teleportiert | 10 | 100 | 500 | 2.000 |
| Versteckte Bereiche entdeckt | 1 | 10 | 50 | 200 |
| Heldenstatus erreicht | 1 | 10 | 50 | 200 |
| Helden besiegt | 1 | 10 | 50 | 200 |
| Geheimauftrag-Punkte eingelöst | 10 | 100 | 1.000 | 5.000 |
| Einheiten wiederbelebt | 1 | 10 | 100 | 500 |
| Kills mit Klasse 1 (Name einsetzen) | 25 | 250 | 1.500 | 5.000 |
| Kills mit Klasse 2 (Name einsetzen) | 25 | 250 | 1.500 | 5.000 |
| Kills mit Klasse 3 (Name einsetzen) | 25 | 250 | 1.500 | 5.000 |
| Siege mit Fraktion 1 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 2 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 3 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 4 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 5 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 6 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 7 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 8 (Name einsetzen) | 5 | 50 | 250 | 1.000 |
| Siege mit Fraktion 9 (Name einsetzen) | 5 | 50 | 250 | 1.000 |

Damit sind es 50 allgemeine Kategorien (12 + 29 + 9 Fraktionen). Kategorien zu
Druckschaltern, Physik, Heldenstatus, Geheimaufträgen und versteckten Bereichen
setzen die Ideen 1, 4, 5 und 9 voraus; ohne diese Systeme werden sie durch andere ersetzt.

**Stufenwerte Waffenkategorien (Vorschlag).** Gezählt werden Kills mit der Waffe.
Die Werte richten sich nach der Seltenheit, damit seltene Waffen nicht unerreichbar sind:

| Seltenheit | Stufe 1 | Stufe 2 | Stufe 3 | Stufe 4 |
|---|---|---|---|---|
| gewöhnlich | 10 | 100 | 500 | 2.000 |
| ungewöhnlich | 5 | 50 | 250 | 1.000 |
| selten | 3 | 25 | 100 | 500 |
| episch | 2 | 10 | 50 | 200 |
| legendär | 1 | 5 | 25 | 100 |

Die Namen der Seltenheitsstufen sind noch an die tatsächlichen Stufen im Spiel
anzupassen (siehe 3). Alle Werte sind nach den ersten echten Spieldaten zu prüfen.

### 6.4 Visitenkarten

- Inhalt: Spielername, darunter drei quadratische Felder als Icons:
  beliebteste Fraktion, beliebteste Einheit, beliebteste Waffe.
- Der Rahmen/Hintergrund drumherum ist die eigentliche Optik der Karte
  (Vorbild: Visitenkarten aus Online-Shootern).
- Die Optik baut aufeinander auf: weiß und schlicht → einfache Linie → erste Farbe
  → … → höchste Stufe mit Leuchten, Glitzer, Neon und Animationen. Verschiedene
  Themen werden nacheinander durchlaufen.

**Aufteilung:** alle **25 Marken** eine neue Visitenkarte.

- 3.800 / 25 = **152 Visitenkarten** plus die weiße Startkarte = 153 (Ziel: mindestens 150)
- Vorschlag: 19 Themen zu je 8 Karten (19 × 8 = 152), je Thema 200 Marken.
  Innerhalb eines Themas steigert sich die Optik, das nächste Thema startet eine
  Stufe prächtiger.
- Die letzte Karte (3.800 Marken, alle Erfolge vollständig) ist die einzigartige
  Höchststufe.

**Bausteine:** Spielerkonto/Identität, serverseitige persistente Speicherung,
Statistikerfassung im Match (nur Server, §6), Schutz gegen manipulierte Werte.

**Offene Fragen:** Wie werden Spieler identifiziert (Konto, Gerät)? Wo werden die Daten
gespeichert (Datenbank, Kosten, siehe §5/§7)? Zählen nur Online-Spiele?

---

## 7. Kisten, Objekte, Fässer, Bienen

**Ziel:** Alles, was herumliegt oder ins Spiel fällt, gründlich analysieren,
optimieren, erweitern und optisch klar voneinander abgrenzen.

**Zu prüfen je Objektart (Munitionskiste, Waffenkiste, Heilkiste, Fass, Bienen, …):**

- wo es liegt bzw. wo es landet
- wann und wie oft es fällt
- was es enthält bzw. was es auslöst
- wie es aussieht und ob es sofort erkennbar ist

**Offene Fragen:** Welche neuen Objektarten? Biomabhängige Inhalte (siehe 2)?

---

## 8. Spielmodi

**Spieler:** 2 bis 6.

**Jeder gegen jeden:** für 2–6 Spieler, jeder Spieler eine eigene, gut
unterscheidbare Farbe.

**Versus (Teams):**

| Modus | Spieler |
|---|---|
| 2 vs 2 | 4 |
| 3 vs 3 | 6 |
| 2 vs 2 vs 2 | 6 |

(1 vs 1, 1 vs 1 vs 1 usw. sind „jeder gegen jeden“ und laufen dort.)

**Regeln:**

- Kartengröße (klein, mittel, groß, riesig) wird automatisch nach Spielerzahl gewählt.
- 4 bis 6 Einheiten pro Team, automatisch passend gewählt.
- Im Versus-Modus haben Teampartner eine gemeinsame Farbfamilie
  (z. B. Team 1 Rot/Orange, Team 2 Dunkelgrün/Hellgrün).
- Im Versus-Modus teilen sich Teampartner das Waffenarsenal und die Munition.

**Offene Fragen:** Genaue Zuordnung Spielerzahl → Kartengröße → Einheitenzahl?
Zugreihenfolge im Team-Modus?

---

## 9. Physik, Rätsel und versteckte Möglichkeiten

**Ziel:** Physik als Spielelement (Vorbild: Physikrätsel in Ego-Shootern).
Kluges Ausnutzen der Umgebung wird belohnt.

**Beispiele:**

- Geländer einer Brücke wegschießen: drei Würmer darauf fallen ins Wasser.
- Ein Gegner steht unter einem Baum oder Haus: Baum wegschießen oder mit einem großen
  Stein treffen, Baum fällt und reißt den Wurm mit.
- Ein Stück Land mit Wurm wegschießen: es bricht ab, rollt den Berg hinunter und
  trifft unten weitere Würmer.

**Bausteine:** lose Körper (Trümmer, Felsen, Bäume, Gebäudeteile), Abbrechen von
Geländestücken ohne Halt, Rollen/Fallen, Aufprallschaden, Mitreißen von Würmern.

**Wichtig:** Die Physik muss in der festen 60-Hz-Engine deterministisch bleiben
(§2, gleiche Eingaben → gleicher Zustands-Hash) und darf die Rechenzeit pro Tick
nicht sprengen. `src/engine/match.js` hat ein Zeilenbudget (§3): neue Systeme in
eigene Dateien.

**Offene Fragen:** Wie viele lose Körper gleichzeitig? Brechen alle Geländearten
oder nur markierte Teile?
