/**
 * Sprite-Sheets der Figuren: Zellen als Frames, Rollenwahl je Zustand (nur Darstellung).
 *
 * Je Figur gibt es zwei Sheets (1024 x 512, 4 x 2 Zellen à 256 px, Grundlinie y = 240):
 * `walk` (Gehzyklus, 8 Frames) und `aktion` (Idle, Sprung, Hocke, Treffer, Niedergestreckt).
 * Dazu freiwillig `zwischen` (acht Bilder zwischen den Gangbildern, gleiches Maß): Dann läuft der Zyklus in 16 Schritten.
 * Welche Zelle welche Rolle spielt, steht abgeleitet im Manifest
 * (`scripts/sprite-sheets-klassifizieren.py`). Fehlt eine Rolle, bleibt `null` — dann zeichnet der
 * Renderer das bisherige Seitenbild mit der prozeduralen Animation aus `figurAnimation.js`.
 *
 * Jeder Frame ist ein figurähnliches Objekt (`quelle`, `stufen`), damit die Mip-Kette aus
 * `figurStufen.js` unverändert greift. Ohne Bundler und Canvas prüfbar (die Leinwand kommt von außen).
 *
 * ZUSTAND-SHEETS SIND QUELLMATERIAL (Audit A05).
 * Jede Figur besitzt zusätzlich `__zustand.webp` (8 Zellen: Hocke, Fallen, Schwimmen A/B,
 * Ertrinken, Jubeln, Winken, Posieren). Diese Blätter werden **nicht** als Animation geladen:
 * sie enthalten Anatomieabweichungen gegenüber der Seitenansicht (Kleidung, Rüstung, Gliedmaßen)
 * und in den Schwimmzellen fest eingebrannte Wasserspritzer. Ein blindes Verdrahten würde also
 * eine tote Datei als spielbare Animation ausgeben.
 *
 * Einzige Ausnahme: eine **geprüfte** Hocke-Zelle. `zustandHockeZelle()` liefert sie nur, wenn der
 * Manifesteintrag sie ausdrücklich als geprüft markiert (`hockeQuelle.geprueft === true`);
 * `figurenBilder.ladeBlatt` lädt das Zustand-Sheet ausschließlich dann. Ohne Markierung bleibt
 * die Datei unangetastet und die fehlende Rolle fällt sichtbar auf das Seitenbild zurück.
 * Seit 2026-12-27 gilt dasselbe für einzelne sichtgeprüfte Zellen in `zustandRollen` (Ertrinken, Jubeln, Winken,
 * Posieren; Liste in `scripts/sprites-erzeugen/zustand-freigeben.py`). Alle übrigen Zellen bleiben Quellmaterial.
 *
 * @module figurSheets
 */

import { identitaetsRegeln } from '../shared/config/factions.js';

export const ZELLE = 256;
export const SPALTEN = 4;
const ZEILEN = 2;
/** Blattgröße in Pixeln. */
const BLATT_B = ZELLE * SPALTEN;
const BLATT_H = ZELLE * ZEILEN;

/** Zustandsbits der Pose (mehrere gleichzeitig möglich; die Rollenwahl nimmt die wichtigste mit Frame). */
export const MODUS = Object.freeze({ TREFFER: 1, LUFT: 2, HOCKE: 4, GEHEN: 8 });

/** Anzahl der Stufen der Mip-Kette (muss zu `STUFEN` in `figurStufen.js` passen). */
const STUFEN_ANZAHL = 5;

function standardLeinwand(b, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(b, h);
  const c = document.createElement('canvas');
  c.width = b; c.height = h;
  return c;
}

/** Schneidet Zelle `i` (Leserichtung) aus einem Blatt als eigenständigen Frame. */
function frameAusZelle(bild, i, neueLeinwand = standardLeinwand) {
  const z = neueLeinwand(ZELLE, ZELLE);
  z.getContext('2d').drawImage(bild, (i % SPALTEN) * ZELLE, Math.floor(i / SPALTEN) * ZELLE, ZELLE, ZELLE, 0, 0, ZELLE, ZELLE);
  return { quelle: z, stufen: new Array(STUFEN_ANZAHL).fill(null), bild: null, hell: null };
}

/** Gültiges Zellenmaß eines Blatts? */
function blattMassOk(bild) {
  const b = bild?.naturalWidth || bild?.width;
  const h = bild?.naturalHeight || bild?.height;
  return b === BLATT_B && h === BLATT_H;
}

// ------------------------------------------------------- Identitätsfreigabe (A03)

/**
 * Rollen, deren Frame die Identität einer Figur zeigt und damit verrät, wenn
 * der Generator einen Menschen daraus gemacht hat: Treffer und Niedergestreckt.
 * Sie werden nur genutzt, wenn die Figur ohnehin ein Menschengesicht hat oder
 * eine SICHTprüfung sie freigegeben hat.
 */
export const IDENTITAETSKRITISCHE_ROLLEN = Object.freeze(['treffer', 'tod']);

/** Freigabestufen eines Manifests — `geprueft` setzt immer eine Sichtprüfung voraus. */
export const FREIGABE_STUFEN = Object.freeze(['geprueft', 'ungeprueft', 'gesperrt']);

/** Nur eine Sichtprüfung gilt als Nachweis — Farbabstand, Alpha-Bounding-Box oder Dateiexistenz nicht. */
function sichtgeprueft(identitaet) {
  return identitaet?.grundlage === 'sichtpruefung';
}

/**
 * Filtert die Rollen eines Manifesteintrags gegen die Identitätsregeln der
 * Figur und gegen die Freigabe im Manifest (A03).
 *
 * Regeln, in dieser Reihenfolge:
 *  1. `identitaet.freigabe === 'gesperrt'` → keine Rolle.
 *  2. Zellen in `identitaet.gesperrteZellen` sind gesperrt — sowohl die der
 *     Figur (`CHARACTERS`, sofort gültig) als auch die des Manifesteintrags.
 *     Ein Gehzyklus, der eine gesperrte Zelle enthält, entfällt ganz (acht
 *     Frames oder keiner).
 *  3. `identitaet.rollen[rolle] === false` (oder `{frei:false}`) sperrt die
 *     Rolle; `true` (oder `{frei:true}`) gibt sie frei — aber nur mit
 *     `grundlage: 'sichtpruefung'`. Eine Freigabe „per Farbähnlichkeit" zählt
 *     nicht.
 *  4. Treffer/Niedergestreckt nur bei menschlichem Gesicht oder Sichtprüfung.
 *  5. Hocke nur bei Zweibeinern; der Beinenzyklus (`walk`) nur, wenn der
 *     Bauplan ihn zulässt (`gehzyklus`) oder die Sichtprüfung ihn freigibt.
 *
 * Was übrig bleibt, ist im Blatt nutzbar; was wegfällt, lässt `waehleRolle`
 * auf `null` fallen — dann zeichnet der Renderer das Seitenbild mit der
 * prozeduralen Animation. Kein Frame wird durch einen ähnlich aussehenden
 * ersetzt.
 *
 * @param {object} charakter - Eintrag aus `CHARACTERS` (Morphologie + Identität)
 * @param {object|null} eintrag - Eintrag aus `sprite-sheets/manifest.json`
 * @returns {{gehen: number[]|null, rollen: object, freigabe: string, grund: string, gesperrt: number[]}}
 */
export function freigabeFuer(charakter, eintrag) {
  const regeln = identitaetsRegeln(charakter);
  const id = eintrag?.identitaet ?? {};
  const gesperrt = [...new Set([
    ...regeln.gesperrteZellen,
    ...(Array.isArray(id.gesperrteZellen) ? id.gesperrteZellen : []),
  ].filter(zelleOk))];
  const rollenWahl = id.rollen && typeof id.rollen === 'object' ? id.rollen : {};
  const aus = {
    gehen: null,
    rollen: {},
    freigabe: id.freigabe === 'gesperrt' ? 'gesperrt' : (sichtgeprueft(id) ? 'geprueft' : 'ungeprueft'),
    grund: id.grund && typeof id.grund === 'string' ? id.grund : 'keine Freigabe im Manifest',
    gesperrt,
  };
  if (aus.freigabe === 'gesperrt') return aus;

  const gesperrtSet = new Set(gesperrt);
  const freiFlag = (wahl) => (wahl === true || wahl?.frei === true ? true : (wahl === false || wahl?.frei === false ? false : null));
  const freiGegeben = (rolle) => freiFlag(rolle === 'walk' ? (id.walk ?? rollenWahl.walk) : rollenWahl[rolle]) === true
    && sichtgeprueft(id);

  // Gehzyklus: acht Frames oder keiner.
  const gehen = Array.isArray(eintrag?.gehen) ? eintrag.gehen : null;
  if (gehen && gehen.length === 8 && gehen.every(zelleOk) && !gehen.some(z => gesperrtSet.has(z))
    && freiFlag(id.walk ?? rollenWahl.walk) !== false
    && (regeln.gehzyklus || freiGegeben('walk'))) {
    aus.gehen = [...gehen];
  }

  for (const [rolle, wert] of Object.entries(eintrag?.rollen ?? {})) {
    if (freiFlag(rollenWahl[rolle]) === false) continue;
    if (rolle === 'hocke' && regeln.beine !== 2) continue;
    if (IDENTITAETSKRITISCHE_ROLLEN.includes(rolle) && !regeln.gesicht.menschlich && !freiGegeben(rolle)) continue;
    if (rolle === 'idle') {
      if (!Array.isArray(wert) || wert.length !== 2 || !wert.every(zelleOk) || wert.some(z => gesperrtSet.has(z))) continue;
      aus.rollen.idle = [...wert];
      continue;
    }
    if (!zelleOk(wert) || gesperrtSet.has(wert)) continue;
    aus.rollen[rolle] = wert;
  }
  return aus;
}

/**
 * Emotionszellen, die gezeigt werden dürfen, oder `null`.
 *
 * Die bisherige Zulassung `gueltig` stammt aus einem Farbabstandsvergleich
 * (`emotion-pruefen.py`) und belegt weder Identität noch Pose — genau der
 * Einwand aus A03. Sie bleibt deshalb nur eine Vormaske; ohne Sichtprüfung im
 * Manifest werden keine Emotionsframes gebaut.
 *
 * @param {object|null} pruefung - Eintrag aus `sprite-sheets-emotion/manifest.json`
 * @returns {number[]|null}
 */
export function emotionFreigabe(pruefung) {
  const id = pruefung?.identitaet;
  if (!sichtgeprueft(id) || id?.freigabe === 'gesperrt') return null;
  const zellen = Array.isArray(id.zellen) ? id.zellen.filter(zelleOk) : [];
  const maske = Array.isArray(pruefung?.gueltig) ? pruefung.gueltig : null;
  const erlaubt = maske ? zellen.filter(z => maske.includes(z)) : zellen;
  return erlaubt.length > 0 ? erlaubt : null;
}

const zelleOk = i => Number.isInteger(i) && i >= 0 && i < SPALTEN * ZEILEN;

/**
 * Zellen des Zustand-Sheets in Reihenfolge (Quellmaterial, keine Spielanimation).
 * Reihenfolge aus der Erzeugung; je Figur nicht garantiert und deshalb nur nach
 * ausdrücklicher Sichtprüfung einer einzelnen Zelle verwendbar.
 */
export const ZUSTAND_ZELLEN = Object.freeze([
  'hocke', 'fallen', 'schwimmenA', 'schwimmenB', 'ertrinken', 'jubeln', 'winken', 'posieren',
]);

/**
 * Geprüfte Hocke-Zelle aus dem Zustand-Sheet oder `null`.
 *
 * Liefert nur dann einen Zellenindex, wenn der Manifesteintrag die Zelle
 * ausdrücklich freigibt: `hockeQuelle: { blatt: 'zustand', zelle: 0, geprueft: true }`.
 * Ohne `geprueft === true` gilt das Zustand-Sheet als ungeprüftes Quellmaterial —
 * dann wird es weder geladen noch als Animation ausgegeben.
 *
 * @param {{hockeQuelle?: {blatt?: string, zelle?: number, geprueft?: boolean}}|null} eintrag
 * @returns {number|null}
 */
export function zustandHockeZelle(eintrag) {
  const q = eintrag?.hockeQuelle;
  if (!q || q.blatt !== 'zustand' || q.geprueft !== true) return null;
  return zelleOk(q.zelle) ? q.zelle : null;
}

/**
 * Baut die Frames einer Figur aus Manifesteintrag und geladenen Blättern.
 *
 * @param {{rollen?: object, gehen?: number[], hockeQuelle?: object}} eintrag - Eintrag aus `sprite-sheets/manifest.json`
 * @param {CanvasImageSource|null} walkBild
 * @param {CanvasImageSource|null} aktionBild
 * @param {Function} [neueLeinwand]
 * @param {CanvasImageSource|null} [zustandBild] - nur übergeben, wenn `zustandHockeZelle()` oder `zustandRollen()` Zellen freigibt
 * @returns {{walk: object[]|null, idle: object[]|null, luft: object|null, hocke: object|null,
 *   treffer: object|null, tod: object|null}}
 */
export function blattBauen(eintrag, walkBild, aktionBild, neueLeinwand = standardLeinwand, zustandBild = null) {
  const blatt = { walk: null, idle: null, luft: null, hocke: null, treffer: null, tod: null };
  if (walkBild && blattMassOk(walkBild) && Array.isArray(eintrag?.gehen) && eintrag.gehen.length === 8
    && eintrag.gehen.every(zelleOk)) {
    const je = new Map();
    blatt.walk = eintrag.gehen.map((i) => {
      if (!je.has(i)) je.set(i, frameAusZelle(walkBild, i, neueLeinwand));
      return je.get(i);
    });
    skaliere(blatt.walk, eintrag);
  }
  if (aktionBild && blattMassOk(aktionBild)) {
    const r = eintrag?.rollen ?? {};
    const je = new Map();
    const hole = (i) => {
      if (!zelleOk(i)) return null;
      if (!je.has(i)) je.set(i, frameAusZelle(aktionBild, i, neueLeinwand));
      return je.get(i);
    };
    if (Array.isArray(r.idle) && r.idle.length === 2 && r.idle.every(zelleOk)) blatt.idle = [hole(r.idle[0]), hole(r.idle[1])];
    blatt.luft = hole(r.luft);
    blatt.hocke = hole(r.hocke);
    blatt.treffer = hole(r.treffer);
    blatt.tod = hole(r.tod);
  }
  // Fehlt die Hocke im Aktionsblatt, ist aber eine Zustand-Zelle ausdrücklich geprüft, gilt diese.
  // Ungeprüftes Quellmaterial wird nie ersatzweise eingesetzt (Audit A05/A06).
  if (!blatt.hocke && zustandBild && blattMassOk(zustandBild)) {
    const zelle = zustandHockeZelle(eintrag);
    if (zelle !== null) blatt.hocke = frameAusZelle(zustandBild, zelle, neueLeinwand);
  }
  if (zustandBild && blattMassOk(zustandBild)) {
    const zellen = zustandRollen(eintrag);
    if (zellen) blatt.zustand = Object.fromEntries(Object.entries(zellen).map(([n, i]) => [n, frameAusZelle(zustandBild, i, neueLeinwand)]));
  }
  return blatt;
}

/** Ausladende Figuren sind im Gangbogen kleiner gezeichnet, damit sie in die Zelle passen: `gangSkala` gleicht das aus. */
function skaliere(frames, eintrag) {
  const skala = eintrag.gangSkala;
  if (skala >= 0.8 && skala <= 1.25) for (const frame of frames) if (frame) frame.skala = skala;
}

/**
 * Acht Zwischenbilder des Gehzyklus (Bild 0½ … 7½) oder `null`; eine Lücke (`null` in `zwischen.zellen`) lässt das Bild davor stehen.
 * Sie kommen nach dem Blatt an und werden als `blatt.zwischen` eingehängt.
 */
export function zwischenBauen(eintrag, bild, neueLeinwand = standardLeinwand) {
  const zellen = eintrag?.zwischen?.zellen;
  if (!bild || !blattMassOk(bild) || !Array.isArray(zellen) || zellen.length !== 8) return null;
  const frames = zellen.map(i => (zelleOk(i) ? frameAusZelle(bild, i, neueLeinwand) : null));
  skaliere(frames, eintrag);
  return frames;
}

/** Rollen, die aus einem Zustand-Sheet kommen dürfen (Hocke läuft über `zustandHockeZelle`). */
export const ZUSTAND_ROLLEN = Object.freeze(['ertrinken', 'jubeln', 'winken', 'posieren']);

/** Sichtgeprüfte Zellen des Zustand-Sheets je Rolle, sonst `null` (dann wird das Blatt dafür nicht geladen). */
export function zustandRollen(eintrag) {
  const q = eintrag?.zustandRollen;
  if (q?.geprueft !== true) return null;
  const aus = Object.fromEntries(Object.entries(q.zellen ?? {}).filter(([n, i]) => ZUSTAND_ROLLEN.includes(n) && zelleOk(i)));
  return Object.keys(aus).length > 0 ? aus : null;
}

/** Sekunden je Pose, wenn der Sieger zwischen Jubeln, Winken und Posieren wechselt. */
const SIEG_WECHSEL = 1.5;
/** Füllstand, ab dem eine Figur untertaucht (wie beim Ertrinken im Renderer). */
export const UNTERGETAUCHT = 0.5;

/**
 * Pose aus dem Zustand-Sheet für eine stehende Figur: Hilferuf unter Wasser, wechselnde Siegerposen; sonst `null`.
 * Wer am Zug ist, zielt auch im Wasser weiter. Fehlt die Zelle „jubeln“, übernimmt der Jubel aus dem Emotions-Sheet.
 */
export function waehleZustand(blatt, { ergebnis, nass = 0, aktiv, zeit, id }) {
  const q = blatt?.zustand;
  if (!q) return null;
  if (ergebnis > 0) {
    const posen = [['jubel', blatt.emotion?.jubel ?? q.jubeln], ['winken', q.winken], ['posieren', q.posieren]].filter(p => p[1]);
    if (posen.length === 0) return null;
    const [name, frame] = posen[Math.floor(Math.max(0, zeit + id * 0.4) / SIEG_WECHSEL) % posen.length];
    return { name, frame };
  }
  return ergebnis === 0 && !aktiv && nass > UNTERGETAUCHT && q.ertrinken ? { name: 'ertrinken', frame: q.ertrinken } : null;
}

/**
 * Die acht Posen des Emotions-Sheets in Zellenreihenfolge (`sprite-sheets-emotion/`, 4 x 2 Zellen à 256 px):
 * Angst, Blinzeln (Augen zu), Schulterzucken, Jubel, Zittern, Kopf hoch, Kopf runter, Waffenwechsel.
 */
export const EMOTIONEN = Object.freeze(['angst', 'blinzeln', 'schulterzucken', 'jubel', 'zittern', 'blickHoch', 'blickRunter', 'waffenwechsel']);

/**
 * Frames des Emotions-Sheets je Name; `null`, wenn das Blatt fehlt, das falsche Maß hat oder keine Zelle gültig ist.
 * `gueltig`: Zellen, die laut Prüfung (`scripts/sprites-erzeugen/emotion-pruefen.py`) noch die Figur zeigen und nicht
 * einen Menschen oder ein anderes Wesen; nur sie werden gebaut. `null` = alle (Tests).
 */
export function emotionBauen(bild, neueLeinwand = standardLeinwand, gueltig = null) {
  if (!bild || !blattMassOk(bild)) return null;
  const erlaubt = (i) => gueltig === null || (Array.isArray(gueltig) && gueltig.includes(i));
  const frames = Object.fromEntries(EMOTIONEN.map((name, i) => [name, i]).filter(([, i]) => erlaubt(i))
    .map(([name, i]) => [name, frameAusZelle(bild, i, neueLeinwand)]));
  return Object.keys(frames).length > 0 ? frames : null;
}

/** Blinzeln: alle `BLINZEL_ABSTAND` Sekunden für `BLINZEL_DAUER` (je Figur um `id` versetzt). */
const BLINZEL_ABSTAND = 4.4;
const BLINZEL_DAUER = 0.14;
/** Sinus des Zielwinkels, ab dem der Kopf hoch (≈ 53°, der Standardwinkel von 45° bleibt neutral) bzw. runter (≈ −15°) geht. */
const BLICK_HOCH = 0.8;
const BLICK_RUNTER = -0.26;
/** Schulterzucken beim Warten: selten, kurz, je Figur versetzt. */
const ZUCK_ABSTAND = 21;
const ZUCK_DAUER = 0.8;
/** So lange zeigt die Figur nach einem Waffenwechsel den Griff zur Waffe (Sekunden). */
const WECHSEL_DAUER = 0.45;
/** Lebensanteil, ab dem die Figur zittert. */
const ZITTERN_AB = 0.25;

/**
 * Welche Emotion zeigt eine STEHENDE Figur? `null` = keine (dann gilt der Idle-Frame).
 * Reihenfolge: Jubel (Sieger) vor Zittern (Verlierer) vor Angst (Einschlag in 150 px, B3) vor Zittern (wenig Leben) vor Waffenwechsel vor Blick beim Zielen vor Blinzeln
 * vor Schulterzucken (nur wer wartet).
 *
 * @param {{ergebnis:number, hp:number, aktiv:boolean, winkelSin:number, zeit:number, id:number, angst?:boolean, wechselT?:number}} z
 * @returns {string|null} Name aus `EMOTIONEN`
 */
export function waehleEmotion({ ergebnis, hp, aktiv, winkelSin, zeit, id, angst = false, wechselT = 99 }) {
  if (ergebnis > 0) return 'jubel';
  if (ergebnis < 0) return 'zittern';
  if (angst) return 'angst';
  if (hp > 0 && hp <= ZITTERN_AB) return 'zittern';
  if (wechselT < WECHSEL_DAUER) return 'waffenwechsel';
  if (aktiv && winkelSin > BLICK_HOCH) return 'blickHoch';
  if (aktiv && winkelSin < BLICK_RUNTER) return 'blickRunter';
  const t = (zeit + id * 0.73) % BLINZEL_ABSTAND;
  if (t >= 0 && t < BLINZEL_DAUER) return 'blinzeln';
  const u = (zeit + id * 5.3) % ZUCK_ABSTAND;
  return !aktiv && zeit > ZUCK_ABSTAND && u < ZUCK_DAUER ? 'schulterzucken' : null;
}

/**
 * Rolle für die Zustandsbits: Treffer vor Luft vor Hocke vor Gehen, jeweils nur, wenn das Blatt dafür
 * einen Frame hat; sonst Stehen (Idle) oder `null` (Seitenbild + prozedurale Animation).
 *
 * @returns {'treffer'|'luft'|'hocke'|'walk'|'idle'|null}
 */
export function waehleRolle(blatt, modi) {
  if (!blatt) return null;
  if ((modi & MODUS.TREFFER) && blatt.treffer) return 'treffer';
  if ((modi & MODUS.LUFT) && blatt.luft) return 'luft';
  if ((modi & MODUS.HOCKE) && blatt.hocke) return 'hocke';
  if ((modi & MODUS.GEHEN) && blatt.walk) return 'walk';
  // Fehlt die Rolle eines Bewegungszustands (Luft, Hocke, Gehen), bleibt es beim Seitenbild samt
  // Prozedur; nur im Stand (Treffer allein ändert daran nichts) gilt Idle.
  return (modi & ~MODUS.TREFFER) === 0 && blatt.idle ? 'idle' : null;
}

/**
 * Der Frame zur Rolle. `zyklus` 0..1 = Phase des Gehzyklus (aus der zurückgelegten Strecke, ohne Zufall),
 * `schalter` 0/1 = Idle-Frame (Atmung). Fehlt ein Zwischenbild, bleibt das Gangbild davor stehen.
 */
export function frameFuer(blatt, rolle, zyklus, schalter) {
  if (!blatt || !rolle) return null;
  switch (rolle) {
    case 'walk': {
      if (!Array.isArray(blatt.walk) || blatt.walk.length === 0) return null;
      const z = zyklus - Math.floor(zyklus);
      const halb = Math.min(15, Math.floor(z * 16));
      return (halb % 2 ? blatt.zwischen?.[halb >> 1] : null) ?? blatt.walk[halb >> 1];
    }
    case 'idle': return blatt.idle[schalter ? 1 : 0];
    default: return blatt[rolle] ?? null;
  }
}
