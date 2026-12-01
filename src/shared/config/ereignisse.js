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
export const EREIGNISSE_STANDARD = EREIGNISSE_UNGLUECKE;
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
  besucherLeben: 40,
  besucherTrefferRadius: 18,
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
  return fassung === EREIGNISSE_START || fassung === EREIGNISSE_FEUER_RISSE || fassung === EREIGNISSE_HEILER || fassung === EREIGNISSE_REGEN || fassung === EREIGNISSE_STRICKOMA || fassung === EREIGNISSE_BLIZZARD || fassung === EREIGNISSE_VULKAN || fassung === EREIGNISSE_RATTEN || fassung === EREIGNISSE_BESUCHER || fassung === EREIGNISSE_UNGLUECKE ? fassung : EREIGNISSE_ALT;
}
