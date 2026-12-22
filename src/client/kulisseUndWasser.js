/**
 * Kulisse und Wasser des Renderers.
 *
 * Der hintere Teil des Bildes (Himmel, Himmelskörper, Ambiente, Landmarken) und
 * die Wasserebene sind Darstellung ohne Spielzustand: Sie lesen Kulisse, Zeit
 * und Wassermaske und schreiben nur in eigene Ebenen. Ausgezogen aus
 * `renderer.js` am 2026-10-23, weil das Zeilenbudget (C-9,
 * `tests/zeilenbudget.test.js`) nach dem Zusammenführen der beiden Linien
 * gerissen war.
 *
 * Alle Funktionen bekommen den Renderer als erstes Argument (`r`) und arbeiten
 * auf dessen Ebenen und Feldern — es gibt keine zweite Ablage.
 *
 * @module kulisseUndWasser
 */
import { WATER_SCALE } from '../shared/config/match-konstanten.js';
import { kulissenUrl } from './kulissenUrls.js';
import { coverZuschnitt, glutStaerke } from './kulissenZuschnitt.js';
import { lichtFuerKulisse, saettigungsFaktorAusMessung, aufhellFaktorAusMessung } from './kulissenLicht.js';
import { mischeRgb as mischeFarbe } from './stil.js';
import { zeichneWetterHinten } from './wetterLicht.js';
import { SPIEGEL_TIEFE, spiegelFarbe, spiegelGewicht } from './wasserSpiegel.js';
import {
  drawSky as drawGenerativeSky,
  drawAmbient,
  drawLandmarks,
  drawWaterSurface,
} from './sceneryPainter.js';

/** Himmel über dem generativen Bild, wenn keine Kulisse geladen ist. */
const SKY_TOP = '#0d1b2a';
const SKY_BOTTOM = '#1b3a4b';

/** Die hintere Kulisse wird nur jedes n-te Bild neu gezeichnet (siehe `zeichneKulisse`). */
const KULISSE_BILDER = 3;
/** Anteil der Bildhöhe (von oben), in dem das bewegte Ambiente liegt; nur dieser Streifen wird aufgelegt. */
const KULISSE_BEWEGT_ANTEIL = 0.7;

  /**
   * Die hintere Kulisse (Himmel, Himmelskörper, Ambiente hinten, Landmarken) wird nur jedes
   * `KULISSE_BILDER`-te Bild neu gezeichnet und sonst als fertiges Bild aufgelegt.
   *
   * Messung (Audit 2026-10-13, Software-Rendering 1280×720, Canvas 2560×1440): `fill()` 43 ms und `fillRect`
   * 14 ms je Bild bei ~187 Aufrufen — fast alles aus dem Ambiente (Sterne, Wolken, Regen). Wolken und
   * Funkeln ändern sich langsam; mit jedem 2. Bild sieht man keinen Unterschied. Ohne `document`
   * (Tests) oder bei Größen-/Kulissenwechsel wird direkt gezeichnet bzw. neu aufgebaut.
   */
function zeichneKulisse(r) {
    const horizont = r.height * 0.47;
    const direkt = ctx => {
      drawGenerativeSky(ctx, r.width, r.height, r.scenery, r.time);
      drawAmbient(ctx, r.width, r.height, r.scenery, r.time, false);
      drawLandmarks(ctx, r.width, r.height, r.scenery, horizont);
    };
    if (typeof document === 'undefined') { direkt(r.ctx); zeichneWetterHinten(r); return; }
    const schicht = (maßstab = 1, anteil = 1) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(r.width * maßstab);
      canvas.height = Math.ceil(r.height * anteil * maßstab);
      const ctx = canvas.getContext('2d');
      return ctx ? { canvas, ctx } : null;
    };
    let c = r.kulissenSchicht;
    const neu = !c || c.scenery !== r.scenery || c.w !== r.width || c.h !== r.height;
    if (neu) {
      // Statisch: Himmel UND Silhouetten in EINER Ebene (ein Blit je Bild statt zwei). Bewegtes (Wolken, Sterne,
      // Dunst) liegt darüber in der zweiten — nur im oberen Teil des Bildes, dort liegt das ganze Ambiente hinten.
      const himmel = schicht();
      // Das bewegte Ambiente (weiche Wolken, Sterne, Dunst) in halber Auflösung und nur im oberen Streifen:
      // ein Fünftel der Pixel; beim Auflegen wird hochskaliert. Gemessen: das Auflegen kostete vorher 27 ms je Bild.
      const bewegt = schicht(0.5, KULISSE_BEWEGT_ANTEIL);
      if (!himmel || !bewegt) { direkt(r.ctx); return; }
      drawGenerativeSky(himmel.ctx, r.width, r.height, r.scenery, 0);
      drawLandmarks(himmel.ctx, r.width, r.height, r.scenery, horizont);
      c = r.kulissenSchicht = { himmel, bewegt, scenery: r.scenery, w: r.width, h: r.height, zeit: -Infinity };
    }
    const frisch = neu || r.time - c.zeit >= KULISSE_BILDER || r.time < c.zeit;
    if (frisch) {
      c.bewegt.ctx.setTransform(1, 0, 0, 1, 0, 0);
      c.bewegt.ctx.clearRect(0, 0, c.bewegt.canvas.width, c.bewegt.canvas.height);
      c.bewegt.ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      drawAmbient(c.bewegt.ctx, c.w, c.h, r.scenery, r.time, false);
      c.bewegt.ctx.setTransform(1, 0, 0, 1, 0, 0);
      c.zeit = r.time;
    }
    legeKulisseAuf(r, c, frisch, schicht);
    zeichneWetterHinten(r); // Nebelbänke und Blitz auch in der generativen Szene
  }

/**
 * Himmel und bewegte Schicht auflegen. Solange die bewegte Schicht unverändert ist, liegen beide als EIN
 * deckendes Bild bereit: Das Hochskalieren der halb aufgelösten Schicht kostet ohne GPU bei 1920×1080 rund
 * 6 ms je Bild, ein 1:1-Auflegen unter 1 ms. Wird ohnehin jedes Bild neu gezeichnet (unter 20 Bildern/s),
 * entfällt der Umweg.
 */
function legeKulisseAuf(r, c, frisch, schicht) {
  const oben = Math.ceil(r.height * KULISSE_BEWEGT_ANTEIL);
  const male = ctx => {
    ctx.drawImage(c.himmel.canvas, 0, 0, r.width, r.height);
    ctx.drawImage(c.bewegt.canvas, 0, 0, c.bewegt.canvas.width, c.bewegt.canvas.height, 0, 0, r.width, oben);
  };
  if (frisch) {
    // Zusammenlegen lohnt nur, wenn die letzte Zeichnung mindestens einmal wiederverwendet wurde.
    c.gesamtGilt = false;
    c.lohnt = c.wiederverwendet === true;
    c.wiederverwendet = false;
    if (!c.lohnt) { male(r.ctx); return; }
  } else {
    c.wiederverwendet = true;
  }
  if (!c.gesamtGilt) {
    c.gesamt ??= schicht();
    if (!c.gesamt) { male(r.ctx); return; }
    male(c.gesamt.ctx);
    c.gesamtGilt = true;
  }
  r.ctx.drawImage(c.gesamt.canvas, 0, 0, r.width, r.height);
}

  /** Lädt die Hochkant-Fassung der Kulisse einmalig und nur bei Bedarf. */
function ladeHochBild(r, backdrop) {
    if (r.backdropHochBild?.key === backdrop.key) return;
    const url = kulissenUrl(backdrop.fileHoch);
    const eintrag = { key: backdrop.key, bild: null, bereit: false };
    r.backdropHochBild = eintrag;
    if (!url) return;
    const bild = new Image();
    bild.decoding = 'async';
    bild.onload = () => { eintrag.bild = bild; eintrag.bereit = true; };
    bild.src = url;
  }

  /**
   * Die fertig zugeschnittene Kulisse (Bild, Glut, Abdunkelung nach unten) als eigene Zeichenfläche.
   *
   * Vorher wurde das Bild jedes Bild neu auf Fenstergröße skaliert und zweimal überfüllt
   * (Glut, Abdunkelung): in Software-Rasterung rund 20 ms je Bild. Der Verlauf ist in x
   * gleichförmig, deshalb kann er in die (breitere) Fläche eingebacken werden; die Kamera
   * schiebt nur den Ausschnitt (`pan`). Neu gebaut wird nur bei anderem Bild, anderer Größe
   * oder anderer Glutstufe (ändert sich einmal je Runde).
   *
   * @returns {{canvas: HTMLCanvasElement, breite: number}}
   */
/**
 * LOOK-2 (2026-10-25), Tiefenstaffel: Die Kulisse tritt zurück, damit das
 * scharfe Spielgelände die vorderste Ebene bleibt.
 *
 * Gemessen am 2026-10-25 über `src/client/assets/backdrops/*.jpg`: die mittlere
 * Sättigung liegt zwischen 0,28 (Kloster) und 0,87 (abstrakt-psychedelisch).
 * Die hohen Werte konkurrieren mit dem Gelände. Deshalb wird NICHT pauschal
 * entsättigt (das macht Fotokulissen tot), sondern nur so weit, bis der Deckel
 * der Lichtklasse erreicht ist — Faktor 1,0 für Bilder, die schon darunter
 * liegen (A19, siehe `kulissenLicht.js`).
 */
const SAETTIGUNG_MESSUNG = new WeakMap();
/** Mittlere Leuchtdichte je Bild (0…1), in derselben Probe gemessen wie die Sättigung. */
const LEUCHTDICHTE_MESSUNG = new WeakMap();

/** Mittlere Sättigung je Bild (0…1), einmal aus einer 64×36-Probe gerechnet. */
function saettigungsMessung(img) {
  const bekannt = SAETTIGUNG_MESSUNG.get(img);
  if (bekannt !== undefined) return bekannt;
  let s = 0;
  try {
    const probe = document.createElement('canvas');
    probe.width = 64;
    probe.height = 36;
    const g = probe.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.drawImage(img, 0, 0, 64, 36);
      const daten = g.getImageData(0, 0, 64, 36).data;
      let summe = 0;
      let n = 0;
      let leucht = 0;
      for (let i = 0; i < daten.length; i += 4) {
        const r = daten[i] / 255;
        const gg = daten[i + 1] / 255;
        const b = daten[i + 2] / 255;
        leucht += 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        const max = Math.max(r, gg, b);
        const min = Math.min(r, gg, b);
        if (max <= 0.05) continue;
        summe += (max - min) / max;
        n += 1;
      }
      s = n > 0 ? summe / n : 0;
      LEUCHTDICHTE_MESSUNG.set(img, leucht / (daten.length / 4));
    }
  } catch {
    // Ohne Bilddaten (z. B. Canvas gesperrt) bleibt die Kulisse unverändert.
    s = 0;
  }
  SAETTIGUNG_MESSUNG.set(img, s);
  return s;
}

/**
 * Baut (und merkt sich) die fertige Kulissenfläche: Zuschnitt für Stimmungsbilder,
 * Sättigungsdeckel der Lichtklasse (LOOK-2/A19), Glut der Ragnarök-Stimmungen und
 * Abdunkelung nach unten.
 * Neu gebaut wird nur bei anderem Bild, anderer Größe, Glutstufe oder Lichtklasse.
 *
 * @param {object} r Renderer (Breite, Höhe, Cache)
 * @param {HTMLImageElement} img geladene Kulisse
 * @param {boolean} stimmung Stimmungsbild (cover-Zuschnitt) oder Vollbild
 * @param {number} glut Glutstärke 0…1
 * @param {object} licht Lichtklasse aus `lichtFuerKulisse`
 * @returns {{canvas: HTMLCanvasElement, breite: number}}
 */
function kulissenBild(r, img, stimmung, glut, licht) {
    const w = r.width;
    const h = r.height;
    const glutKey = glut > 0 ? glut.toFixed(3) : '';
    const c = r.kulissenCache;
    if (c && c.img === img && c.w === w && c.h === h && c.stimmung === stimmung
      && c.glutKey === glutKey && c.lichtKlasse === licht.klasse) return c;

    const bw = img.naturalWidth || img.width;
    const bh = img.naturalHeight || img.height;
    const z = stimmung ? coverZuschnitt(bw, bh, w, h, 0) : null;
    const breite = z ? Math.max(w, Math.ceil(bw * (w / z.sb))) : w;
    const canvas = c?.canvas ?? document.createElement('canvas');
    canvas.width = breite;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    // LOOK-2: Kulisse hinter das Gelände legen (Sättigungsdeckel der Lichtklasse).
    const saettigung = saettigungsFaktorAusMessung(saettigungsMessung(img), licht.saettigungDeckel);
    // N-35: sehr dunkle Kulissen (Sternennacht, Höhle) heben sich sonst kaum vom Gelände ab.
    const aufhellung = aufhellFaktorAusMessung(LEUCHTDICHTE_MESSUNG.get(img));
    const filter = [saettigung < 1 ? `saturate(${saettigung.toFixed(3)})` : '', aufhellung > 1.01 ? `brightness(${aufhellung.toFixed(3)})` : ''].filter(Boolean).join(' ');
    if (filter) ctx.filter = filter;
    if (z) ctx.drawImage(img, 0, z.sy, bw, z.sh, 0, 0, breite, h);
    else ctx.drawImage(img, 0, 0, w, h);
    ctx.filter = 'none';
    if (glut > 0) {
      ctx.fillStyle = `rgba(255,70,20,${glutKey})`;
      ctx.fillRect(0, 0, breite, h);
    }
    /*
     * Abdunkelung nach unten (A19, je Biom kalibriert).
     *
     * Ohne sie verschwinden Figuren, Lebensbalken und Munitionsanzeige vor
     * hellen Kulissen (Schnee, Wüste, Sonnenuntergang) — das Spiel wäre dort
     * spielbar, aber nicht lesbar. Der Verlauf ist unten am stärksten, weil
     * dort die Figuren stehen, und oben fast durchsichtig, damit die Kulisse
     * sichtbar bleibt. Schnee und Wüste dunkeln stärker ab, Nacht weniger.
     */
    const d = licht.daempfung;
    const daempfung = ctx.createLinearGradient(0, h * d.start, 0, h);
    for (const stufe of d.stops) {
      daempfung.addColorStop(stufe.offset, `rgba(8,14,24,${stufe.alpha})`);
    }
    ctx.fillStyle = daempfung;
    ctx.fillRect(0, 0, breite, h);
    return (r.kulissenCache = { img, w, h, stimmung, glutKey, lichtKlasse: licht.klasse, canvas, breite });
  }

export function zeichneHimmel(r) {
    // Generative Kulisse hat Vorrang: sie passt sich jeder Kartengröße an.
    if (r.scenery) {
      zeichneKulisse(r);
      return;
    }

    // Kulisse, sobald geladen. Sie liegt HINTER dem Terrain: der Boden wird
    // danach darübergezeichnet und verdeckt die untere Bildhälfte.
    if (r.backdropReady && r.backdropImage) {
      let img = r.backdropImage;
      const stimmung = Boolean(r.backdrop?.stimmung);
      let pan = 0.5;
      let glut = 0;
      if (stimmung) {
        // Stimmungsbilder haben wechselnde Formate: cover-Zuschnitt, kein Stauchen.
        // Hochformat (Seitenverhältnis < 1): die Hochkant-Fassung, sobald geladen (lazy).
        if (r.width < r.height && r.backdrop.fileHoch) {
          ladeHochBild(r, r.backdrop);
          if (r.backdropHochBild?.key === r.backdrop.key && r.backdropHochBild.bereit) {
            img = r.backdropHochBild.bild;
          }
        }
        const k = r.kamera;
        if (k?.scrolltHorizontal) {
          const t = k.transformation({ ohneStoss: true });
          const spanne = k.karte.b * t.skalierung - k.schirm.b;
          if (spanne > 0) pan = -t.versatzX / spanne;
        }
        // Rein optisch: Glut der Ragnarök-Stimmungen steigert sich mit dem Rundenverlauf.
        if (String(r.backdrop.id).includes('ragnarok')) glut = glutStaerke(r.rundeFuerKulisse);
      }
      // Zuschnitt, Glut und Abdunkelung sind je Bild gleich: einmal vorgerechnet, je Bild nur ein 1:1-Ausschnitt.
      const licht = lichtFuerKulisse(r.backdrop, r.scenery);
      const fertig = kulissenBild(r, img, stimmung, glut, licht);
      const sx = Math.round(Math.max(0, fertig.breite - r.width) * Math.min(1, Math.max(0, pan)));
      r.ctx.drawImage(fertig.canvas, sx, 0, r.width, r.height, 0, 0, r.width, r.height);
      r.kulissenSx = sx;
      zeichneWetterHinten(r);
      return;
    }

    const gradient = r.ctx.createLinearGradient(0, 0, 0, r.height);
    gradient.addColorStop(0, SKY_TOP);
    gradient.addColorStop(1, SKY_BOTTOM);
    r.ctx.fillStyle = gradient;
    r.ctx.fillRect(0, 0, r.width, r.height);

    // Deterministische Sternpunkte als statischer Hintergrund.
    r.ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 60; i++) {
      const x = (i * 137) % r.width;
      const y = (i * 71) % Math.round(r.height * 0.5);
      r.ctx.fillRect(x, y, 1, 1);
    }
  }

  /**
   * Farbe des Wassers an einer Stelle.
   * Ohne Kulisse bleibt es beim bisherigen Blau.
   */
function wasserFarbe(r, tiefe) {
    const art = r.scenery?.water;
    if (!art) return [42, 122, 176];
    const flach = art.shallow;
    const tief = art.body;
    // Zur dunklen Palette hin abgedunkelt (#0D0F12), Tönung bleibt.
    const dunkel = (kanal, ziel) => Math.round(kanal + (ziel - kanal) * 0.35);
    return [
      dunkel(Math.round(flach[0] + (tief[0] - flach[0]) * tiefe), 13),
      dunkel(Math.round(flach[1] + (tief[1] - flach[1]) * tiefe), 15),
      dunkel(Math.round(flach[2] + (tief[2] - flach[2]) * tiefe), 18),
    ];
  }

  /**
   * Uferkarte des Wassers: je Wasserzelle, ob dort Gelände steht.
   *
   * Aus der gebackenen Geländeebene (der sichtbaren Wahrheit, mit allen Kratern) auf Wassergröße
   * verkleinert. Neu gebaut wird nur, wenn sich die Ebene oder der letzte Krater geändert hat
   * (oder alle 120 Bilder für den Mahlstrom-Rand) — nie jedes Bild.
   */
function uferMaske(r) {
    const schicht = r.terrainLayer;
    if (!schicht || typeof document === 'undefined') return null;
    const w = r.waterLayer.width;
    const h = r.waterLayer.height;
    let u = r.uferStand;
    if (!u || u.schicht !== schicht || u.krater !== r.letzterKrater || u.w !== w || u.h !== h || r.time - u.zeit > 120) {
      const c = u?.canvas && u.w === w && u.h === h ? u.canvas : document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cx = c.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(schicht, 0, 0, w, h);
      const daten = cx.getImageData(0, 0, w, h).data;
      const maske = u?.maske?.length === w * h ? u.maske : new Uint8Array(w * h);
      for (let i = 0; i < maske.length; i += 1) maske[i] = daten[i * 4 + 3] > 110 ? 1 : 0;
      u = { schicht, krater: r.letzterKrater, w, h, zeit: r.time, canvas: c, maske };
      r.uferStand = u;
    }
    return u.maske;
  }

  /**
   * Wasser zeichnen.
   *
   * Die Wasserebene (Farben, Wellen, Schaum) wird nur alle paar Bilder neu BERECHNET (`neu`), aber
   * JEDES Bild aufgelegt. Zuvor kam `water` nur in jedem vierten Bild an und alles andere übersprang
   * das Zeichnen — das Wasser blinkte mit 15 Hz (belegt: 4 `putImageData` auf 16 Bilder).
   *
   * @param {object|null} water - WaterField des Matches
   * @param {boolean} neu - Ebene neu berechnen (sonst die zuletzt berechnete auflegen)
   */
export function zeichneWasser(r, water, neu = true) {
    if (!water) return;
    if (!neu && r.wasserFertig) {
      legeWasserAuf(r);
      return;
    }
    r.wasserFertig = true;
    r.waterCtx.clearRect(0, 0, r.waterLayer.width, r.waterLayer.height);
    // Der Puffer wird wiederverwendet (statt je Neuberechnung ~Megabytes neu anzulegen); nasse Zellen
    // überschreiben alle vier Kanäle, trockene müssen durchsichtig sein.
    let image = r.wasserBild;
    if (image?.width !== r.waterLayer.width || image.height !== r.waterLayer.height) {
      image = r.wasserBild = r.waterCtx.createImageData(r.waterLayer.width, r.waterLayer.height);
    } else {
      image.data.fill(0);
    }
    const data = image.data;
    const levels = r.wasserLevels = water.levels;
    const bg = r.waterLayer.width;
    const hg = r.waterLayer.height;

    /*
     * Ein Durchlauf, der alles Wasser-Aussehen mitnimmt (keine zusätzliche Ebene):
     *  - Tiefenverlauf: je Spalte zählt `lauf` die Zellen unter dem Spiegel; flach hell, tief dunkel.
     *  - Glanz und sanfte Wellen in den obersten Zellen (Phase aus Zeit und Spalte).
     *  - Schaum dort, wo am Spiegel Gelände neben dem Wasser steht (Uferkarte).
     * Die Farbstufen je Tiefe sind einmal je Bild vorgerechnet, nicht je Zelle.
     */
    const art = r.scenery?.water ?? null;
    const STUFEN = 26;
    const stufen = new Array(STUFEN);
    for (let k = 0; k < STUFEN; k += 1) stufen[k] = wasserFarbe(r, Math.min(1, k / (STUFEN - 1)));
    const glanz = art ? mischeFarbe(art.shallow, [255, 255, 255], 0.8) : [226, 244, 255];
    const schaum = art ? mischeFarbe(art.shallow, [255, 255, 255], 0.82) : [240, 248, 255];
    const alphaArt = art?.alpha ?? 1;
    const phase = r.reducedMotion ? 0 : r.time * 0.05;
    const ufer = uferMaske(r);
    const spiegel = r.spiegelung ? spiegelFarbe(r.scenery) : null;
    const lauf = r.wasserLauf?.length === bg ? r.wasserLauf : (r.wasserLauf = new Int16Array(bg));
    const oben = r.wasserOben?.length === bg ? r.wasserOben : (r.wasserOben = new Int16Array(bg));
    lauf.fill(-1);
    oben.fill(-1);
    // Wasserfälle (TODO 2.2): fallende Pakete (nass, darunter kein Wasser, bewegt) je Spalte merken; `zeichneWasserfaelle` macht ein
    // Band daraus.
    const faelle = r.wasserFaelle ?? (r.wasserFaelle = new Map());
    const jetzt = r.time; // in der Schleife ist `r` der Rotkanal
    // Umschließendes Rechteck der nassen Zellen: Nur dieses Stück wird später aufgelegt.
    let nx0 = bg; let nx1 = -1; let ny0 = hg; let ny1 = -1;

    for (let y = 0; y < hg; y += 1) {
      const zeile = y * bg;
      for (let x = 0; x < bg; x += 1) {
        const i = zeile + x;
        const level = levels[i];
        if (level <= 0.02) { lauf[x] = -1; continue; }
        const k = lauf[x] + 1;
        if (x < nx0) nx0 = x;
        if (x > nx1) nx1 = x;
        if (y < ny0) ny0 = y;
        if (y > ny1) ny1 = y;
        if (k === 0) { if (oben[x] < 0) oben[x] = y; }
        lauf[x] = k;
        const f = stufen[k < STUFEN ? k : STUFEN - 1];
        let r = f[0];
        let g = f[1];
        let b = f[2];
        let a = Math.round(Math.min(0.72, level) * 210 * alphaArt);
        if (k < 14) {
          // Sanfte Wellen: Helligkeit schwingt mit Spalte, Tiefe und Zeit, nach unten abklingend.
          const m = Math.sin(x * 0.42 + k * 0.85 + phase) * 0.075 * (1 - k / 14);
          r += r * m; g += g * m; b += b * m;
          if (k < 5) {
            // Glanz am Spiegel, in der Spalte unruhig.
            const gl = (5 - k) / 5 * (0.5 + 0.4 * Math.sin(x * 0.9 - phase * 1.7));
            r += (glanz[0] - r) * gl; g += (glanz[1] - g) * gl; b += (glanz[2] - b) * gl;
            a += (255 - a) * gl * 0.4;
          }
          if (ufer && k < 9 && (ufer[i - 1] || ufer[i + 1] || (k < 4 && (ufer[i - bg] || ufer[i - 2 * bg])))) {
            // Schaumsaum am Ufer: stärker am Spiegel, mit Brandung (die Breite pulsiert leicht).
            const sf = (1 - k / 9) * (0.62 + 0.3 * Math.sin(x * 0.2 + phase * 2.3));
            if (sf > 0) {
              r += (schaum[0] - r) * sf; g += (schaum[1] - g) * sf; b += (schaum[2] - b) * sf;
              a += (255 - a) * sf * 0.7;
            }
          }
        }
        if (level < 0.95 && y + 1 < hg && levels[i + bg] <= 0.02) merkeFall(faelle, x, y, jetzt);
        if (spiegel && k < SPIEGEL_TIEFE) {
          const w = spiegelGewicht(x, k, phase);
          r += (spiegel[0] - r) * w; g += (spiegel[1] - g) * w; b += (spiegel[2] - b) * w;
        }
        const index = i * 4;
        data[index] = r < 0 ? 0 : r > 255 ? 255 : r;
        data[index + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        data[index + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        data[index + 3] = a > 255 ? 255 : a;
      }
    }
    r.waterCtx.putImageData(image, 0, 0);
    // Zwei Zellen Rand: Das Hochskalieren der Ebene blendet an der Kante in Transparent aus.
    r.wasserRahmen = nx1 < 0 ? null : {
      x0: Math.max(0, nx0 - 2), y0: Math.max(0, ny0 - 2), x1: Math.min(bg, nx1 + 3), y1: Math.min(hg, ny1 + 3),
    };
    legeWasserAuf(r);
  }

  /** Legt die berechnete Wasserebene samt Oberflächenstruktur auf das Bild. */
function legeWasserAuf(r) {
    const rahmen = r.wasserRahmen;
    if (rahmen) {
      r.ctx.save();
      r.ctx.globalAlpha = 0.88;
      // Nur das Rechteck mit Wasser (die Ebene ist sonst durchsichtig, aber ein ganzes Bild groß).
      const sx = r.width / r.waterLayer.width;
      const sy = r.height / r.waterLayer.height;
      r.ctx.drawImage(r.waterLayer, rahmen.x0, rahmen.y0, rahmen.x1 - rahmen.x0, rahmen.y1 - rahmen.y0, rahmen.x0 * sx, rahmen.y0 * sy, (rahmen.x1 - rahmen.x0) * sx, (rahmen.y1 - rahmen.y0) * sy);
      r.ctx.restore();
    }

    zeichneWasserfaelle(r);

    // Struktur der Wasserart NACH der Fläche: Kruste, Wellen, Blasen und Sterne
    // liegen auf dem Wasser, nicht darunter — an den Spiegel der Spalten geheftet.
    if (r.scenery) {
      drawWaterSurface(r.ctx, r.width, r.height, r.scenery, r.time, { oben: r.wasserOben, skala: WATER_SCALE });
    }
  }

/** Wasserfall-Gedächtnis: so lange (Simulationsschritte) bleibt ein Band ohne neues Paket stehen, und so viele Pakete braucht es. */
const FALL_HALT = 75;
const FALL_MINDEST = 3;

/** Ein fallendes Paket in Spalte `x`, Zeile `y` (Wasserzellen) gesehen: Spalte merken (oberstes Paket, Anzahl, Zeit). */
function merkeFall(faelle, x, y, zeit) {
  let f = faelle.get(x);
  if (!f || zeit - f.zeit > FALL_HALT) {
    f = { oben: y, unten: y, n: 0, zeit, summe: 0, vorher: -1 };
    faelle.set(x, f);
  }
  if (zeit !== f.zeit) {
    // Neue Berechnung: Hat sich in dieser Spalte etwas bewegt? Eine stehende Pfütze (gleiche Zeilen) zählt nicht.
    if (f.summe !== f.vorher) f.n += 1;
    f.vorher = f.summe;
    f.summe = 0;
    f.zeit = zeit;
  }
  f.summe += y + 1;
  if (y < f.oben) f.oben = y;
  if (y > f.unten) f.unten = y;
}

/** Steht neben der Quelle (Spalte `x`, Zeile `y`, bis zwei Zellen seitlich und eine darüber) Gelände? */
function amFels(ufer, bg, x, y) {
  for (let dy = -1; dy <= 0; dy += 1) {
    const zeile = (y + dy) * bg;
    if (zeile < 0) continue;
    for (const dx of [-2, -1, 1, 2, 3]) if (x + dx >= 0 && x + dx < bg && ufer[zeile + x + dx]) return true;
  }
  return false;
}

/**
 * Wasserfälle (TODO 2.2, reine Optik). Die Simulation lässt einen Wasserfall als einzelne Pakete fallen (0,3 Zellen je drei
 * Takte); im Bild wäre das eine gepunktete Linie. Spalten, in denen immer wieder Pakete fallen, bekommen ein durchgehendes,
 * halb durchsichtiges Band von der Quelle bis zum Wasser darunter, mit hellen Schlieren, die nach unten wandern, und Gischt am
 * Fuß. Vereinzelte Tropfen (Spritzer, Regen) bleiben unter `FALL_MINDEST` und zeichnen nichts, ebenso Fälle, deren Quelle
 * nicht am Fels liegt (Geländefassung 22/23 konnte sie in die Luft setzen). Ohne Zufall.
 */
export function zeichneWasserfaelle(r) {
  const faelle = r.wasserFaelle;
  const levels = r.wasserLevels;
  if (!faelle?.size || !levels) return;
  const bg = r.waterLayer.width;
  const hg = r.waterLayer.height;
  const ufer = r.uferStand?.maske ?? null;
  const sx = r.width / bg;
  const sy = r.height / hg;
  const ctx = r.ctx;
  const art = r.scenery?.water ?? null;
  const farbe = art ? art.shallow : [120, 190, 235];
  const fuesse = r.wasserFuesse = [];
  ctx.save();
  for (const [x, f] of faelle) {
    const alter = r.time - f.zeit;
    if (alter > FALL_HALT) { faelle.delete(x); continue; }
    if (f.n < FALL_MINDEST || (ufer && !amFels(ufer, bg, x, f.oben))) continue; // Band nur, wo die Quelle am Fels liegt
    // Fuß: unter dem tiefsten gesehenen Paket bis zum stehenden Wasser (höchstens vier Zellen weiter; in Höhlen ist die Ufermaske
    // wegen des Höhlenhintergrunds kein Maß für Luft, das Wasserfeld schon).
    let unten = f.unten + 1;
    while (unten < hg && unten - f.unten < 4 && levels[unten * bg + x] <= 0.5) unten += 1;
    const sicht = Math.min(1, (FALL_HALT - alter) / 20);
    const mitte = (x + 0.5) * sx;
    const y0 = f.oben * sy;
    const hoehe = (unten - f.oben) * sy;
    // Zwei Schichten: ein breiter, blasser Schleier und ein schmaler, dichter Kern.
    ctx.fillStyle = `rgb(${farbe[0]}, ${farbe[1]}, ${farbe[2]})`;
    ctx.globalAlpha = 0.28 * sicht;
    ctx.fillRect(mitte - sx * 1.2, y0, sx * 2.4, hoehe);
    ctx.globalAlpha = 0.45 * sicht;
    ctx.fillRect(mitte - sx * 0.6, y0, sx * 1.2, hoehe);
    // Schlieren: zwei versetzte Reihen heller Striche, die nach unten wandern (bei „Bewegung reduzieren" stehen sie).
    ctx.fillStyle = 'rgb(246, 251, 255)';
    for (let reihe = 0; reihe < 2; reihe += 1) {
      const takt = r.reducedMotion ? 0 : (r.time * (1.5 + reihe * 0.4) + reihe * sy * 1.3) % (sy * 3);
      const dx = (reihe === 0 ? -0.55 : 0.15) * sx;
      for (let yy = y0 - sy * 3 + takt; yy < y0 + hoehe; yy += sy * 3) {
        const a = Math.max(y0, yy);
        const e = Math.min(y0 + hoehe, yy + sy * (1.2 + reihe * 0.6));
        if (e <= a) continue;
        ctx.globalAlpha = (0.35 + 0.2 * reihe) * sicht;
        ctx.fillRect(mitte + dx, a, sx * 0.4, e - a);
      }
    }
    if (unten < hg && fuesse.length < 48) fuesse.push(x, unten, sicht);
  }
  ctx.restore();
  zeichneGischt(r);
}

/**
 * Gischt am Fuß eines Wasserfalls (TODO 2.2, reine Optik; Füße aus `zeichneWasserfaelle` als x, y, Sichtbarkeit): ein Schaumfleck und feine Tropfen, die in Bögen
 * auffliegen und zurückfallen. Ohne Zufall (Phase aus Zeit und Lage); bei „Bewegung reduzieren" nur der Schaumfleck.
 */
export function zeichneGischt(r) {
  const fuesse = r.wasserFuesse;
  if (!fuesse?.length) return;
  const sx = r.width / r.waterLayer.width;
  const sy = r.height / r.waterLayer.height;
  const ctx = r.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(246, 251, 255, 0.55)';
  let letzteX = -99;
  for (let n = 0; n < fuesse.length; n += 3) {
    const fx = fuesse[n];
    const sicht = fuesse[n + 2];
    if (Math.abs(fx - letzteX) < 3) continue; // nebeneinanderliegende Säulen teilen sich eine Gischt
    letzteX = fx;
    const px = (fx + 0.5) * sx;
    const py = fuesse[n + 1] * sy;
    ctx.globalAlpha = 0.7 * sicht;
    ctx.beginPath();
    ctx.ellipse(px, py + sy * 0.4, sx * 2.2, sy * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    if (r.reducedMotion) continue;
    for (let j = 0; j < 7; j += 1) {
      const t = (r.time * 0.035 + j / 7 + fx * 0.13) % 1;
      const seite = j % 2 === 0 ? 1 : -1;
      ctx.globalAlpha = 0.65 * (1 - t) * sicht;
      ctx.beginPath();
      ctx.arc(px + seite * (1 + j * 0.6) * t * sx * 1.4, py - Math.sin(t * Math.PI) * sy * (2 + (j % 3)), Math.max(1, sx * 0.35 * (1 - t * 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
