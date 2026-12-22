/**
 * Pose-Sprites der Tier-NPCs (Günther und Cookie) und des Feuerwesens (`pa_118`): lazy geladen, gecacht.
 *
 * EINE Tabelle für beide (`TIER_ANSICHT`) und EIN Lader — Cookie ist kein zweiter
 * Figurentyp, sondern derselbe Weg mit anderem Ordner. Jede Pose ist ein
 * freigestelltes PNG (256 × 256, Blick nach rechts, Anker auf den Füßen); der
 * Ordner trägt ein `manifest.json` mit Datei und Anker je Pose.
 *
 * Bis ein Bild geladen ist, liefert `holeTierPose` `null` — der Renderer fällt
 * dann auf seine einfache Zeichnung zurück.
 *
 * @module tierBilder
 */

import { ladeBild } from './dom.js';
import { stoffTexturenBereit } from './stoffTexturen.js';

/*
 * A5/ENG-12: Globs erst beim ersten Zugriff. `node --test` kennt
 * `import.meta.glob` nicht; der try/catch liefert dort leere Tabellen, statt den
 * Import des Renderers zu verhindern. Im Vite-Build bleibt der Glob unverändert.
 */
let bilder = null;
let manifeste = null;

function bilderTabelle() {
  if (bilder === null) {
    try {
      // `eager` holt nur die ADRESSEN in den Hauptbaustein (die Bilder lädt erst `holeTierPose`); ohne es wurde aus jeder Pose ein
      // eigenes Mini-Modul, also je Bild eine zusätzliche Anfrage beim Spielstart.
      bilder = {
        guenther: import.meta.glob('./assets/guenther/*.png', { eager: true, query: '?url', import: 'default' }),
        cookie: import.meta.glob('./assets/cookie/*.png', { eager: true, query: '?url', import: 'default' }),
        feuerwesen: import.meta.glob('./assets/feuerwesen/*.png', { eager: true, query: '?url', import: 'default' }),
        // Besucher der Ereignisse (TODO 2.13): Posen stehen, auftritt, wirkung.
        blondine: import.meta.glob('./assets/besucher/blondine/*.png', { eager: true, query: '?url', import: 'default' }),
        heiler: import.meta.glob('./assets/besucher/heiler/*.png', { eager: true, query: '?url', import: 'default' }),
        strickoma: import.meta.glob('./assets/besucher/strickoma/*.png', { eager: true, query: '?url', import: 'default' }),
        ratte: import.meta.glob('./assets/besucher/ratte/*.png', { eager: true, query: '?url', import: 'default' }),
        // Unglücke (Ereignisfassung 11): stehen = intakt, auftritt = Angriff/Sturz, wirkung = Wrack.
        flugzeug: import.meta.glob('./assets/besucher/flugzeug/*.png', { eager: true, query: '?url', import: 'default' }),
        ufo: import.meta.glob('./assets/besucher/ufo/*.png', { eager: true, query: '?url', import: 'default' }),
        uboot: import.meta.glob('./assets/besucher/uboot/*.png', { eager: true, query: '?url', import: 'default' }),
        // Biom-Besucher (Fassung 13); ohne Bild zeichnet die Bühne ein Zeichen als Ersatz.
        yeti: import.meta.glob('./assets/besucher/yeti/*.png', { eager: true, query: '?url', import: 'default' }),
        pilzschamanin: import.meta.glob('./assets/besucher/pilzschamanin/*.png', { eager: true, query: '?url', import: 'default' }),
        schrotthaendler: import.meta.glob('./assets/besucher/schrotthaendler/*.png', { eager: true, query: '?url', import: 'default' }),
        dealer: import.meta.glob('./assets/besucher/dealer/*.png', { eager: true, query: '?url', import: 'default' }),
      };
    } catch {
      bilder = {};
    }
  }
  return bilder;
}

function manifestTabelle() {
  if (manifeste === null) {
    try {
      manifeste = {
        guenther: import.meta.glob('./assets/guenther/manifest.json', { eager: true, import: 'default' }),
        cookie: import.meta.glob('./assets/cookie/manifest.json', { eager: true, import: 'default' }),
        feuerwesen: import.meta.glob('./assets/feuerwesen/manifest.json', { eager: true, import: 'default' }),
        blondine: import.meta.glob('./assets/besucher/blondine/manifest.json', { eager: true, import: 'default' }),
        heiler: import.meta.glob('./assets/besucher/heiler/manifest.json', { eager: true, import: 'default' }),
        strickoma: import.meta.glob('./assets/besucher/strickoma/manifest.json', { eager: true, import: 'default' }),
        ratte: import.meta.glob('./assets/besucher/ratte/manifest.json', { eager: true, import: 'default' }),
        flugzeug: import.meta.glob('./assets/besucher/flugzeug/manifest.json', { eager: true, import: 'default' }),
        ufo: import.meta.glob('./assets/besucher/ufo/manifest.json', { eager: true, import: 'default' }),
        uboot: import.meta.glob('./assets/besucher/uboot/manifest.json', { eager: true, import: 'default' }),
        yeti: import.meta.glob('./assets/besucher/yeti/manifest.json', { eager: true, import: 'default' }),
        pilzschamanin: import.meta.glob('./assets/besucher/pilzschamanin/manifest.json', { eager: true, import: 'default' }),
        schrotthaendler: import.meta.glob('./assets/besucher/schrotthaendler/manifest.json', { eager: true, import: 'default' }),
        dealer: import.meta.glob('./assets/besucher/dealer/manifest.json', { eager: true, import: 'default' }),
      };
    } catch {
      manifeste = {};
    }
  }
  return manifeste;
}

/** Darstellung je Tier: Ordner und Zeichenhöhe in Kartenpixeln (Sprite-Kante). */
const TIER_ANSICHT = Object.freeze({
  guenther: Object.freeze({ ordner: 'guenther', kante: 76 }),
  cookie: Object.freeze({ ordner: 'cookie', kante: 104 }),
  // Feuerwesen (Waffenfassung 20): Posen lauf1, lauf2, sprung, zerbirst; deutlich kleiner als eine Figur.
  feuerwesen: Object.freeze({ ordner: 'feuerwesen', kante: 48 }),
  // Besucher (TODO 2.13), Figurenmaßstab kommt beim Zeichnen dazu. Vom Auftraggeber festgelegt (2026-12-22): Körperhöhe im
  // Stehen, gemessen an der Spielfigur (48 px): Heiler 0,9; Pilzschamanin und Strickoma 1,0; Blondine 1,05; Schrotthändler 1,1;
  // Dealer 1,2; Yeti 1,5. Vorher waren sie 1,25- bis 1,85-mal so hoch. Test: `tests/besucher-groesse.test.js`.
  blondine: Object.freeze({ ordner: 'besucher/blondine', kante: 56 }),
  heiler: Object.freeze({ ordner: 'besucher/heiler', kante: 48 }),
  strickoma: Object.freeze({ ordner: 'besucher/strickoma', kante: 53 }),
  // Rattenplage (Fassung 9): Posen stehen/auftritt = zwei Laufschritte, wirkung = Biss.
  ratte: Object.freeze({ ordner: 'besucher/ratte', kante: 58 }),
  // Unglücke (Fassung 11): Fahrzeuge deutlich größer als eine Figur.
  flugzeug: Object.freeze({ ordner: 'besucher/flugzeug', kante: 230 }),
  ufo: Object.freeze({ ordner: 'besucher/ufo', kante: 170 }),
  uboot: Object.freeze({ ordner: 'besucher/uboot', kante: 150 }),
  yeti: Object.freeze({ ordner: 'besucher/yeti', kante: 89, scheitel: 209 }),
  pilzschamanin: Object.freeze({ ordner: 'besucher/pilzschamanin', kante: 61 }),
  schrotthaendler: Object.freeze({ ordner: 'besucher/schrotthaendler', kante: 59 }),
  // Dealer (Ereignisfassung 16): lang und dürr.
  dealer: Object.freeze({ ordner: 'besucher/dealer', kante: 64 }),
});

// art -> pose -> Eintrag | 'laedt' | 'fehlt'
const tierCache = new Map();

/** Anker (Pixel im 256er Bild) und Dateiname einer Pose aus dem Manifest. */
function poseEintrag(art, pose) {
  const manifest = Object.values(manifestTabelle()[art] ?? {})[0];
  const e = manifest?.posen?.[pose];
  return e ? { datei: e.datei, anker: { x: e.anker?.x ?? 128, y: e.anker?.y ?? 240 }, spiegeln: e.blick === 'links' } : null;
}

/**
 * Liefert `{bild, anker, kante, spiegeln}` oder `null` (noch nicht geladen / unbekannt).
 * Der erste Aufruf einer Pose stößt das Laden an.
 */
export function holeTierPose(art, pose) {
  let poses = tierCache.get(art);
  if (!poses) tierCache.set(art, poses = new Map());
  const stand = poses.get(pose);
  if (stand && typeof stand === 'object') return stand;
  if (stand) return null;
  const eintrag = poseEintrag(art, pose);
  const url = eintrag ? bilderTabelle()[art]?.[`./assets/${TIER_ANSICHT[art].ordner}/${eintrag.datei}`] : null;
  if (!url) { poses.set(pose, 'fehlt'); return null; }
  poses.set(pose, 'laedt');
  ladeBild(url).then((bild) => {
    poses.set(pose, { bild, anker: eintrag.anker, kante: TIER_ANSICHT[art].kante, spiegeln: eintrag.spiegeln });
  }).catch(() => poses.set(pose, 'fehlt'));
  return null;
}

/** Lädt alle Posen eines Tiers vor (beim Spielstart). */
export function ladeTierPosenVor(art) {
  const manifest = Object.values(manifestTabelle()[art] ?? {})[0];
  for (const pose of Object.keys(manifest?.posen ?? {})) holeTierPose(art, pose);
}

/** Besucher und Unglücke der Ereignisse (TODO 2.13): alle Arten unter `assets/besucher/`. */
export const BESUCHER_BILDER = Object.freeze(Object.keys(TIER_ANSICHT).filter(art => TIER_ANSICHT[art].ordner.startsWith('besucher/')));

/**
 * Bildquelle der Tierbühne für Besucher: lädt beim Anlegen alle Posen aller Besucher vor, damit ein Besucher
 * schon im ersten Bild seines Auftritts zu sehen ist (sonst fehlt er, bis seine Pose geladen ist). Fordert das
 * Spiel eine Pose früher an, lädt `holeTierPose` sie sofort.
 * @returns {(art: string, pose: string) => ({bild, anker, kante, spiegeln}|null)}
 */
export function besucherBildquelle() {
  // LADEZEIT: erst nach den Texturen der Karte — die 39 Posen (0,4 MB) teilten sich sonst mit ihnen die Leitung.
  stoffTexturenBereit().finally(() => { for (const art of BESUCHER_BILDER) ladeTierPosenVor(art); });
  return holeTierPose;
}

/** Höhe des Scheitels über den Füßen (Kartenpixel vor dem Figurenmaßstab); die Körper sind meist 232 von 256 Bildpunkten hoch. */
export function besucherScheitel(art) { return ((TIER_ANSICHT[art]?.kante ?? 60) * (TIER_ANSICHT[art]?.scheitel ?? 232)) / 256; }

/** Sprite-Kante eines Tiers oder Besuchers in Kartenpixeln vor dem Figurenmaßstab. */
export function tierKante(art) { return TIER_ANSICHT[art]?.kante ?? 0; }
