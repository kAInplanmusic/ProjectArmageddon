/**
 * Biomregel-Fassung: `config.biomregeln` im Replay-Kopf (QV-6, Welle 1).
 *
 * ## Warum es eine Versionsmarke gibt (AGENTS.md §2)
 *
 * Eine Biomregel verändert den Spielverlauf (hier: den Wind) und damit den Zustandshash jeder Partie, in der sie
 * wirkt. Eine alte Aufzeichnung muss dieselbe Partie ergeben wie damals:
 *
 *   - `BIOMREGELN_ALT` (1): keine Biomregeln. Das Feld FEHLT in jeder Datei aus der Zeit davor; `fromJSON` löst es auf
 *     diese Fassung auf, der Motor rechnet Bit für Bit wie vorher.
 *   - `BIOMREGELN_STROEMUNG` (2): Welle 1, Baustein A „Strömung / Windneigung" für Düne, Riff und Tiefsee.
 *   - `BIOMREGELN_SCHWERKRAFT` (3): Welle 1, Baustein B „Schwerkraftfaktor" für Kosmos, Planet, Schwebinseln
 *     und Surreal; enthält A.
 *   - `BIOMREGELN_SPLITTER` (10, Standard): Splitter (Welle 3, Baustein D, TODO 2.6): Splitter spröder Stoffe, die ins Freie fliegen,
 *     verletzen Figuren in der Nähe; Splitter, die spröden Stoff treffen, brechen ihn weiter (eine Stufe). `SPLITTER_REGEL`. Enthält 9.
 *   - `BIOMREGELN_BODEN` (9): Bodenwirkung (Welle 3, Baustein C, TODO 2.6): Das Gehtempo hängt am Stoff unter den Füßen
 *     (`bremst` der Stoffliste, halb wirksam, `BODENWIRKUNG`). Enthält alles aus 8.
 *   - `BIOMREGELN_TREIBSAND` (8): Treibsand (`quicksand`, TODO 2.2) wirkt: kein Ertrinken, seitlich stark
 *     gebremst, langsames Einsinken; heraus kommt man springend. Enthält alles aus 7.
 *   - `BIOMREGELN_STURZFLUT` (7): Wasserlauf-Ausbau 2 (TODO 2.1): Wasser fließt viermal so schnell
 *     (`WASSERLAUF_STURZFLUT.teilschritte`), die Strömung schiebt stärker; ein Dammbruch spült Figuren fort oder drückt sie an
 *     Hindernisse, tiefes Wasser ertränkt. Gemessen mit `scripts/messung-wasserlauf.mjs`; enthält A, B, E, Wasserlauf, Treiben.
 *   - `BIOMREGELN_TREIBEN` (6): Wasserlauf-Ausbau, auch Kisten und Bodenobjekte (Minen, Fässer) treiben mit der Strömung;
 *     enthält A, B, E und den Wasserlauf.
 *   - `BIOMREGELN_WASSERLAUF` (5): Welle 2, Wasserlauf: Wasser fließt nach Zerstörung nach (Grundwasser), die Strömung
 *     schiebt Figuren; enthält A, B und E.
 *   - `BIOMREGELN_WASSER` (4): Welle 2, Baustein E (Gefahrenwasser: Lava, Gift, Leere, Schlamm); enthält A und B.
 *
 * ## Strömung (Baustein A)
 *
 * Der Wind wird weiter je Zug aus seinem eigenen Seed-Zweig gewürfelt — die Anzahl der gezogenen Zufallswerte ändert
 * sich NICHT. Die Biomregel verschiebt nur den Wertebereich: Der gewürfelte Wert wird so gestaucht und um die
 * Strömung versetzt, dass das Ergebnis im Bereich ±`MAX_WIND` bleibt (jede Stelle, die den Wind liest, sieht weiter
 * denselben Bereich). Beispiel Düne (Anteil 0,5, Richtung rechts): Der Wind liegt zwischen 0 und `MAX_WIND` statt
 * zwischen −`MAX_WIND` und `MAX_WIND`, im Schnitt also halb so stark wie das Maximum nach rechts.
 *
 * Die Richtung ist je Partie fest und folgt dem Basis-Seed (gerade = rechts, ungerade = links). So begünstigt ein Biom
 * über viele Partien keine Seite, und die Richtung ist reproduzierbar, ohne einen Zufallswert zu ziehen.
 *
 * Die Anteile sind ERSTE ANSÄTZE, nicht balanciert (Messung: `npm run balance:biome`, Spieltest QV-4 steht aus).
 *
 * Reine Daten und Rechenvorschriften, kein Zufall, keine Uhr.
 *
 * @module config/biomregeln
 */

export const BIOMREGELN_ALT = 1;
export const BIOMREGELN_STROEMUNG = 2;
export const BIOMREGELN_SCHWERKRAFT = 3;
export const BIOMREGELN_WASSER = 4;
export const BIOMREGELN_WASSERLAUF = 5;
export const BIOMREGELN_TREIBEN = 6;
export const BIOMREGELN_STURZFLUT = 7;
export const BIOMREGELN_TREIBSAND = 8;
export const BIOMREGELN_BODEN = 9;
export const BIOMREGELN_SPLITTER = 10;
/**
 * Fassung 11 (2026-12-01, TODO 2.12a Schritt A, Entscheidung des Auftraggebers): **Schwebekarten mit schwacher Atmosphäre.**
 * Schwebinseln, Kosmos und Surreal ziehen nur noch mit 0,1 bis 0,3 der normalen Schwerkraft (`BIOM_SCHWERKRAFT_SCHWACH`):
 * Schwebinseln und Kosmos je Partie fest aus dem Seed, Surreal wechselt weiter je Runde. Planeten bleiben (0,85; die Anziehung
 * zur Mitte folgt in Schritt B/C, `docs/auftraege/schwerkraft-rund.md`). Fassung 10 bleibt bitgleich.
 */
export const BIOMREGELN_SCHWACH = 11;
/**
 * Fassung 12 (2026-12-01, TODO 2.12a Schritt B): **Geschosse zur Mitte** auf Planetenkarten (`shared/schwerkraftMitte.js`):
 * Die Schwerkraft der Geschosse zeigt zum Schwerpunkt der Startkarte (Stärke wie bisher, Faktor der Biomregel inklusive).
 * Figuren fallen noch nach unten (Schritt C). Fassung 11 bleibt bitgleich.
 */
export const BIOMREGELN_MITTE = 12;
/**
 * Fassung 13 (2026-12-01, TODO 2.12a Schritt C1): **Figuren stehen auf dem Planeten.** Auf Planetenkarten fallen, landen und
 * stehen Figuren entlang der Schwerkraft zur Mitte; Sprünge gehen nach „oben“ (von der Mitte weg), seitlich entlang der
 * Tangente (`engine/planetFigur.js`). Gehen, Zielwinkel und Drehen im Bild folgen. Fassung 12 bleibt bitgleich.
 */
export const BIOMREGELN_FIGUR = 13;
/**
 * Fassung 14 (2026-12-02, TODO 2.12a Schritt C3): **Zielen relativ zur Oberfläche.** Auf Planetenkarten nimmt der Motor
 * Schusswinkel aus dem ganzen Kreis (−π bis π) an; der Client stellt den Winkel relativ zur Tangente ein (0° = waagrecht
 * zur Oberfläche) und schickt den Weltwinkel. Auf allen anderen Karten bleibt es bei 0 bis π. Fassung 13 bleibt bitgleich.
 */
export const BIOMREGELN_ZIELEN = 14;
/**
 * Fassung 15 (2026-12-02, TODO 2.12a): **Kisten rund um den Planeten.** Auf Planetenkarten landen die Rundenkisten nicht
 * mehr nur oben, sondern überall auf der Oberfläche: dieselbe Ziehung wählt einen Punkt am Kartenrand, von dort geht es
 * geradewegs zur Mitte bis zum ersten festen Punkt (`planetBodenpunkt`, nur `+ − · /` und `sqrt`). Ebenso Minen, Fässer,
 * Biomobjekte und Druckplatten des Kartenaufbaus und abgeworfene Fässer (`freierPlatz` mit `planetPunkt`). Fassung 14 bleibt bitgleich.
 */
export const BIOMREGELN_RUNDUM = 15;
/**
 * Fassung 16 (2026-12-02, TODO 2.5): **Glätte auf Eis.** Auf rutschigem Boden (Stoff mit `reibung` unter `GLAETTE.schwelle`:
 * Eis, Klareis, Gletschereis, Eisader …) braucht die Figur Anlauf (das Tempo wächst je Takt um `anlauf` des Rests) und rutscht
 * nach dem Loslassen weiter (je Takt `verlust` + `verlustJeReibung · reibung` weniger), auch über Kanten hinaus. Auf anderem
 * Boden bleibt das Gehen wie in Fassung 15 (bitgleich, solange niemand auf Eis steht).
 */
export const BIOMREGELN_GLAETTE = 16;
/**
 * Fassung 17 (2026-12-02, Wunsch des Auftraggebers): **Fallschaden je Boden.** Der Fallschaden wird mit dem Faktor des Stoffs am
 * Landepunkt multipliziert (`AUFPRALL_BODEN`, `shared/aufprallBoden.js`): weicher Boden (Sand, Schnee, Moos, Humus) und Erde
 * dämpfen, harter Stein, Beton und Metall verstärken. Schwelle und Wasser bleiben. Fassung 16 bleibt bitgleich.
 */
export const BIOMREGELN_AUFPRALL = 17;
/**
 * Fassung 18 (2026-12-02, Wunsch des Auftraggebers): **Wind verweht Sand, Wasser spült ihn fort.** Zu jedem Zugbeginn trägt der
 * Wind lose Oberfläche (`SANDWEHE.stoffe`) ein Stück in Windrichtung, im Sandsturm mehr; fließendes Wasser trägt Sand aus seinem
 * Bett stromab (`SANDWEHE.wasch`, `engine/sandWehe.js`). Nicht auf Planeten (dort zeigt
 * die Schwerkraft zur Mitte). Fassung 17 bleibt bitgleich.
 */
export const BIOMREGELN_WEHE = 18;
/**
 * Fassung 19 (2026-12-02, Wunsch des Auftraggebers): **Einsturz unter Last.** Zu jedem Zugbeginn gibt dünner Boden unter einer
 * stehenden Figur nach (höchstens `LAST.duenn` px dick, Holz `LAST.duennHolz`, darunter Luft): ein kleiner Krater unter den Füßen;
 * ein abgetrenntes Stück stürzt samt Figur (`engine/lastBruch.js`). Nicht auf Planeten. Fassung 18 bleibt bitgleich.
 */
export const BIOMREGELN_LAST = 19;
/**
 * Fassung 20 (2026-12-02, TODO 2.5 „Sumpf: langsamer, einsinken“): **Sumpfschlamm wird Moor** (`MOOR`). Wie im Treibsand hält der
 * Schlamm fest (seitlich gebremst, langsames Einsinken, Springen trägt heraus); Schaden nur mit dem Kopf unter der Oberfläche und
 * weniger als zuvor (6 statt 14 Leben je Sekunde). Fassung 19 bleibt bitgleich.
 */
export const BIOMREGELN_MOOR = 20;
/**
 * Fassung 21 (2026-12-18, TODO 2.12a „Offen: Seil, Geschütze, geworfene Minen, Ereignis-Kisten radial“): **Alles, was auf
 * dem Boden steht, liegt auf dem Planeten.** Geschütze (`freierPlatz` mit `planetPunkt`), geworfene Minen und abgelegte
 * Fässer der Waffe (`wirf`/`setzeAn`) suchen ihren Platz radial, Kisten der Rundenereignisse (Flugzeugabsturz,
 * Schrotthändler) landen über `kistenY` auf der Oberfläche, und das Seil schwingt um die Kartenmitte statt nach unten
 * (`pendelSchritt` mit `zentrum`, nur `+ − · /` und `sqrt`). Fassung 20 bleibt bitgleich; noch nicht Standard — erst
 * Bot-Messung (Schritt D) und Sichtabnahme.
 */
export const BIOMREGELN_RUNDUM_2 = 21;
/**
 * Gilt der radiale Boden aus Fassung 21? Bewusst nicht „ab 21“: Die Fassungen 22 und 23 wurden Standard, bevor 21
 * abgenommen war, und schalten sie nicht mit ein. Freigegeben ist sie seit Fassung 24.
 */
export function planetRundum2(fassung) { return fassung === BIOMREGELN_RUNDUM_2 || planetBoden(fassung); }
/**
 * Fassung 22 (2026-12-22): **Aus Treibsand und Moor kann man herausspringen.** Der Hinweistext versprach es, aber der erste
 * Sprung eines Zuges verlangte festen Boden; wer versank, saß fest. Jetzt trägt der zähe Boden den normalen Sprung wie fester
 * Grund (volle Kraft, kein Luftsprung-Zuschlag); der Rückwärtssalto geht weiter nur vom Boden. Ohne Fassung 21 (oben).
 */
export const BIOMREGELN_STRAMPELN = 22;
/**
 * Fassung 23 (2026-12-26, EndSSOT 2.5): **Kristall unter der Deckschicht splittert mit.** Bisher zählte nur der häufigste Stoff am
 * Einschlag; in Kristallwald, -höhle und -archipel liegt Kristall als Ader unter Moos, Schnee oder Fels, deshalb splitterte dort
 * fast nichts (0 bis 2 Splitter je Partie). Jetzt genügt spröder Stoff (`bruechig` ab `ketteAb`) an mindestens `adernAb` von neun
 * Messpunkten im Krater. Nur in den Biomen `ADER_BIOME`. Fassung 22 bleibt bitgleich.
 */
export const BIOMREGELN_ADERN = 23;
/**
 * Fassung 24 (2026-12-26, EndSSOT 2.12a): **Auf dem Planeten zieht alles zur Mitte.** Schaltet die Regeln der Fassung 21 ein
 * (Seil, Geschütze, Minen, Ereignis-Kisten) und schließt ihre Lücken (`engine/planetBoden.js`): Geschütze und geworfene Minen
 * liegen neben der Figur statt irgendwo am Planeten, Geschütze zielen im Bild ihrer Oberfläche, abgeworfene Waffen fliegen und
 * landen zur Mitte, Kisten, Geschütze, Minen und Fässer sacken nach einem Krater zur Mitte (vorher fielen sie an Flanke und
 * Unterseite aus der Karte), abgetrennte Geländestücke ebenso. Karten ohne Planeten und Fassung 23 bleiben bitgleich.
 */
export const BIOMREGELN_PLANETBODEN = 24;
/** Gelten die Planetenregeln der Fassung 24? */
export function planetBoden(fassung) { return fassung >= BIOMREGELN_PLANETBODEN; }
export const BIOMREGELN_STANDARD = BIOMREGELN_PLANETBODEN;
/** Fassung 19: Dicke, ab der Boden trägt (px), und Kraterradius des Nachgebens. */
export const LAST = Object.freeze({
  duenn: 4, duennHolz: 6, radius: 7,
  name: 'Morsche Brücken', text: 'Dünne Brücken und Überhänge geben unter einer Figur nach, wenn ein neuer Zug beginnt.',
});
/** Fassung 18: Sandverwehung (siehe `BIOMREGELN_WEHE`). */
export const SANDWEHE = Object.freeze({
  stoffe: Object.freeze(['sand', 'feinsand', 'asche', 'pulverschnee', 'regolith_staub']),
  abAnteil: 0.5, starkAb: 0.85, sturmTiefe: 5, weiteMin: 6, weiteJeAnteil: 18, maxPixel: 4000,
  /** Wasser spült Sand: alle `alle` Takte trägt fließendes Wasser (Pegel ab `pegel`, Strömung ab `fluss`) das oberste Sandpixel des Betts `weite` px stromab. */
  wasch: Object.freeze({ alle: 30, pegel: 0.5, fluss: 0.08, weite: 6, maxPixel: 800 }),
  name: 'Flugsand', text: 'Starker Wind verweht losen Sand, Asche und Pulverschnee; im Sandsturm wandern ganze Dünen. Fließendes Wasser spült Sand fort.',
});
/** Fassung 17: Faktor auf den Fallschaden nach Härte des Landestoffs, Ausnahmen je Stoff. */
export const AUFPRALL_BODEN = Object.freeze({
  haerte: Object.freeze({ weich: 0.6, normal: 1, hart: 1.3, sehr_hart: 1.45, unzerstoerbar: 1.45 }),
  stoffe: Object.freeze({ erde: 0.75, lehmige_erde: 0.75, kontaminierte_erde: 0.75, verdichteter_sand: 0.8, wurzeln: 0.85, organische_tragwurzeln: 0.85 }),
  name: 'Harter Boden', text: 'Stürze auf Stein, Beton und Metall tun mehr weh, auf Sand, Erde und Waldboden weniger.',
});
/** Fassung 16: Glätte (siehe `BIOMREGELN_GLAETTE`). */
export const GLAETTE = Object.freeze({
  schwelle: 0.3, anlauf: 0.06, verlust: 0.02, verlustJeReibung: 0.1, stopp: 0.05,
  name: 'Glatteis', text: 'Unter dem Schnee liegt Eis. Auf freiem Eis braucht man Anlauf und rutscht nach dem Loslassen weiter, auch über Kanten.',
});
/** Fassung 11: schwache Schwerkraft der Schwebekarten (Spanne; `jeRunde` = in jeder Runde neu gezogen). */
export const BIOM_SCHWERKRAFT_SCHWACH = Object.freeze({
  schwebinseln: Object.freeze({ spanne: Object.freeze([0.1, 0.3]), jeRunde: false, name: 'Kaum Atmosphäre', text: 'Auf den Schwebinseln gibt es kaum Luft: Sprünge tragen weit, Geschosse fliegen fast gerade.' }),
  kosmos: Object.freeze({ spanne: Object.freeze([0.1, 0.3]), jeRunde: false, name: 'Fast schwerelos', text: 'Im Kosmos ist man fast schwerelos: Sprünge tragen weit, Geschosse fliegen fast gerade.' }),
  surreal: Object.freeze({ spanne: Object.freeze([0.1, 0.3]), jeRunde: true, name: 'Schwebende Schwerkraft', text: 'Im Surrealen ist die Schwerkraft schwach und ändert sich mit jeder Runde.' }),
});

/** Unbekannte Werte fallen auf den Standard; das Fehlen im Replay-Kopf löst `fromJSON` auf ALT auf. */
export function normalisiereBiomregeln(fassung) {
  return fassung === BIOMREGELN_ALT || fassung === BIOMREGELN_STROEMUNG || fassung === BIOMREGELN_SCHWERKRAFT
    || fassung === BIOMREGELN_WASSER || fassung === BIOMREGELN_WASSERLAUF || fassung === BIOMREGELN_TREIBEN
    || fassung === BIOMREGELN_STURZFLUT || fassung === BIOMREGELN_TREIBSAND || fassung === BIOMREGELN_BODEN || fassung === BIOMREGELN_SPLITTER || fassung === BIOMREGELN_SCHWACH || fassung === BIOMREGELN_MITTE || fassung === BIOMREGELN_FIGUR || fassung === BIOMREGELN_ZIELEN || fassung === BIOMREGELN_RUNDUM || fassung === BIOMREGELN_GLAETTE || fassung === BIOMREGELN_AUFPRALL || fassung === BIOMREGELN_WEHE || fassung === BIOMREGELN_LAST || fassung === BIOMREGELN_MOOR || fassung === BIOMREGELN_RUNDUM_2 || fassung === BIOMREGELN_STRAMPELN || fassung === BIOMREGELN_ADERN || fassung === BIOMREGELN_PLANETBODEN
    ? fassung : BIOMREGELN_STANDARD;
}

/**
 * Biome mit Strömung. `anteil` = Betrag der Verschiebung als Anteil von `MAX_WIND` (0 bis 1, ausschließlich 1).
 */
export const BIOM_STROEMUNG = Object.freeze({
  duenen: Object.freeze({ anteil: 0.5, name: 'Sandsturm', text: 'Der Wind treibt in dieser Wüste fast immer in eine Richtung.' }),
  riff: Object.freeze({ anteil: 0.35, name: 'Riffströmung', text: 'Die Strömung am Riff schiebt Geschosse zur Seite.' }),
  tiefsee: Object.freeze({ anteil: 0.5, name: 'Tiefseestrom', text: 'Ein starker Strom treibt Geschosse in der Tiefsee seitwärts.' }),
});

/**
 * Die Strömung einer Partie oder `null`.
 *
 * @param {string|null} biom - aufgelöstes Sonderbiom (`match.sonderbiom`)
 * @param {number} fassung - Biomregel-Fassung
 * @param {number} basisSeed - Basis-Seed der Partie (bestimmt die Richtung)
 * @param {number} maxWind - größter Betrag des Windes (`MAX_WIND`)
 * @returns {{drift:number, richtung:1|-1, name:string, text:string}|null}
 */
export function stroemungFuer(biom, fassung, basisSeed, maxWind) {
  if (fassung < BIOMREGELN_STROEMUNG || !biom) return null;
  const regel = BIOM_STROEMUNG[biom];
  if (!regel) return null;
  const richtung = Math.abs(Math.trunc(Number(basisSeed) || 0)) % 2 === 0 ? 1 : -1;
  return { drift: richtung * regel.anteil * maxWind, richtung, name: regel.name, text: regel.text };
}

/**
 * Versetzt einen gewürfelten Windwert um die Strömung, ohne den Bereich ±`maxWind` zu verlassen.
 *
 * `roh * (maxWind − |drift|) / maxWind + drift`: bei roh = ±maxWind landet das Ergebnis bei drift ± (maxWind − |drift|),
 * also genau zwischen `−maxWind + 2·|drift|` und `maxWind` (für drift > 0).
 *
 * @param {number} roh - gewürfelter Wert (±`maxWind`)
 * @param {number} drift - Verschiebung (±)
 * @param {number} maxWind
 * @returns {number}
 */
export function verschiebeWind(roh, drift, maxWind) {
  return roh * (maxWind - Math.abs(drift)) / maxWind + drift;
}

/**
 * Schwerkraft (Baustein B, ab Fassung 3): ein Faktor auf die Schwerkraft ALLER Geschosse der Partie.
 *
 * Er wird beim Abschuss mit dem Waffenfaktor (`gravityScale`) multipliziert, also an der einen Stelle, an der ein
 * Projektil seine Fluggrößen bekommt; Vorschau, Geschütz und Client-Vorhersage rechnen mit demselben Faktor.
 *
 * `faktor` ist ein fester Wert; `spanne` ([min, max]) bedeutet „je Runde aus dem Seed" (Surreal). Die Ziehung benutzt
 * KEINEN Zufallsstrom (sonst änderte sie die Folge der übrigen Würfe), sondern eine reine Mischung aus Basis-Seed und
 * Rundennummer — Server und Client kommen so ohne Austausch auf denselben Wert.
 *
 * Die Faktoren sind ERSTE ANSÄTZE, nicht balanciert.
 */
export const BIOM_SCHWERKRAFT = Object.freeze({
  kosmos: Object.freeze({ faktor: 0.6, name: 'Geringe Schwerkraft', text: 'Im Kosmos fliegen Geschosse hoch und weit.' }),
  schwebinseln: Object.freeze({ faktor: 0.75, name: 'Dünne Luft', text: 'Auf den Schwebinseln ist die Schwerkraft schwächer, die Bögen werden höher.' }),
  planet: Object.freeze({ faktor: 0.85, name: 'Leichter Planet', text: 'Dieser Planet zieht etwas schwächer, Geschosse fliegen etwas weiter.' }),
  surreal: Object.freeze({ spanne: Object.freeze([0.7, 1.3]), name: 'Wechselnde Schwerkraft', text: 'Im Surrealen ändert sich die Schwerkraft mit jeder Runde.' }),
});

/** Schlüssel der Tabelle für ein aufgelöstes Biom (`planet_eis` … gehören zu `planet`). */
function schwerkraftSchluessel(biom) {
  return typeof biom === 'string' && biom.startsWith('planet_') ? 'planet' : biom;
}

/** Reine Mischung (Ganzzahl-Hash) → Zahl in [0, 1). */
function mische(seed, runde) {
  let h = (Math.trunc(Number(seed) || 0) ^ Math.imul(Math.trunc(Number(runde) || 0) + 1, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Die Schwerkraftregel einer Partie in der gegebenen Runde oder `null` (dann gilt Faktor 1).
 *
 * @param {string|null} biom - aufgelöstes Sonderbiom
 * @param {number} fassung - Biomregel-Fassung
 * @param {number} basisSeed
 * @param {number} runde - Rundennummer (ab 1)
 * @returns {{faktor:number, jeRunde:boolean, name:string, text:string}|null}
 */
export function schwerkraftFuer(biom, fassung, basisSeed, runde = 1) {
  if (fassung < BIOMREGELN_SCHWERKRAFT || !biom) return null;
  const schwach = fassung >= BIOMREGELN_SCHWACH ? BIOM_SCHWERKRAFT_SCHWACH[biom] : null;
  if (schwach) {
    const [min, max] = schwach.spanne;
    const faktor = Math.round((min + (max - min) * mische(basisSeed, schwach.jeRunde ? runde : 1)) * 100) / 100;
    return { faktor, jeRunde: schwach.jeRunde, name: schwach.name, text: schwach.text };
  }
  const regel = BIOM_SCHWERKRAFT[schwerkraftSchluessel(biom)];
  if (!regel) return null;
  if (regel.spanne) {
    const [min, max] = regel.spanne;
    const faktor = Math.round((min + (max - min) * mische(basisSeed, runde)) * 100) / 100;
    return { faktor, jeRunde: true, name: regel.name, text: regel.text };
  }
  return { faktor: regel.faktor, jeRunde: false, name: regel.name, text: regel.text };
}

/**
 * Stärkster Schwerkraftfaktor, den die Regel in einer Partie erreichen kann (1 ohne Regel).
 *
 * Für Prüfungen, die für ALLE Runden gelten müssen (Erreichbarkeit beim Kartenstart, TODO 2.4): Bei einer Spanne
 * (Surreal 0,7 bis 1,3) zählt der Höchstwert, denn die stärkste Schwerkraft gibt die kürzeste Wurfweite.
 * Liest keinen Seed; ändert nichts am Spielverlauf.
 * @param {string|null} biom
 * @param {number} fassung
 * @returns {number}
 */
export function schwerkraftHoechstwert(biom, fassung) {
  if (fassung < BIOMREGELN_SCHWERKRAFT || !biom) return 1;
  if (fassung >= BIOMREGELN_SCHWACH && BIOM_SCHWERKRAFT_SCHWACH[biom]) return BIOM_SCHWERKRAFT_SCHWACH[biom].spanne[1];
  const regel = BIOM_SCHWERKRAFT[schwerkraftSchluessel(biom)];
  if (!regel) return 1;
  return regel.spanne ? regel.spanne[1] : regel.faktor;
}

/**
 * Gefahrenwasser (Baustein E, ab Fassung 4): Schaden je Sekunde für eine tief untergetauchte Figur.
 *
 * Bis Fassung 3 galt für jedes Wasser dasselbe Ertrinken (9 LP/s); `hazard` in `config/scenery.js` war nur
 * beschriftet, kein Leser (FUND 2026-09-27). Jetzt ersetzt dieser Wert die 9 LP/s in genau diesen Wasserarten.
 * Treibsand (`snare`) bis Fassung 7 NICHT umgesetzt (er ertränkte wie Wasser); ab Fassung 8 siehe `TREIBSAND`.
 * Erste Ansätze, nicht balanciert.
 */
export const WASSER_SCHADEN = Object.freeze({
  lava: Object.freeze({ schaden: 16, name: 'Lava', text: 'Lava verbrennt: Wer hineinfällt, verliert schnell Leben.' }),
  poison: Object.freeze({ schaden: 13, name: 'Giftbrühe', text: 'Giftbrühe ätzt: Wer hineinfällt, verliert schnell Leben.' }),
  void: Object.freeze({ schaden: 11, name: 'Galaktisches Nichts', text: 'Das Nichts saugt Leben: Wer hineinfällt, verliert schnell Leben.' }),
  acid: Object.freeze({ schaden: 13, name: 'Säure', text: 'Säure ätzt: Wer hineinfällt, verliert schnell Leben.' }),
  swamp_sludge: Object.freeze({ schaden: 14, name: 'Sumpfschlamm', text: 'Im Schlamm erstickt man schneller als im Wasser.' }),
});

/**
 * @param {string|null|undefined} wasserId - Wasserart der Szene (`scenery.waterId`)
 * @param {number} fassung - Biomregel-Fassung
 * @returns {{schaden:number, name:string, text:string}|null} `null` = normales Ertrinken
 */
export function wasserWirkungFuer(wasserId, fassung) {
  if (fassung < BIOMREGELN_WASSER || !wasserId) return null;
  if (fassung >= BIOMREGELN_TREIBSAND && wasserId === 'quicksand') return TREIBSAND;
  if (fassung >= BIOMREGELN_MOOR && wasserId === 'swamp_sludge') return MOOR;
  return WASSER_SCHADEN[wasserId] ?? null;
}

/**
 * Treibsand (ab Fassung 8, TODO 2.2): `config/scenery.js` beschrieb `quicksand` seit jeher als „kein Schaden, aber die
 * Figur kommt kaum voran" (`hazard.kind = 'snare'`, `factor` 0,25); der Motor ließ die Figur darin ertrinken wie im
 * Wasser. Jetzt: `schaden` 0 (kein Ertrinken), `bremse` = Faktor auf das seitliche Tempo je Takt (aus `hazard.factor`),
 * `sinken` = Faktor auf das Fallen je Takt (langsames Einsinken). Aufwärts bleibt frei: Ein Sprung trägt heraus.
 * Erste Ansätze; gemessen in `tests/biomregeln-treibsand.test.js`.
 */
export const TREIBSAND = Object.freeze({
  schaden: 0, bremse: 0.25, sinken: 0.5,
  name: 'Treibsand', text: 'Treibsand hält fest: Man ertrinkt nicht, kommt aber kaum voran. Springen hilft heraus.',
});

/** Fassung 20: Moor (Sumpfschlamm) — hält fest wie Treibsand, schwächer; Schaden nur untergetaucht, 6 je Sekunde. */
export const MOOR = Object.freeze({
  schaden: 6, bremse: 0.5, sinken: 0.6,
  name: 'Moor', text: 'Das Moor hält fest: Man kommt langsam voran und sinkt ein. Springen hilft heraus, untergetaucht erstickt man.',
});

/** Die Bremswirkung des Treibsands (ab Fassung 20 auch des Moors) für die Szene, oder `null` (keins davon oder ältere Fassung). */
export function treibsandFuer(wasserId, fassung) {
  const w = wasserWirkungFuer(wasserId, fassung);
  return w === TREIBSAND || w === MOOR ? { bremse: w.bremse, sinken: w.sinken } : null;
}

/**
 * Wasserlauf (ab Fassung 5). Bis Fassung 4 wurde das Wasserfeld im Spiel nie weitergerechnet: Wasser stand still, außer
 * ein Einschlag verdrängte es. Jetzt fließt es nach jeder Zerstörung nach (`WaterField.stepAktiv`, nur an der bewegten
 * Stelle), bis es zur Ruhe kommt. Dünnes Wasser (unter der Ertrinkungsschwelle, `DROWN_LEVEL`) ist Grundwasser: es
 * schiebt Figuren in Fließrichtung, ertränkt aber nicht; erst tiefes Wasser ertränkt wie bisher.
 *
 * `schub`: Geschwindigkeitszuwachs je Takt je Einheit Strömung (Zellen je Schritt, etwa 0 bis 0,5). Erster Ansatz.
 */
export const WASSERLAUF = Object.freeze({
  schub: 0.6,
  name: 'Wasserlauf',
  text: 'Zerstörtes Land lässt Wasser fließen: Die Strömung schiebt Figuren mit, dünnes Wasser ertränkt nicht.',
});

/** Gilt der Wasserlauf in dieser Fassung? */
export function wasserlaufAktiv(fassung) {
  return fassung >= BIOMREGELN_WASSERLAUF;
}

/**
 * Sturzflut (ab Fassung 7, TODO 2.1). Messung `scripts/messung-wasserlauf.mjs` (Dammbruch in einer Rinne, 30 s):
 * Mit Fassung 5/6 (1 Teilschritt, Schub 0,6) kroch die Wasserfront etwa 20 px/s, die Figur wurde 5 bis 183 px
 * geschoben und stand nie tief: kein Schaden, nie an einem Hindernis. Mit 4 Teilschritten und Schub 1,5 kommt das
 * Wasser in 0,5 bis 7 s an; ein kleiner Stau (80 px) spült die Figur 150 bis 270 px weit ohne Schaden, ein großer
 * (160 px) drückt sie an den Fels und ertränkt sie. Kosten: der Wasserschritt läuft im wachen Fenster viermal je Takt.
 */
export const WASSERLAUF_STURZFLUT = Object.freeze({ schub: 1.5, teilschritte: 4 });

/** Wasserschritte je Takt im wachen Fenster: 0 ohne Wasserlauf, 1 in Fassung 5/6, 4 ab Fassung 7. */
export function wasserTeilschritte(fassung) {
  if (!wasserlaufAktiv(fassung)) return 0;
  return fassung >= BIOMREGELN_STURZFLUT ? WASSERLAUF_STURZFLUT.teilschritte : 1;
}

/** Schub der Strömung auf Figuren (0 = schiebt nicht). */
export function wasserSchubFuer(fassung) {
  if (!wasserlaufAktiv(fassung)) return 0;
  return fassung >= BIOMREGELN_STURZFLUT ? WASSERLAUF_STURZFLUT.schub : WASSERLAUF.schub;
}

/**
 * Treiben (ab Fassung 6): Kisten und Bodenobjekte (Minen, Fässer) im Wasser wandern mit der Strömung.
 *
 * `treibenKiste`/`treibenBoden`: Pixel je Takt je Einheit Strömung (Strömung etwa 0 bis 0,5, also bis ~1,5 px/Takt).
 * `schwelle`: Wasserstand (0 bis 1), ab dem ein Objekt „im Wasser" treibt (Grundwasser reicht, es muss nicht tief sein).
 * Erste Ansätze, nicht balanciert. Treiben ist rein seitlich; ein Objekt stoppt an Gelände (fester Boden).
 */
export const TREIBEN = Object.freeze({
  treibenKiste: 3,
  treibenBoden: 3,
  schwelle: 0.3,
  name: 'Treibgut',
  text: 'Kisten, Minen und Fässer im Wasser treiben mit der Strömung.',
});

/** Gilt das Treiben in dieser Fassung? */
export function treibenAktiv(fassung) {
  return fassung >= BIOMREGELN_TREIBEN;
}

/**
 * Wegstrecke (Pixel, seitlich) eines Objekts in diesem Takt: Strömung am Ort mal Faktor, 0 außerhalb von Wasser oder
 * wenn der Zielpunkt fest ist. Rein, keine Zufallszahl. `services` ist `world.services` (`water`, `terrain`).
 * @returns {number}
 */
export function treibweg(services, x, y, faktor) {
  const water = services?.water;
  if (!services?.match?.wasserTreiben || typeof water?.flussAn !== 'function') return 0;
  if ((water.levelAtWorld?.(x, y) ?? 0) < TREIBEN.schwelle) return 0;
  const dx = water.flussAn(x, y) * faktor;
  if (dx === 0) return 0;
  if (services.terrain?.isSolid?.(Math.round(x + dx), Math.round(y))) return 0;
  return dx;
}

/**
 * Bodenwirkung (ab Fassung 9, Welle 3 Baustein C, TODO 2.6): Die Stoffe tragen seit jeher `bremst` (0 bis 0,6: Feinsand 0,35,
 * Asche 0,3, Industriemagma 0,6), gelesen hat es der Motor nie. Gemessen (120 Menü-Seeds): Die Oberfläche einer Karte ist je Biom
 * einheitlich; in 38 % der Partien bremst sie mit 0,2 oder mehr (Eiswüste, Kosmos, Vulkan, Riff, Tiefsee, Alpen, Insel). Voll
 * wirksam wäre das bis 35 % langsameres Gehen auf der ganzen Karte. Deshalb halb wirksam (`anteil`) und nach unten begrenzt
 * (`minFaktor`): höchstens etwa 18 % langsamer auf Sand, Schnee und Asche. Erste Ansätze.
 * Glätte (`reibung` unter 1, Eis) wirkt hier NICHT: Gehen setzt die Position direkt und hat keinen Schwung, der weiterrutschen
 * könnte (eigener Punkt).
 */
export const BODENWIRKUNG = Object.freeze({
  anteil: 0.5, minFaktor: 0.75,
  name: 'Bodenwirkung', text: 'Lockerer Boden wie Sand, Schnee und Asche bremst das Gehen.',
});

/** Faktor auf das Gehtempo für einen Stoff mit `bremst` (0 bis 1); 1 vor Fassung 9. */
export function bodenTempoFaktor(fassung, bremst) {
  if (!(fassung >= BIOMREGELN_BODEN) || !(bremst > 0)) return 1;
  return Math.max(BODENWIRKUNG.minFaktor, 1 - BODENWIRKUNG.anteil * bremst);
}

/**
 * Splitter (ab Fassung 10, Welle 3 Baustein D, TODO 2.6). Messung (Bot-Partien, je 6 Seeds): In Kristallhöhle, Kristallarchipel,
 * Kristallwald und Dimensionsriss entstanden 0 bis 0,2 Splitterkrater je Partie, in der Burg 9,2. Der Grund: Spröder Stoff splittert
 * beim Einschlag (in der Kristallhöhle 110 Treffer in 3 Partien), die Splitter (`engine/zerstoerung.js#splitter`) zielen aber neben den
 * Krater; was ins Freie fliegt, verschwand bisher. Ab Fassung 10 trifft ein Splitter im Freien jede Figur im `trefferRadius` mit
 * `schaden`; ein Splitter, der spröden Stoff (`bruechig` ab `ketteAb`) trifft, bricht ihn mit `ketteSplitter` weiteren Splittern
 * (eine Stufe, keine Endlosschleife). Erste Ansätze; die Stärke ist gemessen in `tests/langsam/biomregeln-splitter.test.js` beschrieben.
 */
export const SPLITTER_REGEL = Object.freeze({
  schaden: 6, trefferRadius: 16, ketteAb: 3, ketteSplitter: 2,
  name: 'Splitter', text: 'Spröder Stein und Kristall splittern: Splitter verletzen, wer daneben steht.',
});

/** Biome, in denen Kristalladern unter der Oberfläche mitsplittern (Fassung 23). */
const ADER_BIOME = Object.freeze(['kristallhoehle', 'kristallarchipel', 'kristallwald', 'dimensionsriss']);
/** Fassung 23: dazu `adernAb` = nötige Messpunkte mit sprödem Stoff im Krater. */
export const SPLITTER_REGEL_ADERN = Object.freeze({ ...SPLITTER_REGEL, adernAb: 1 });

/** Die Splitterregel der Fassung oder `null` (vor 10: Splitter nur als Krater im Gelände). */
export function splitterRegelFuer(fassung, biom = null) {
  if (fassung >= BIOMREGELN_ADERN && ADER_BIOME.includes(biom)) return SPLITTER_REGEL_ADERN;
  return fassung >= BIOMREGELN_SPLITTER ? SPLITTER_REGEL : null;
}
