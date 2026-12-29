# Neue Figurenbilder (2026-12-27)

Stand: eingebaut und vom Agenten gesichtet. Die Sichtabnahme durch den Auftraggeber ist offen.
Kontaktbögen: `kontaktbogen-1.png` bis `kontaktbogen-3.png`. „–“ heißt: keine Rolle, das Spiel bewegt das Seitenbild.

## Umfang

| Gruppe | Figuren | Erzeugung |
|---|---|---|
| Neue Aktions- und Gehblätter aus dem Seitenbild | 39 | `openai/gpt-image-2` über Replicate (`figuren-neu.py`, `figuren-einbauen.py`) |
| Neu gestaltet: Sgt. Acid-Xeno, Voltclaw (`pikamon`) | 2 | Entwürfe über Replicate/Together, Posen über Together FLUX.1 Kontext (`figuren-einzelposen.py`) |
| Nur neues Aktionsblatt: Buffer-Flow Swarm, Hydra Titan-Mech, Iron-Hook Harry, Cosmic-Meditate | 4 | Together FLUX.1 Kontext, Einzelposen |

- **Sgt. Acid-Xeno:** schwarzer Perlmuttschimmer, zwei Saugnäpfe statt Armen, böser Blick (Wunsch des Auftraggebers).
- **Voltclaw:** düsteres Luchswesen mit sehr langem Schwanz und Leuchtbüschel. Die interne Kennung `pikamon` bleibt (Replays, Profile).
- **Blickrichtung:** Seitenbilder von Hyper-Link Hound, Arcology Agent, Chrome Code-Shifter, Shred-Katana Hanzmon, Tetsubo Oni-Brute
  und Buffer-Flow Swarm schauten nach links und sind gedreht.
- **Gehsperre:** `rollen.walk: false` im Manifest wirkt jetzt auch bei Zweibeinern (`figurSheets.js`).

## Gehzyklen ohne Bild-KI (Nachtrag)

Sgt. Acid-Xeno, Hydra Titan-Mech, Iron-Hook Harry, Vortex-Grabber und Voltclaw hatten keinen sauberen Gehzyklus. Er entsteht jetzt als
Gliederpuppe (`scripts/sprites-erzeugen/figuren-puppe.py`): Beinteile aus dem Seitenbild drehen sich an Hüfte, Knie und Knöchel, der Rumpf
bleibt in jedem Frame gleich. Kosten: keine. Iron-Hook Harry bekam so auch Hock- und Sprungbild, der Vortex-Grabber ein Sprungbild.

![Gehzyklen](gang-puppe.png)

## Alte Bögen nachgesichtet (Rückmeldung „Flugbilder sind schlimm“)

Ursache: Die Freigabe der „besiegt“-Bilder (2026-12-26) öffnete bei alten Bögen auch Ruhe, Hocke, Sprung und Gang, obwohl der Manifesttext
sie als gesperrt beschrieb. `freigabeFuer` sperrt diese Rollen nur bei ausdrücklichem `false`.

- 21 Figuren haben jetzt ausdrückliche Sperren (Liste und Gründe: `scripts/sprites-erzeugen/boegen-sichten.py`); das Spiel bewegt ihr Seitenbild.
- Vessel Plague-Skull, Lich-King Alistair, Scribe Necro-Silas und Banshee Beatrice: Hocke und Sprung waren vertauscht.
- Slasher Cyber-Jax, Recon-Luchs und Proxy Glitch-Hack: Flugbild auf die Größe der Figur gebracht.

## Zweites Paket: 15 weitere Gehzyklen, Blickrichtung, ungenutztes Material

- **15 Figuren laufen:** Die Figuren mit gesperrtem altem Bogen haben Gang, Hocke, Sprung und Ruhe aus der Gliederpuppe. Kurze Beine unter Robe
  oder Bauch pendeln aus einem Stück (`stummel`). Schwebendes Beiwerk (Hologramme, Talismane, Feuerstoß) bleibt im Bild.
  Freigegebene „besiegt“-Bilder sind übernommen. Decay-Spawns Flammen laufen im Gang nach unten aus, sonst lägen sie vor den Beinen.
- **Blickrichtung:** Zorg, Knochen-Karl, Talisman-Jun, Vixen Kitsune und Overlord schauten im Seitenbild nach links und zielten deshalb rückwärts.
  Sie sind gedreht (`blick-richten.py`), bei Jun, Kitsune und Overlord auch die Emotionen.
- **Zustandsbögen:** 158 sichtgeprüfte Zellen von 49 Figuren sind im Spiel (`zustand-freigeben.py`): Hilferuf unter Wasser und beim Ertrinken,
  Sieger wechseln zwischen Jubeln, Winken und Posieren. Schwimmzellen bleiben draußen: eingebranntes Wasser oder eine liegende Figur, die nicht zur Trefferfläche passt.
- **Emotionen:** „Waffenwechsel“ und „Schulterzucken“ waren gezeichnet, aber nie ausgelöst. Emotionen laufen jetzt auch über dem Seitenbild
  (Drone Theta, Recon-Luchs, Hexfang, Harbinger). Blinzeln und Schulterzucken sind gesperrt, wo das Ruhebild die Waffe trägt; sonst verschwände sie kurz.
- `charactersheets/` ist Vorlagenmaterial der Bildskripte und gehört nicht ins Spiel.

![Zweites Paket: je Zeile acht Gangbilder, Hocke, Sprung](gang-puppe-2.jpg)

## Bewusst gesperrt oder offen

- Vortex-Grabber: Ruhe, Gang und Sprung sind neu; Hocke, Treffer und Niederlage bewegt der Code am Seitenbild.
- Drone Theta behält ihr altes, gesperrtes Aktionsblatt (der Inhaltsfilter lehnte sie ab). Sie schwebt ohne Beine; das Spiel bewegt ihr Seitenbild und zeigt darüber ihre geprüften Emotionen.
- Emotionen: Buffer-Flow Swarm ganz gesperrt (Einzelinsekt statt Schwarm); falsche Jubelbilder bei elf Figuren gesperrt.
- Das Material `__zustand.webp` von Sgt. Acid-Xeno und Voltclaw zeigt noch die alte Gestalt; das Spiel lädt es nicht.

## Kosten

Replicate: 4,00 $ verbucht. Together: 61 Bilder; der Anbieter weist den Preis nicht in der Antwort aus, das Restguthaben ist aufgebraucht.

## Nachtrag 2026-12-28: die letzten vier Figuren

Datastream, Harbinger und Drone Theta haben neue Aktionsblätter aus Einzelposen (Runware FLUX.1-Kontext-dev, `figuren-einzelposen.py`).
Der Recon-Luchs bekam seine Ruhezellen ohne Bild-KI aus dem Seitenbild. Der Gang bleibt bei allen dreien gesperrt. Datastreams Hocke
bewegt der Code am Seitenbild, weil jeder Versuch Beine erfand. Harbingers Kugeln fehlen in Hocke, Treffer und Niederlage.

![Ruhe, Atem, Hocke, Sprung, Landung, Treffer, Niederlage](blaetter-2026-12-28.jpg)

## Nachtrag 2026-12-28 (2): Treffer, Niederlage und Sprung

29 Posen für 20 Figuren (Runware FLUX.1-Kontext-dev, `figuren-zellen.py`): Treffer für 20, Niederlage für 6, Sprung für 3. Das Skript
ersetzt nur diese Felder; Gang, Hocke, Ruhe und die übrigen Sperren bleiben. Je Zeile: Seitenbild, Treffer, danach Niederlage oder Sprung.

Weiter ohne eigenes Bild: Treffer und Niederlage der Ordnance Rail-Viper (eingemalte Explosion, fehlende Ketten), Hocke des
Vortex-Grabbers (Versuch ging nicht in die Knie). Dort bewegt der Code das Seitenbild. Vom Runware-Guthaben (1,32 $) sind rund 0,20 $ übrig.

![Seitenbild, Treffer, Niederlage oder Sprung](treffer-niederlage-2026-12-28.jpg)

## Nachtrag 2026-12-28 (3): alle Hilferuf- und Siegerposen

236 Zellen für 58 Figuren (CometAPI `gemini-nano-banana-3`, `figuren-viererbild.py`): 232 in den Zustandsbögen (Hilferuf im Wasser,
Jubeln, Winken, Posieren), dazu Treffer, Niederlage und Sprung der Ordnance Rail-Viper und die Hocke des Vortex-Grabbers.
Damit haben alle 81 Figuren alle vier Zustandsposen, und jeder Zweibeiner hat ein Hockbild. Bei diesen 58 Figuren kommen alle vier
Posen aus demselben Bild; ältere Zellen ohne Waffe oder Schild sind ersetzt, sonst verschwände die Waffe in der Siegerschleife.

Verworfen: Panzer mit angemalten Armen, ein Einzelkäfer statt des Schwarms und Gehzyklen für Recon-Luchs, Storm-Talon und
Synapse-Streamer (vier fast gleiche Phasen). Ohne Gehzyklus bleiben 19 Figuren: die meisten schweben, rollen oder schlängeln.
Dort bewegt der Code das Seitenbild, ebenso bei der Ruhepose der Nullpointer-Exception.

![Seitenbild, Hilferuf, Jubeln, Winken, Posieren](zustandsposen-2026-12-28.jpg)

## Nachtrag 2026-12-29: Bewegung für die letzten 19 Figuren

Kurze Videos aus dem Seitenbild (CometAPI `grok-imagine-video-1.5`, zwei Sekunden), daraus je acht Bilder (`figuren-gangvideo.py`).
Luchs, Adler, Spinne und Plague-Skull gehen, die Schlangen winden sich, der Schwarm schlägt mit den Flügeln, Schwebende und Fahrzeuge
bewegen Gewand, Schweif, Rauch oder Fahrwerk. Bei neun Figuren ohne Schritt pendelt die Bewegung, damit das Ende nicht springt.
Die Ruhe der Nullpointer-Exception kommt aus ihrem Seitenbild. Damit fehlt keiner Figur mehr ein Bild, das das Spiel abfragt.

Hinweise zur Sichtabnahme: Einige Figuren sind im Gang rund 10 % kleiner als im Stand, weil sie in Bewegung breiter sind. Der
Mörser-Bot fährt ohne den Strahl seines Seitenbilds. Kosten: 21 Videos, rund 2,90 $.

![Seitenbild und die acht Gangbilder](gang-2026-12-29.jpg)

## Nachtrag 2026-12-29 (2): weicherer Gang, gleiche Größe

68 Figuren haben Zwischenbilder (`__zwischen.webp`), der Gang läuft dort in bis zu 16 statt 8 Schritten. Bei den 19 Figuren aus Videos
sind es echte Videobilder, bei den übrigen hat RIFE 4.9 sie lokal berechnet (`figuren-zwischenbilder.py`, keine Kosten). Ausgefranste Bilder
hat die Prüfung im Werkzeug verworfen; dort bleibt das Gangbild davor stehen. Ohne Zwischenbilder: acht Pixelfiguren (harte Bilder
gehören zum Stil), Decay-Spawn (Flammen würden flackern) und vier Figuren mit zu großen Schritten.

`gangSkala` im Manifest gleicht die Größe zwischen Stand und Gang für acht Figuren aus (vorher bis 19 % zu klein oder 12 % zu groß).

![Sechs Figuren in 16 Schritten](zwischenbilder-2026-12-29.jpg)
