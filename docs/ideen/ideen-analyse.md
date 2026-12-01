# Ideen zur Überprüfung: Analyse und verbesserte Fassung

Stand: 2026-12-01. Ergänzt `ideen-zur-ueberpruefung.md`. Allgemeine Analyse **ohne
Blick in den Code**: Annahmen über den Ist-Stand sind als solche zu prüfen.

**Rangfolge bei Widersprüchen:** Entscheidungen des Auftraggebers (Abschnitte B–D)
> Gesamtregelwerk (Abschnitt 0) > verbesserte Fassungen (1–9) > Rohfassung
(`ideen-zur-ueberpruefung.md`).

## 0. Gesamtregelwerk (Kurzfassung, konsolidiert)

**Rahmen**

- 2–6 menschliche Spieler, keine Bots. Kostenlos, nicht kommerziell, kein Shop.
- Handy und Tablet haben Vorrang: jede neue Anzeige zuerst für Touch und kleine
  Bildschirme (große Tippflächen, keine Hover-Infos, Inhalte in einklappbaren Leisten).
- Deterministisch (Seed-RNG, 60-Hz-Engine, Versionsmarke für neue Regeln), Server
  autoritativ (`AGENTS.md` §2, §6).
- Matchdauer und Sudden Death: bereits im Repo festgelegt.

**Modi:** Jeder gegen jeden (2–6) sowie Versus 2 vs 2, 3 vs 3, 2 vs 2 vs 2.
Kartengröße und Einheitenzahl (4–6) automatisch nach Spielerzahl. Teams im Versus mit
Farbfamilie, geteiltem Arsenal und geteiltem Auftragspunktekonto. Fraktions-Synergien
im Versus.

**Chaos-Regler (Lobby):** Aus / Wenig / Normal / Wahnsinn. Steuert Anzahl und Stärke
von Schaltern, Biomeffekten, Besuchern, Fallen-Kisten und die Aufstiegschance.

| System | Aus | Wenig | Normal | Wahnsinn |
|---|---|---|---|---|
| Druckschalter | keine | wenige, sichtbar | gemischt | viele, auch versteckt |
| Biom-Sonderregeln | nur Optik | abgeschwächt | voll | verstärkt |
| Besucher/Wesen | keine | selten | normal | häufig |
| Fallen-Kisten | keine | keine | selten | häufig |
| Aufstieg (Held) | aus | sehr selten | selten | häufiger |
| Geheimaufträge | an | an | an | an |

Statistiken und Erfolge zählen auf allen Stufen; Rekorde tragen die Stufe mit (entschieden).

**Elemente (8):** Explosion, Feuer, Eis, Elektro, Gift, Wasser, Kinetisch, Arkan.
Gemeinsame Tabelle für Waffen, Biome, Einheitenklassen und Heldengestalten.
Bonus/Malus ±15–25 %.

**Spielsysteme:** Druckschalter (1), Biom-Steckbriefe (2), Waffenrollen und
Seltenheit (3), Aufstieg bis Spielende mit Kryptonit-Gegenmittel (4), Geheimaufträge
mit Punkteladen (5), Kisten und Fässer nach Inhalt/Element (7), begrenzte Physik mit
Haltepunkt-Regel (9).

**Meta-Systeme:** Konto auf dem Spielserver (SQLite + Backup), 200 Erfolgskategorien ×
4 Stufen (1/3/5/10 Marken, max. 3.800), 152 Visitenkarten (alle 25 Marken),
Allzeit-Rangliste (Top 10 je Kategorie), Almanach, Killcam/Highlights, Zuschauen für
ausgeschiedene Spieler.

**Gemeinsames Fundament:** Ereignis-System, Element-Tabelle, Statistik-Ereignisse
(siehe A).

## A. Übergreifende Analyse

**Gemeinsamer Kern:** Alle neun Ideen zahlen auf denselben Leitgedanken ein:
*Chaos bleibt, aber Wissen wird belohnt.* Wer Biome, Schalter, Physik und
Waffenstärken kennt, hat einen kleinen Vorteil; wer sie nicht kennt, erlebt trotzdem
lustiges Chaos.

**Hauptrisiko: Überladung.** Neun große Systeme gleichzeitig machen das Spiel
unlesbar. Jede Runde sollte nur wenige Sondersysteme gleichzeitig aktiv haben.
Vorschlag: ein **Chaos-Regler** in der Lobby (Aus / Wenig / Normal / Wahnsinn), der
steuert, wie viele Schalter, Biomeffekte, Besucher und Heldenchancen eine Runde hat.
Turnier- und Rangspiele laufen mit festen Einstellungen.

**Lesbarkeit ist Pflicht.** Jede neue Regel braucht ein sichtbares Signal: Icon,
Farbe, kurzer Text beim ersten Auftreten. Ein Effekt, den der Spieler nicht versteht,
fühlt sich wie Willkür an, nicht wie Chaos.

**Ein gemeinsames Fundament statt neun Einzellösungen:**

1. **Ereignis-System** (Auslöser → Bedingung → Wirkung). Schalter (1), Biom-Effekte (2),
   Besucher, Heldenverwandlung (4), Auftragsprüfung (5) und Physikfolgen (9) nutzen es.
2. **Element-/Schadensart-Tabelle.** Waffen (3), Biome (2), Einheiten und Helden (4)
   lesen dieselbe Tabelle. Eine Stelle für das ganze Balancing.
3. **Statistik-Ereignisse.** Jede Aktion meldet ein Ereignis (Kill, Wurf, Kiste,
   Schalter ...). Aufträge (5) und Erfolge (6) zählen dieselben Ereignisse mit.

**Deterministik und Replays:** Alle Systeme laufen über Seed-RNG und Engine-Tick,
sonst brechen Replays. Neue Regeln bekommen eine Versionsmarke.

**Empfohlene Reihenfolge** (Fundament vor Inhalten):

| Schritt | Inhalt | Grund |
|---|---|---|
| 1 | Idee 3 (Waffen-Prüfung) + Element-Tabelle | Grundlage für Balancing aller anderen Ideen |
| 2 | Idee 8 (Modi, Teams, Farben) | Viel Spielwert, überschaubar |
| 3 | Idee 7 (Kisten/Objekte) + Ereignis-System | Fundament für 1, 2, 4, 5 |
| 4 | Idee 5 (Geheimaufträge) | Sofort spürbarer Spaß, nutzt 3 und 7 |
| 5 | Idee 1 + 2 (Schalter, Biome) | Inhalte auf dem Fundament |
| 6 | Idee 4 (Helden) | Braucht Balancing, Aufträge, Gegenmittel |
| 7 | Idee 9 (Physik) | Technisch am aufwendigsten |
| 8 | Idee 6 (Konten, Ranglisten, Visitenkarten) | Braucht Server-Speicherung und Kostenfreigabe |

---

## 1. Druckschalter: verbesserte Fassung

**Analyse:** Starke Idee für Überraschung. Risiko: rein zufällige Ereignisse fühlen
sich unfair an, wenn sie einen Spieler bestrafen, der nichts dafür kann.

**Verbesserungen:**

- **Drei Schalterarten**, optisch klar unterscheidbar:
  - *Sichtbar, bekannte Wirkung* (Symbol zeigt z. B. Teleport): taktisches Werkzeug
  - *Sichtbar, Fragezeichen*: Glücksspiel, Spieler entscheidet bewusst
  - *Versteckt*: nur durch Erkundung, Explosion oder Spezialwerkzeug sichtbar
    (z. B. „Scanner“-Werkzeug als Nutzen für Technik-Kenner)
- **Auslösen auch aus der Ferne:** durch Beschuss, herabfallende Trümmer, Fässer.
  Das verbindet Schalter mit Physik (9) und belohnt Können.
- **Gekoppelte Schalter:** zwei Schalter gleichzeitig belegen öffnet z. B. einen
  geheimen Bereich (Team-Koordination im Versus-Modus).
- **Ankündigung:** große Ereignisse (Wasserstand, Besucher) kündigen sich einen Zug
  vorher an. Gegner können reagieren, das schafft Spannung statt Willkür.
- **Abklingzeit** statt Einmalnutzung: Schalter wird nach X Zügen wieder aktiv.

**Ereigniskatalog in drei Gewichtsklassen:** klein (häufig: Kiste, Wind dreht),
mittel (Teleport, Brücke, Besucher), groß (selten: Biomwechsel, Erdbeben, Riesenwesen).

---

## 2. Biome: verbesserte Fassung

**Analyse:** Größter Inhaltsblock. 20 Biome × viele Elemente ist sehr viel Arbeit
und schwer zu balancieren. Risiko: zu viele Sonderregeln, die keiner kennt.

**Verbesserungen:**

- **Biom-Steckbrief** mit fester Struktur (je Biom gleich aufgebaut):
  - 1 Bodenregel (z. B. Eis rutscht)
  - 1 Physikwert (Schwerkraft, Wind, Wasserhöhe)
  - 2 Elementmodifikatoren (eine Schadensart stärker, eine schwächer)
  - 1–2 einzigartige Objekte oder Wesen
  - 1 Geheimnis (versteckter Bereich, Portal, seltenes Ereignis)
  So bleibt jedes Biom unterscheidbar und trotzdem lernbar.
- **Biom-Anzeige** beim Rundenstart (kurze Karte mit Regeln), jederzeit abrufbar.
- **Heilung durch Waffen** nur in klaren Fällen (Wasser in Wüste/Feuer-Biom) und mit
  sichtbarem Effekt, sonst wirkt es wie ein Fehler.
- **Biomgrenzen auf großen Karten:** riesige Karten können zwei Biome kombinieren
  (z. B. Vulkan trifft Eis). Neue Wechselwirkungen ohne neue Inhalte.
- **„Karte in der Karte“** als Portal zu einer kleinen Nebenkarte mit eigener Belohnung,
  aber Risiko (Einheit ist dort für Züge abwesend).
- **Biomübergreifende Elemente** als gemeinsamer Baukasten, damit nicht jedes Biom
  von Null gebaut wird.

---

## 3. Waffen: verbesserte Fassung

**Analyse:** Wichtigste Grundlagenarbeit. 150 Waffen sind nur balancierbar, wenn sie
in Rollen gruppiert sind; Einzelbalancing von 150 Waffen ist kaum beherrschbar.

**Verbesserungen:**

- **Rollen statt Einzelwerte:** jede Waffe gehört zu einer Rolle (Artillerie, Direktschuss,
  Flächenschaden, Bewegung, Werkzeug, Falle, Unterstützung, Chaos). Jede Rolle hat
  einen Werterahmen; Waffen variieren innerhalb.
- **Elementsystem mit acht Elementen** (entschieden: Explosion, Feuer, Eis,
  Elektro, Gift, Wasser, Kinetisch, Arkan). Klarer Kreislauf, wer gegen wen stärker ist.
- **Bonus klein halten:** Vorteil +15–25 %, Nachteil −15–25 %. Spürbar, aber nicht
  entscheidend, Chaos bleibt König.
- **Einheitenklassen im selben System:** jede der drei Klassen hat eine Rüstungsart,
  die gegen bestimmte Elemente stärker oder schwächer ist.
- **Seltenheit am Icon:** Rahmenfarbe + kleines Symbol (für Farbenblinde), fünf Stufen.
- **Seltenheit = mehr Wirkung, nicht nur mehr Schaden:** seltene Waffen haben
  Besonderheiten (Abprall, Splitter, Status), nicht bloß größere Zahlen.
- **Automatische Prüfung:** eine Waffen-Datentabelle, aus der Icon-Kennzeichnung,
  Beschreibungstext und Spielwerte erzeugt werden. Dann können sie nie auseinanderlaufen.
- **Balancing über Spieldaten:** Einsatzrate, Kill-Rate und Siegrate pro Waffe
  mitschreiben (Statistik-Ereignisse) und regelmäßig nachjustieren.

---

## 4. Helden/Götter: verbesserte Fassung

**Analyse:** Großer Wow-Moment. Risiko: ein Held entscheidet das Spiel und die
anderen Spieler haben keinen Spaß mehr.

**Verbesserungen:**

- **Name:** „Aufstieg“ (Ascension). Pro Spiel höchstens ein aufgestiegener Wurm
  gleichzeitig.
- **Mehrere Gestalten**, je mit Stärke *und* eingebauter Schwäche:
  - *Gott*: fliegt, Blitzschlag; schwach gegen Arkan
  - *Cyborg/Digital*: hohe Rüstung, Laser; schwach gegen Elektro (EMP)
  - *Titan*: riesig, viel Leben; großes Ziel, langsam
  - *Phantom*: teleportiert, ausweichend; wenig Leben
  - *Leviathan*: schwimmt, unter Wasser unverwundbar; an Land schwach
- **Gegenmittel (Kryptonit) als Kreislauf:** Steigt ein Wurm auf, erscheint sofort für
  alle Gegner eine sichtbare „Kryptonit-Kiste“ auf der Karte. Das Rennen um die Kiste
  ist das Katz-und-Maus-Spiel.
- **Kopfgeld:** Wer den Helden besiegt, erhält Geheimauftrag-Punkte (verbindet 4 und 5).
- **Dauer:** bis Spielende (entschieden). Ende nur durch Kryptonit oder Tod.
- **Auslöser bevorzugt verdient, nicht nur Glück:** z. B. Hauptpreis im Auftragssystem
  oder ein sehr seltener Schalter im passenden Biom.
- **Aufholmechanik:** Die Chance auf Aufstieg ist für das schwächste Team leicht höher.
  Das verhindert, dass der Führende auch noch Held wird.

---

## 5. Geheimaufträge: verbesserte Fassung

**Analyse:** Sehr gute Idee mit hohem Spielwert pro Aufwand. Gibt jedem Zug ein
Nebenziel. Risiko: Aufträge, die unerfüllbar sind (z. B. „Kill mit Waffe X“, ohne Waffe X).

**Verbesserungen:**

- **Jedes Team hat immer zwei Aufträge:** einen leichten und einen schweren. Ein Auftrag
  darf einmal pro Spiel getauscht werden (kostet nichts außer dem Tausch).
- **Aufträge nur, wenn erfüllbar:** Zuteilung prüft Karte, Arsenal und Lage.
- **Schwierigkeit = Punkte:** leicht 1, mittel 2, schwer 3, legendär 5.
- **Auftragsarten:** Kampf (Kill mit Bedingung), Präzision (Volltreffer, Weitschuss),
  Erkundung (Schalter, Geheimbereich), Umgebung (Physik-Kill, Fass), Überleben
  (Zug überstehen mit wenig Leben), Sabotage (gegnerische Kiste zerstören).
- **Belohnungsladen** (Einlösen statt Ende des Zuges, zu Beginn des eigenen Zuges):

| Punkte | Belohnung |
|---|---|
| 1 | zufällige Waffenkiste |
| 3 | Waffenkiste „selten“ oder höher |
| 5 | alle eigenen Einheiten auf 100 Leben |
| 7 | eigene Wahl aus drei Waffen (Draft) |
| 10 | Wiederbelebung oder Zusatzeinheit |
| 15 | Aufstiegschance (Idee 4) |

- **Spannung für die Gegner:** Gegner sehen, *dass* ein Team Punkte hat und wie viele,
  aber nicht, welcher Auftrag läuft. Gegenstrategie wird möglich.
- **Versus-Modus:** Teampartner teilen das Punktekonto.

---

## 6. Konto, Erfolge, Ranglisten, Visitenkarten: verbesserte Fassung

**Analyse:** Langzeitmotivation, aber technisch der teuerste Block: Konten,
dauerhafte Speicherung, Schutz vor Betrug, Datenschutz. Alles muss serverseitig
erfasst werden.

**Verbesserungen:**

- **Ranglisten fair halten:** Neben Gesamtwerten (begünstigen Vielspieler) auch
  Raten (Siegquote ab 50 Spielen, Schaden pro Spiel). Nur Allzeit-Rangliste, keine Saisons.
- **Ranglisten-Filter:** global, pro Fraktion, pro Modus.
- **Rekorde nur aus Server-Spielen**, Zahlen per Replay nachprüfbar (Replay = Seed + Eingaben).
  Damit sind manipulierte Rekorde ausgeschlossen.
- **Erfolge sichtbar machen:** Benachrichtigung im Spiel beim Erreichen, Fortschrittsbalken.
- **Visitenkarten erweitert:**
  - Spieler wählt aus allen freigeschalteten Karten selbst (nicht nur die höchste).
  - Zusätzlich **Titel** unter dem Namen (z. B. „Brückenbrecher“ aus dem Physik-Erfolg).
  - **Sonderkarten** für besondere Leistungen außerhalb der Marken (Allzeit-Top-10,
    alle Erfolge einer Fraktion, vollständiger Almanach), damit Profis etwas Eigenes zeigen.
  - Visitenkarte erscheint im Spiel beim Rundenstart und bei Kills im Ticker.
- **Touch:** Visitenkarte und Ranglisten als Wisch-Ansicht, Erfolgsmeldung als kurze
  Einblendung am Rand, die das Zielen nicht verdeckt.
- **Datenschutz:** Spielername als Pseudonym, keine echten Namen nötig; Konto löschbar.

---

## 7. Kisten und Objekte: verbesserte Fassung

**Analyse:** Kisten sind der Haupttreiber für Chaos und Spannung. Das Wichtigste ist
klare Optik: der Spieler muss jede Kiste sofort erkennen.

**Verbesserungen:**

- **Kistenfarben nach Inhalt:** Waffe, Munition, Heilung, Werkzeug, Überraschung.
  Seltenheit als Leuchten oder Rahmen (wie bei Waffen, Idee 3).
- **Fall-Logik:** Kisten fallen bevorzugt in Bereiche, die gerade wenig umkämpft sind,
  damit sich Wege lohnen. Seltenere Kisten fallen gefährlicher (über Wasser, am Rand).
- **Aufholmechanik:** zurückliegende Teams bekommen etwas häufiger bessere Kisten in Reichweite.
- **Fallen-Kisten** (selten): explodieren oder setzen Bienen frei. Erkennbar für
  aufmerksame Spieler an kleinen Details (Wissen wird belohnt).
- **Fässer nach Inhalt:** Explosiv (rot), Gift (grün), Öl (schwarz, macht Boden rutschig),
  Wasser (blau, löscht Feuer). Verbindet Objekte mit Elementen (3) und Physik (9).
- **Bienen und Tiere als „lebende Objekte“:** folgen einfachen Regeln (Bienen jagen den
  nächsten Wurm, fliehen vor Feuer). Gut lesbar und lustig.
- **Biomabhängige Kisten:** im Eisbiom eher Feuerwaffen, in der Wüste eher Wasser.

---

## 8. Spielmodi: verbesserte Fassung

**Analyse:** Klar und gut. Wichtig sind Lesbarkeit der Teams und faire Zugreihenfolge.

**Verbesserungen:**

- **Modusliste:** Jeder gegen jeden (2–6), Versus 2 vs 2, 3 vs 3, 2 vs 2 vs 2.
- **Automatik-Tabelle (Vorschlag):**

| Spieler | Kartengröße | Einheiten pro Team |
|---|---|---|
| 2 | klein | 6 |
| 3 | mittel | 5 |
| 4 | mittel / groß | 5 |
| 5 | groß | 4 |
| 6 | riesig | 4 |

  (Versus: Einheiten pro *Spieler* entsprechend; im Lobby-Menü überschreibbar.)
- **Zugreihenfolge im Versus:** abwechselnd Team A, Team B, Team A … und innerhalb des
  Teams rotierend, damit kein Team zweimal hintereinander zieht.
- **Farbfamilien:** Teamfarbe als Grundton, Spieler unterscheiden sich in Helligkeit;
  zusätzlich Muster/Symbol am Wurm für Farbenblinde.
- **Geteiltes Arsenal:** gemeinsame Munition, aber jeder Spieler sieht, wer was
  verbraucht hat (verhindert Streit).
- **Teamschaden** als Lobby-Option (Standard an, Chaos bleibt).
- **Ausfall eines Spielers:** Teampartner übernimmt dessen Würmer.

---

## 9. Physik: verbesserte Fassung

**Analyse:** Größtes Spaßpotential und größter technischer Aufwand. Volle
Physiksimulation ist für eine deterministische 60-Hz-Engine im Browser riskant
(Rechenzeit, Gleichheit auf allen Rechnern).

**Verbesserungen:**

- **Begrenzte Physik statt Vollsimulation:** nur markierte Objekte sind beweglich
  (Brückenteile, Bäume, Felsen, Gebäudeteile, abgebrochene Landstücke). Der Rest
  bleibt zerstörbares Gelände wie bisher.
- **Haltepunkt-Regel:** Ein Gelände- oder Objektteil ohne Verbindung zum Boden bricht
  ab und fällt. Einfach zu verstehen, einfach zu berechnen.
- **Obergrenze** gleichzeitig beweglicher Körper (z. B. 20); danach zerfallen
  Trümmer zu Staub.
- **Sichtbare Schwachstellen:** Risse, Seile, Stützpfeiler zeigen, wo etwas brechen
  kann. Dadurch wird Physik zum Rätsel, nicht zum Zufall (Wissen wird belohnt).
- **Kettenreaktionen:** fallender Felsen trifft Fass → Explosion → Brücke bricht.
  Höhepunkte, die man auch im Replay teilen will.
- **Physik-Kills belohnen:** eigene Statistik und Erfolge, Geheimaufträge der Art
  „Umgebung“ (verbindet 9 mit 5 und 6).
- **Rätselelemente:** Gegengewichte, Wippen, Seilzüge, Dämme. Biomspezifisch
  (Damm im Flussbiom, Lawine im Eisbiom).

---

## B. Grundsatzentscheidungen (Auftraggeber, 2026-12-01)

1. **Chaos-Regler:** ja, vier Stufen (Aus / Wenig / Normal / Wahnsinn). Rangspiele
   laufen mit fester Stufe.
2. **Elemente:** acht: Explosion, Feuer, Eis, Elektro, Gift, Wasser, Kinetisch, Arkan.
3. **Aufstieg (Helden):** hält standardmäßig **bis Spielende**. Beendet wird er nur
   durch das Gegenmittel (Kryptonit) oder den Tod des Helden. Die Option „X Züge“
   in Abschnitt 4 entfällt als Standard.
4. **Speicherung von Konten, Statistiken, Ranglisten:** auf dem Spielserver
   (einfache Datenbank, z. B. SQLite, beim Node-Server) mit Backup. Betrieb und
   Kosten nach §5/§7.
5. **Physik:** begrenzt auf markierte Objekte und haltlose Landstücke.

## C. Eigene Ergänzungsideen: Entscheidungen (Auftraggeber, 2026-12-01)

**Angenommen:**

- **Killcam und Highlight-Replays:** Kettenreaktionen als kurze Wiederholung, als
  Replay teilbar. Vermutlich teilweise schon eingebaut: Ist-Stand prüfen.
- **Almanach (Entdeckerbuch):** Biomregeln, Schalter, Wesen und Waffenstärken werden
  beim ersten Erleben freigeschaltet und sind nachlesbar. Erfolge für Vollständigkeit.
- **Fraktions-Synergien im Versus:** bestimmte Fraktionspaare erhalten einen kleinen
  gemeinsamen Bonus.
- **Zuschauen:** nur für ausgeschiedene Spieler (keine Gäste). Sie sehen die
  Geheimaufträge aller Teams; im Versus-Modus nur die des eigenen Teams, solange
  ein Teampartner noch spielt (kein Verraten der gegnerischen Aufträge).

**Bereits vorhanden:** Sudden Death.

**Abgelehnt:** Tagesherausforderung, Wochen-Mutatoren, Bots, Emotes/Sprüche.

## D. Weitere Rahmenbedingungen (Auftraggeber, 2026-12-01)

1. **Keine Bots.** Es spielen nur 2–6 Menschen in den genannten Modi.
2. **Keine Saisons.** Es gibt nur die Allzeit-Rangliste. In Abschnitt 6 entfallen
   Saison-Ranglisten und Saison-Sonderkarten.
3. **Kostenlos, nicht kommerziell.** Kein Shop, alle Belohnungen nur durch Spielen.
4. **Handy und Tablet: ja, vorrangig.** Alle neuen Ideen (HUD für Geheimaufträge,
   Almanach, Visitenkarten, Biom-Anzeige) zuerst für Touch und kleine Bildschirme planen.
5. **Matchdauer:** unterschiedlich, bereits im Repo hinterlegt.

## E. Ergänzungen zu den angenommenen Zusatzideen

**Almanach**

- Kapitel: Biome, Elemente, Waffen, Einheiten, Fraktionen, Wesen, Schalter, Objekte.
- Einträge erscheinen erst nach dem ersten Erleben; vorher als „???“ mit Umriss.
- Inhalt je Eintrag: Bild, eine Zeile Wirkung, Stärken/Schwächen (Element-Tabelle).
- Im Spiel per Tippen auf ein Objekt/Wesen erreichbar (Touch-Vorrang).
- Wird dauerhaft im Konto gespeichert; 1 Erfolgskategorie „Almanach vollständig“
  (z. B. 25 / 50 / 75 / 100 % der Einträge).

**Fraktions-Synergien (Versus)**

- Je Fraktionspaar höchstens ein kleiner Bonus (z. B. +10 % auf ein Element oder
  schnelleres Aufladen einer Fähigkeit). Nicht jedes Paar hat eine Synergie.
- Bei 9 Fraktionen gibt es 36 Paare; Vorschlag: 9–12 Synergien, damit sie besonders
  bleiben. Im Almanach entdeckbar.
- In der Lobby sichtbar, sobald beide Fraktionen gewählt sind.

**Killcam und Highlights**

- Auslöser: Mehrfachkill, Physik-Kettenreaktion, Kill des Helden, Aufstieg.
- Wiedergabe kurz (2–4 s), überspringbar, nicht im Zug des nächsten Spielers.
- Am Spielende „Höhepunkt des Spiels“ als Replay-Ausschnitt teilbar.
- Ist-Stand im Repo prüfen (vermutlich teilweise vorhanden).

**Zuschauen (nur ausgeschiedene Spieler)**

- Freie Kamera, Sicht auf alle Geheimaufträge; im Versus nur das eigene Team,
  solange ein Teampartner lebt.
- Kein Chat-Kanal zu noch aktiven Gegnern über das Spiel (Verraten verhindern).

## F. Nächste Schritte

1. Ist-Stand im Repo gegen Abschnitt 0 abgleichen: was ist schon da (Waffendaten,
   Seltenheit, Sudden Death, Killcam, Modi, Kartengrößen)?
2. Paket 1 nach der Reihenfolge in A planen (Waffen-Prüfung + Element-Tabelle).
3. Jedes Paket einzeln nach `AGENTS.md` §3/§4 umsetzen, prüfen und mergen.
