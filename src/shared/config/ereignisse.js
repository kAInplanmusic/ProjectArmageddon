/**
 * Ereignisfassung: Naturereignisse, Unglücke und Besucher (TODO 2.13, Wunsch des Auftraggebers 2026-11-28).
 * Marke im Replay-Kopf (`config.ereignisse`, AGENTS.md §2):
 *
 *   - `EREIGNISSE_ALT` (1): keine Ereignisse. Das Feld FEHLT in jeder Datei aus der Zeit davor; der Motor holt dann keinen
 *     Zufallsstrom und greift nicht ein (bitgleich).
 *   - `EREIGNISSE_START` (2): `engine/systems/ereignisSystem.js` mit den ersten drei Ereignissen: Blondine, Gewitter, Erdbeben.
 *
 * ## Regeln der Fassung 2
 *
 * - Ab Runde `abRunde` zieht der Motor zu Rundenbeginn aus dem Zweig `EREIGNISSE` (`shared/seed.js`), ob ein Ereignis
 *   kommt (`chance`) und welches (`gewichte`). Höchstens eines je Runde.
 * - **Blondine:** trifft eine zufällige lebende Figur. Verhältnis Kuss : Auslachen = 8 : 1 (Entscheidung 2026-11-28).
 *   Kuss heilt `kussMin`–`kussMax` (nicht über die Höchstlebenspunkte), Auslachen nimmt `auslachen` (kann töten:
 *   ausdrücklicher Wunsch des Auftraggebers).
 * - **Gewitter:** `blitzMin`–`blitzMax` Blitze; jeder schlägt in den höchsten von drei gezogenen Punkten ein (Blitze
 *   suchen die Höhe), reißt einen kleinen Krater und trifft Figuren im Umkreis mit `blitzSchadenMin`–`blitzSchadenMax`.
 * - **Erdbeben:** jede lebende Figur nimmt `bebenSchaden` und wird seitlich gestoßen.
 * - **Nie tödlich bei Wetter und Beben** (wie der Hagel, `config/hagel.js`): Ein Naturereignis hat keinen Schützen; es
 *   lässt mindestens 1 Leben übrig. Die Blondine ist eine Figur mit Absicht und darf töten.
 *
 * Reine Daten, kein Zufall, keine Uhr.
 *
 * @module config/ereignisse
 */

export const EREIGNISSE_ALT = 1;
export const EREIGNISSE_START = 2;
/**
 * Fassung 3 (2026-11-28): Ein Blitz entzündet Brennbares an der Einschlagstelle (Feuersystem, Gruppe „hitze“), und das
 * Erdbeben reißt `bebenRisse` kleine Risse in die Oberfläche; wo ein Riss einen Überhang abtrennt, bricht er ab und fällt
 * (Inselsuche der Zerstörung). Fassung 2 bleibt bitgleich.
 */
export const EREIGNISSE_FEUER_RISSE = 3;
/**
 * Fassung 4 (2026-11-28): Der Heiler **Dr. Stilzchen-Rumpel** (Name: Auftraggeber) erscheint an einer zufälligen Stelle
 * am Boden und heilt alle Figuren im Umkreis `heilerRadius` um `heilerMin`–`heilerMax` (nicht über die Höchstlebenspunkte).
 */
export const EREIGNISSE_HEILER = 4;
/**
 * Fassung 5 (2026-11-28): **Starkregen.** Löscht jeden Brand (Feuersystem, Gruppe „nass“, entlang der Oberfläche) und
 * lässt an `regenTropfen` Stellen etwas Wasser auf den Boden fallen; es läuft in Mulden zusammen (Wasserfeld).
 */
export const EREIGNISSE_REGEN = 5;
/**
 * Fassung 6 (2026-11-28): **Strickoma.** Eine alte, verwirrte Landstreicherin mit Strickzeug und Gummibärchentüte taucht
 * neben einer zufälligen Figur auf. Jede Figur im Umkreis `omaRadius` bekommt eins von dreien: ein Gummibärchen
 * (+`omaGummibaer` Leben, Anteil `omaAnteile[0]`), wird eingestrickt (`omaStrickZuege` Zug ohne Bewegung, Einfrieren) oder
 * riecht ihren Mief und hustet (`omaHusten` Schaden je Zug für `omaHustenZuege` Züge).
 */
export const EREIGNISSE_STRICKOMA = 6;
/**
 * Fassung 7 (2026-11-30): **Blizzard.** Volle Windstärke aus zufälliger Richtung (bis zur nächsten Windziehung) und
 * Kälte: jede Figur unter freiem Himmel nimmt `blizzardKaelte` (nie tödlich); Höhlen und Überhänge schützen (wie Hagel).
 */
export const EREIGNISSE_BLIZZARD = 7;
/**
 * Fassung 8 (2026-12-01): **Vulkanausbruch**, nur in vulkanischen Sonderbiomen (`VULKAN_BIOME`). `vulkanBomben` Lavabomben
 * fallen auf zufällige Stellen: Krater, Brand (Feuersystem „hitze“) und `vulkanSchaden` für Figuren im Umkreis (nie tödlich).
 */
export const EREIGNISSE_VULKAN = 8;
/**
 * Fassung 9 (2026-12-01): **Rattenplage.** Ein Schwarm (`rattenMin`–`rattenMax`) rennt über `rattenStrecke` px durch die
 * Gegend einer zufälligen Figur. Figuren am Boden auf der Strecke werden mit `rattenBissChance` gebissen
 * (`rattenBissMin`–`rattenBissMax`, nie tödlich); eine Kiste auf der Strecke fressen sie auf. Der Bodenverlauf der Strecke
 * geht mit dem Ereignis an den Client, der die Ratten darauf laufen lässt.
 */
export const EREIGNISSE_RATTEN = 9;
/**
 * Fassung 10 (2026-12-01): **Besucher sind Ziele** (Entscheidung des Auftraggebers: „man kann alle Besucher töten“). Blondine,
 * Dr. Stilzchen-Rumpel und Strickoma erscheinen zu Rundenbeginn (`besucherStreuung` px neben einer zufälligen Figur), bleiben
 * die ganze Runde stehen und wirken erst **am Ende der Runde** (zum nächsten Rundenbeginn). Sie haben `besucherLeben` Leben;
 * Explosionen im Umkreis (Explosionsradius + `besucherTrefferRadius`) treffen sie mit linear abnehmendem Schaden. Wer vorher
 * getötet wird, wirkt nicht; an seiner Stelle bleibt eine zufällige Kiste als „Grabstein“. Verliert ein Besucher den Boden
 * unter den Füßen (bis zum Kartenrand kein Gelände), ist er weg, ohne Kiste. Die Ratten bleiben sofort (Schwarm, kein Ziel).
 * Günther und Cookie sind Götter: unsterblich, sie kommen und gehen nach eigenem Ratschluss (nicht Teil dieser Fassung).
 */
export const EREIGNISSE_BESUCHER = 10;
/**
 * Fassung 11 (2026-12-01): **Unglücke** (TODO 2.13h–j). Alle nie tödlich (kein Schütze).
 * - **Flugzeugabsturz:** ein Frachtflugzeug stürzt bis `flugzeugStreuung` px neben einer zufälligen Figur ab: Krater
 *   `flugzeugKrater`, Brand, `flugzeugSchadenMin`–`flugzeugSchadenMax` im Umkreis `flugzeugRadius` mit Stoß nach außen;
 *   `flugzeugKistenMin`–`flugzeugKistenMax` Kisten fallen heraus.
 * - **UFO:** zur Hälfte (`ufoEntfuehrung`) entführt es eine zufällige Figur und setzt sie an einer trockenen Stelle mindestens
 *   `ufoMinWeg` px entfernt ab; sonst stürzt es ab (Krater `ufoKrater`, `ufoSchadenMin`–`ufoSchadenMax` im Umkreis
 *   `ufoRadius`, eine Kiste).
 * - **U-Boot-Unfall:** nur, wenn die Karte Wasser hat. Es taucht an einer Wasserstelle auf und feuert mit `ubootTorpedo`
 *   einen Torpedo auf die nächste Figur (Krater `ubootKrater`, `ubootSchadenMin`–`ubootSchadenMax` im Umkreis `ubootRadius`),
 *   sonst explodiert es an der Wasserstelle (gleiche Werte).
 */
export const EREIGNISSE_UNGLUECKE = 11;
/**
 * Fassung 12 (2026-12-01): **Ereignisgewichte je Biom** (TODO 2.13f). Die Gewichte der Fassung 11 werden je Biom mit
 * `BIOM_EREIGNIS_FAKTOREN` malgenommen (0 = kommt dort nie): kein Blizzard im Vulkan, kein Regen in der Wüste, im All kein
 * Wetter und kein Flugzeug, dafür öfter UFOs; im Meer öfter U-Boote, in kalten Biomen öfter Blizzard. Biom = Sonderbiom,
 * sonst das Biom aus dem Kartencharakter (`match.biomId`). Der Vulkanausbruch kommt ab Fassung 12 auch auf dem Lavaplaneten.
 */
export const EREIGNISSE_BIOME = 12;
/**
 * Fassung 13 (2026-12-01): **Biom-Ereignisse und Biom-Besucher** (Wunsch des Auftraggebers: Unglücke und Besucher, die einzelne
 * der 20 Biome betreffen oder sich überschneiden). Sie kommen nur in den Biomen aus `BIOM_NUR`; alle übrigen Regeln wie Fassung 12.
 * - **Meteoritenschauer** (All, Planeten, Schwebinseln, Dimensionsriss, Kristallarchipel): `meteorMin`–`meteorMax` Einschläge
 *   aus dem Himmel, Krater, Brand, `meteorSchadenMin`–`meteorSchadenMax` im Umkreis `meteorRadius` (nie tödlich).
 * - **Sandsturm** (Dünen, Sandplanet, Schrott, Rostplanet): volle Windstärke und `sandsturmSchaden` für jede Figur im Freien.
 * - **Lawine** (Eiswüste, Gebirge, Eisplanet): Schnee rauscht in eine Richtung; Figuren im Freien nehmen
 *   `lawineSchadenMin`–`lawineSchadenMax` und werden mitgerissen (nie tödlich).
 * - **Sporenwolke** (Pilzwald, Dschungel, Dschungelplanet, Surreal): Gift `sporenGift` je Zug für `sporenZuege` Züge im Umkreis
 *   `sporenRadius` einer zufälligen Figur.
 * - **Kristallregen** (Kristallhöhle, -wald, -archipel, Dimensionsriss): `kristallMin`–`kristallMax` Splitter, kleine Krater,
 *   `kristallSchadenMin`–`kristallSchadenMax` (nie tödlich), getroffene Figuren frieren mit `kristallFrostChance` einen Zug ein.
 * - **Besucher** (Ziele wie in Fassung 10, wirken am Rundenende, Grabstein-Kiste): der **Yeti** (Kälte) umarmt (+`yetiUmarmung`)
 *   oder wirft Schneebälle (Einfrieren 1 Zug); die **Pilzschamanin Morchella** (Pilze, Dschungel, Surreal) braut: Heiltrank
 *   (+`schamaneHeil`, Anteil `schamaneHeilAnteil`) oder Gift; **Schrotti, der Schrotthändler** (Fabrik, Schrott, Rost, Burg)
 *   lässt `schrottKistenMin`–`schrottKistenMax` Kisten fallen.
 */
export const EREIGNISSE_BIOMWELT = 13;
/**
 * Fassung 14 (2026-12-01): **Hurrikan** (TODO 2.13c) und die **UFO-Kiste mit seltener Waffe** (2.13i). Der Hurrikan setzt volle
 * Windstärke, stößt Figuren im Freien (`hurrikanStoss`, kein Schaden) und weht liegende Kisten `hurrikanKisteMin`–
 * `hurrikanKisteMax` px in Windrichtung; kein Hurrikan dort, wo kein Wetter ist (All, Höhle, Tiefsee). Der UFO-Absturz lässt
 * eine Kiste mit epischer oder legendärer Waffe zurück.
 */
export const EREIGNISSE_HURRIKAN = 14;
/**
 * Fassung 15 (2026-12-01): **Tsunami** (TODO 2.13c). Nur auf Karten mit Wasser an mindestens `tsunamiMinStellen` Stellen
 * (Raster 24 px). Eine Flutwelle aus zufälliger Richtung türmt an jeder Wasserstelle `tsunamiHoehe` Wasserzellen auf; das
 * Wasser läuft über die Ufer und sammelt sich in Mulden. Figuren im Freien bis `tsunamiReichweite` px neben einer Wasserstelle
 * werden in Wellenrichtung gestoßen und nehmen `tsunamiSchadenMin`–`tsunamiSchadenMax` (nie tödlich).
 * Fassung 18 (TODO 2.13c): Das aufgetürmte Wasser sinkt nach 2 Zügen von selbst (versickert, `#rueckstau` im Ereignissystem);
 * Fässer und Minen in `tsunamiReichweite` werden `tsunamiObjektMin`–`tsunamiObjektMax` px mit der Welle geworfen (`objekt_bewegt`).
 */
export const EREIGNISSE_TSUNAMI = 15;
/**
 * Fassung 16 (2026-12-01): **Der Dealer** (TODO 2.13m). Ein dürrer, dummer, verpeilter Händler (kann nicht richtig reden, aber
 * dealen) macht zu Rundenbeginn einer zufälligen Figur ein Angebot, das bis zum nächsten Rundenbeginn gilt. Es gibt kein Geld;
 * bezahlt wird (Entscheidung des Auftraggebers 2026-12-01) mit Leben, einer anderen Waffe oder einer geopferten Einheit.
 * Annehmen ist eine Eingabe des Spielers (`dealer`, Server prüft):
 * - `leben`: `dealerLebenPreis` Leben (nur wer mehr hat) gegen eine epische oder legendäre Waffe;
 * - `waffe`: eine eigene abwerfbare Waffe (die aktive, sonst die erste abwerfbare) gegen eine seltene oder bessere;
 * - `opfer`: eine andere lebende Einheit des eigenen Teams stirbt (die mit den wenigsten Leben) gegen eine legendäre Waffe.
 * Ablehnen heißt nichts tun. Der Dealer ist kein Ziel und geht mit dem Ablauf des Angebots.
 */
export const EREIGNISSE_DEALER = 16;
/**
 * Fassung 17 (2026-12-02): **Direkte Treffer auf Besucher** (TODO 2.13, offener Punkt der Fassung 10). Der wartende Besucher
 * hat einen Körper (`besucherKoerperBreite` px halbe Breite, `besucherKoerperHoehe` px hoch, Füße auf dem Boden): Geschosse
 * (Kugeln, Nahkampf, Würfe) und Strahlen halten an ihm an wie an einer Figur. Ein Strahl trifft ihn mit seinem vollen
 * Schaden (Klassenfaktor und Buff wie bei Figuren), ein Geschoss detoniert an ihm; eine Explosion, deren Mitte in seinem
 * Körper liegt, trifft ihn mit vollem Schaden statt mit Abfall. Bis Fassung 16 fliegt alles durch ihn hindurch.
 */
export const EREIGNISSE_DIREKT = 17;
/**
 * Fassung 18 (2026-12-19): **Ölteppich und Lawinenschnee** (TODO 2.13j/r, offene Punkte der
 * Ereignisliste). Das U-Boot legt beim Auftauchen einen Ölteppich (`oelRadius` px um die
 * Wasserstelle) — die Explosion entzündet ihn, ein Torpedo lässt ihn liegen, bis ihn Hitze
 * später findet; er brennt aus und wird zu Asche. Die Lawine legt nach dem Rutschschlag
 * echten Schnee ins Gelände (`lawineSchneeRadius` px je Trefferstelle, sonst eine zufällige
 * Oberfläche): Überlagerung Stoff `schnee` auf festem Boden, sichtbar und begehbar.
 * Bis Fassung 17 bleibt beides aus.
 */
export const EREIGNISSE_OEL = 18;
export const EREIGNISSE_STANDARD = EREIGNISSE_OEL;
/** Fassung 16: Angebotsarten mit Gewicht. */
export const DEALER_ANGEBOTE = Object.freeze({ leben: 1, waffe: 1, opfer: 0.6 });
/** Fassung 13: Besucher, die bis zum Rundenende als Ziel stehen. */
export const ZIEL_BESUCHER_13 = Object.freeze(['blondine', 'heiler', 'strickoma', 'yeti', 'pilzschamanin', 'schrotthaendler']);
const PLANETEN = ['planet_dschungel', 'planet_eis', 'planet_lava', 'planet_rost', 'planet_sand', 'planet_stein'];
/** Fassung 13: Ereignisse, die es nur in bestimmten Biomen gibt. */
export const BIOM_NUR = Object.freeze({
  meteoritenschauer: Object.freeze(['kosmos', 'schwebinseln', 'dimensionsriss', 'kristallarchipel', ...PLANETEN]),
  sandsturm: Object.freeze(['duenen', 'planet_sand', 'schrott', 'planet_rost']),
  lawine: Object.freeze(['eiswueste', 'alpine', 'planet_eis']),
  sporenwolke: Object.freeze(['pilzwald', 'dschungel', 'planet_dschungel', 'surreal']),
  kristallregen: Object.freeze(['kristallhoehle', 'kristallwald', 'kristallarchipel', 'dimensionsriss']),
  yeti: Object.freeze(['eiswueste', 'alpine', 'planet_eis']),
  pilzschamanin: Object.freeze(['pilzwald', 'dschungel', 'planet_dschungel', 'surreal']),
  schrotthaendler: Object.freeze(['fabrik', 'schrott', 'planet_rost', 'burg']),
});
/** Fassung 12: Vulkanausbruch zusätzlich auf dem Lavaplaneten. */
export const VULKAN_BIOME_12 = Object.freeze(['vulkan', 'schlackeschmiede', 'planet_lava']);
const KEIN_WETTER = Object.freeze({ regen: 0, gewitter: 0, blizzard: 0, hurrikan: 0 });
/** Fassung 12: Faktor je Biom und Ereignis (fehlend = 1). */
export const BIOM_EREIGNIS_FAKTOREN = Object.freeze({
  // heiß und trocken
  vulkan: Object.freeze({ blizzard: 0, regen: 0.3 }),
  schlackeschmiede: Object.freeze({ blizzard: 0, regen: 0.3 }),
  planet_lava: Object.freeze({ blizzard: 0, regen: 0, uboot: 0 }),
  duenen: Object.freeze({ regen: 0, blizzard: 0, gewitter: 0.5, ratten: 0.5 }),
  planet_sand: Object.freeze({ regen: 0, blizzard: 0, ufo: 2 }),
  // kalt
  eiswueste: Object.freeze({ blizzard: 3, regen: 0.2, ratten: 0.3 }),
  planet_eis: Object.freeze({ blizzard: 3, regen: 0, ufo: 2 }),
  alpine: Object.freeze({ blizzard: 2 }),
  // nass und grün
  dschungel: Object.freeze({ regen: 2, gewitter: 1.5, blizzard: 0, ratten: 1.5 }),
  planet_dschungel: Object.freeze({ regen: 2, gewitter: 1.5, blizzard: 0, ufo: 2 }),
  pilzwald: Object.freeze({ regen: 1.5, blizzard: 0.5 }),
  deluge: Object.freeze({ regen: 1.5, uboot: 1.5 }),
  riff: Object.freeze({ uboot: 3, flugzeugabsturz: 0.5, blizzard: 0 }),
  tiefsee: Object.freeze({ ...KEIN_WETTER, uboot: 3, flugzeugabsturz: 0, erdbeben: 1.5 }),
  // unter der Erde
  kristallhoehle: Object.freeze({ ...KEIN_WETTER, flugzeugabsturz: 0, ufo: 0.3, erdbeben: 2, ratten: 1.5 }),
  caverns: Object.freeze({ erdbeben: 1.5, ratten: 1.5 }),
  // Weltraum und Seltsames
  kosmos: Object.freeze({ ...KEIN_WETTER, flugzeugabsturz: 0, ratten: 0, ufo: 3, uboot: 0 }),
  schwebinseln: Object.freeze({ erdbeben: 0.3, ufo: 1.5, uboot: 0 }),
  planet_stein: Object.freeze({ regen: 0, blizzard: 0, ufo: 2 }),
  planet_rost: Object.freeze({ regen: 0.3, blizzard: 0, ufo: 2 }),
  surreal: Object.freeze({ ufo: 3 }),
  dimensionsriss: Object.freeze({ ufo: 3, erdbeben: 1.5 }),
  kristallarchipel: Object.freeze({ uboot: 1.5 }),
  // Städte und Werke
  fabrik: Object.freeze({ ratten: 2, gewitter: 1.3 }),
  schrott: Object.freeze({ ratten: 2, flugzeugabsturz: 1.5 }),
  burg: Object.freeze({ ratten: 1.5 }),
  tempelstadt: Object.freeze({ ratten: 1.5, erdbeben: 1.3 }),
});
/** Besucher, die ab Fassung 10 als Ziel bis zum Rundenende stehen bleiben. */
export const ZIEL_BESUCHER = Object.freeze(['blondine', 'heiler', 'strickoma']);
/** Sonderbiome mit Vulkanausbruch. */
export const VULKAN_BIOME = Object.freeze(['vulkan', 'schlackeschmiede']);

export const EREIGNISSE = Object.freeze({
  abRunde: 2,
  chance: 0.3,
  gewichte: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8 }),
  /** Ab Fassung 4 kommt der Heiler dazu (eigene Tabelle, damit Fassung 2/3 ihre Ziehung behalten). */
  gewichte4: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9 }),
  /** Ab Fassung 5 kommt der Regen dazu. */
  gewichte5: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1 }),
  /** Ab Fassung 6 kommt die Strickoma dazu. */
  gewichte6: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1 }),
  /** Ab Fassung 7 kommt der Blizzard dazu. */
  gewichte7: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8 }),
  blizzardKaelte: 4,
  /** Ab Fassung 8: Vulkanausbruch (Gewicht nur in `VULKAN_BIOME`, sonst 0). */
  gewichte8: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5 }),
  /** Ab Fassung 9: Rattenplage. */
  gewichte9: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1 }),
  /** Ab Fassung 11: Unglücke (U-Boot nur mit Wasser). */
  gewichte11: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1, flugzeugabsturz: 0.6, ufo: 0.7, uboot: 0.8 }),
  flugzeugStreuung: 200,
  flugzeugKrater: 40,
  flugzeugRadius: 90,
  flugzeugSchadenMin: 30,
  flugzeugSchadenMax: 45,
  flugzeugStoss: 3,
  flugzeugKistenMin: 1,
  flugzeugKistenMax: 2,
  ufoEntfuehrung: 0.5,
  ufoMinWeg: 250,
  ufoKrater: 26,
  ufoRadius: 60,
  ufoSchadenMin: 15,
  ufoSchadenMax: 25,
  ubootTorpedo: 0.6,
  ubootKrater: 24,
  ubootRadius: 55,
  ubootSchadenMin: 20,
  ubootSchadenMax: 30,
  /** Ab Fassung 18: Ölteppich (Radius px um die Auftauchstelle des U-Boots). */
  oelRadius: 48,
  /** Ab Fassung 18: Schneefläche der Lawine (Radius px je Trefferstelle). */
  lawineSchneeRadius: 40,
  /** Ab Fassung 13: Biom-Ereignisse und Biom-Besucher (nur in `BIOM_NUR`). */
  gewichte13: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1, flugzeugabsturz: 0.6, ufo: 0.7, uboot: 0.8,
    meteoritenschauer: 1.6, sandsturm: 1.6, lawine: 1.6, sporenwolke: 1.6, kristallregen: 1.6, yeti: 1.4, pilzschamanin: 1.4, schrotthaendler: 1.4 }),
  /** Ab Fassung 14: Hurrikan. */
  gewichte14: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1, flugzeugabsturz: 0.6, ufo: 0.7, uboot: 0.8,
    meteoritenschauer: 1.6, sandsturm: 1.6, lawine: 1.6, sporenwolke: 1.6, kristallregen: 1.6, yeti: 1.4, pilzschamanin: 1.4, schrotthaendler: 1.4, hurrikan: 0.8 }),
  /** Ab Fassung 15: Tsunami (nur mit Wasser). */
  gewichte15: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1, flugzeugabsturz: 0.6, ufo: 0.7, uboot: 0.8,
    meteoritenschauer: 1.6, sandsturm: 1.6, lawine: 1.6, sporenwolke: 1.6, kristallregen: 1.6, yeti: 1.4, pilzschamanin: 1.4, schrotthaendler: 1.4, hurrikan: 0.8, tsunami: 1 }),
  /** Ab Fassung 16: Dealer. */
  gewichte16: Object.freeze({ blondine: 1, gewitter: 1, erdbeben: 0.8, heiler: 0.9, regen: 1, strickoma: 1, blizzard: 0.8, vulkanausbruch: 1.5, ratten: 1, flugzeugabsturz: 0.6, ufo: 0.7, uboot: 0.8,
    meteoritenschauer: 1.6, sandsturm: 1.6, lawine: 1.6, sporenwolke: 1.6, kristallregen: 1.6, yeti: 1.4, pilzschamanin: 1.4, schrotthaendler: 1.4, hurrikan: 0.8, tsunami: 1, dealer: 1 }),
  dealerLebenPreis: 30,
  tsunamiMinStellen: 3,
  tsunamiHoehe: 6,
  tsunamiReichweite: 220,
  tsunamiStoss: 4,
  tsunamiSchadenMin: 6,
  tsunamiSchadenMax: 12,
  tsunamiObjektMin: 60,
  tsunamiObjektMax: 180,
  hurrikanStoss: 3.5,
  hurrikanKisteMin: 80,
  hurrikanKisteMax: 220,
  meteorMin: 4,
  meteorMax: 7,
  meteorKrater: 22,
  meteorRadius: 50,
  meteorSchadenMin: 12,
  meteorSchadenMax: 22,
  sandsturmSchaden: 3,
  lawineSchadenMin: 8,
  lawineSchadenMax: 15,
  lawineStoss: 4,
  sporenRadius: 220,
  sporenGift: 3,
  sporenZuege: 2,
  kristallMin: 6,
  kristallMax: 10,
  kristallKrater: 8,
  kristallRadius: 30,
  kristallSchadenMin: 6,
  kristallSchadenMax: 10,
  kristallFrostChance: 0.3,
  yetiRadius: 220,
  yetiUmarmung: 15,
  schamaneRadius: 200,
  schamaneHeil: 20,
  schamaneHeilAnteil: 0.6,
  schrottKistenMin: 2,
  schrottKistenMax: 3,
  besucherLeben: 40,
  besucherTrefferRadius: 18,
  besucherKoerperBreite: 9,
  besucherKoerperHoehe: 32,
  besucherStreuung: 120,
  rattenMin: 6,
  rattenMax: 10,
  rattenStrecke: 640,
  rattenBissChance: 0.6,
  rattenBissMin: 2,
  rattenBissMax: 5,
  vulkanBombenMin: 3,
  vulkanBombenMax: 6,
  vulkanKrater: 20,
  vulkanRadius: 45,
  vulkanSchadenMin: 12,
  vulkanSchadenMax: 20,
  omaRadius: 140,
  omaAnteile: Object.freeze([0.55, 0.3, 0.15]),
  omaGummibaer: 5,
  omaStrickZuege: 1,
  omaHusten: 2,
  omaHustenZuege: 2,
  regenTropfen: 40,
  regenHoehe: 3,
  heilerRadius: 260,
  heilerMin: 15,
  heilerMax: 30,
  kussZuAuslachen: Object.freeze([8, 1]),
  kussMin: 10,
  kussMax: 50,
  auslachen: 69,
  blitzMin: 1,
  blitzMax: 3,
  blitzRadius: 45,
  blitzKrater: 14,
  blitzSchadenMin: 15,
  blitzSchadenMax: 25,
  bebenSchaden: 5,
  bebenStoss: 2.5,
  bebenRisse: 6,
  bebenRissRadius: 9,
});

/** Unbekannte Werte fallen auf die alte Fassung (keine Ereignisse), damit eine fremde Angabe nichts einschaltet. */
export function normalisiereEreignisse(fassung) {
  return fassung === EREIGNISSE_START || fassung === EREIGNISSE_FEUER_RISSE || fassung === EREIGNISSE_HEILER || fassung === EREIGNISSE_REGEN || fassung === EREIGNISSE_STRICKOMA || fassung === EREIGNISSE_BLIZZARD || fassung === EREIGNISSE_VULKAN || fassung === EREIGNISSE_RATTEN || fassung === EREIGNISSE_BESUCHER || fassung === EREIGNISSE_UNGLUECKE || fassung === EREIGNISSE_BIOME || fassung === EREIGNISSE_BIOMWELT || fassung === EREIGNISSE_HURRIKAN || fassung === EREIGNISSE_TSUNAMI || fassung === EREIGNISSE_DEALER || fassung === EREIGNISSE_DIREKT || fassung === EREIGNISSE_OEL ? fassung : EREIGNISSE_ALT;
}
