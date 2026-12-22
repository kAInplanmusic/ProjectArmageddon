/**
 * Sandverwehung (Biomregel-Fassung 18, Wunsch des Auftraggebers 2026-12-02: „Sand kann weggewaschen oder weggeblasen werden“).
 *
 * Zu jedem Zugbeginn trägt der Wind lose Oberfläche (Stoffe in `SANDWEHE.stoffe`: Sand, Feinsand, Asche, Pulverschnee,
 * Regolithstaub) ein Stück in Windrichtung: je Spalte die obersten 1–2 Pixel (ab `abAnteil` der Höchstwindstärke), im
 * Sandsturm `sturmTiefe` Pixel. Ein Pixel landet `weite` Spalten weiter oben auf dem Boden; in eine Figur hinein, über den
 * Kartenrand oder in eine bodenlose Spalte wird nichts getragen (das Pixel bleibt liegen).
 *
 * Ausgabe wie der Setzrutsch der Zerstörung: Logeintrag `['r', x1, y1, x2, y2, …]` und Ereignis `terrain_slumped` — der Client
 * verschiebt die Pixel samt Farbe (`client/schuttOptik.js#verschiebeZellen`), lokal und online gleich. Keine Zufallszahl,
 * keine Winkelfunktion; die Spalten laufen vom windabgewandten Ende her, damit verwehter Sand im selben Zug nicht weiterwandert.
 *
 * @module sandWehe
 */
import { stoffAm } from '../shared/stoffkarte.js';
import { stoffById } from '../shared/config/stoffe.js';
import { SANDWEHE } from '../shared/config/biomregeln.js';
import { PLAYER_HALF_WIDTH, PLAYER_HALF_HEIGHT } from '../shared/config/player.js';

const WEHBAR = new Set(SANDWEHE.stoffe);

/**
 * @param {object} q - `terrain` (Maske mit `isSolid`, `setPixel`, `logEintrag`, `width`, `height`, wahlweise `topSolidY`), `stoffkarte`, `events`,
 *   `figuren()` → `[{x, y}]`
 * @param {number} wind - Windwert (±`maxWind`)
 * @param {number} maxWind
 * @param {boolean} [sturm=false] - Sandsturm: volle Tiefe unabhängig vom Wind
 * @returns {number} Zahl der verwehten Pixel
 */
export function verweheSand(q, wind, maxWind, sturm = false) {
  const t = q.terrain;
  const anteil = Math.min(1, Math.abs(wind) / maxWind);
  if (!t || !q.stoffkarte || wind === 0 || (!sturm && anteil < SANDWEHE.abAnteil)) return 0;
  const richtung = wind < 0 ? -1 : 1;
  const tiefe = sturm ? SANDWEHE.sturmTiefe : anteil >= SANDWEHE.starkAb ? 2 : 1;
  const weite = Math.round(SANDWEHE.weiteMin + SANDWEHE.weiteJeAnteil * (sturm ? 1 : anteil));
  const breite = t.width;
  const hoehe = t.height;
  const figuren = q.figuren();
  const inFigur = (x, y) => figuren.some(f => Math.abs(f.x - x) <= PLAYER_HALF_WIDTH + 1 && Math.abs(f.y - y) <= PLAYER_HALF_HEIGHT + 1);
  const oben = new Int32Array(breite).fill(-2);
  const ganzOben = x => {
    if (oben[x] === -2) {
      // Die Maske sucht wortweise (Tick-Ausreißer beim Zugbeginn); der Weg über `isSolid` bleibt für Masken ohne die Methode.
      if (typeof t.topSolidY === 'function') oben[x] = t.topSolidY(x);
      else { let y = 0; while (y < hoehe && !t.isSolid(x, y)) y += 1; oben[x] = y < hoehe ? y : -1; }
    }
    return oben[x];
  };
  const zuege = [];
  for (let i = 0; i < breite && zuege.length < SANDWEHE.maxPixel * 4; i += 1) {
    const x = richtung > 0 ? breite - 1 - i : i;
    const zx = x + richtung * weite;
    if (zx < 0 || zx >= breite) continue;
    for (let n = 0; n < tiefe; n += 1) {
      const y = ganzOben(x);
      if (y <= 0 || y >= hoehe - 2) break;
      if (!WEHBAR.has(stoffById(stoffAm(q.stoffkarte, x, y))?.key)) break;
      const boden = ganzOben(zx);
      if (boden <= 1) break; // bodenlose oder volle Spalte
      const zy = boden - 1;
      if (inFigur(zx, zy)) break;
      t.setPixel(x, y, false);
      t.setPixel(zx, zy, true);
      zuege.push(x, y, zx, zy);
      oben[x] = -2;
      oben[zx] = zy;
    }
  }
  if (zuege.length === 0) return 0;
  t.logEintrag(['r', ...zuege]);
  q.events?.emit('terrain_slumped', { zuege, art: 'wind' });
  return zuege.length / 4;
}

/**
 * Wasser spült Sand fort (Biomregel 18, `SANDWEHE.wasch`): alle `alle` Takte trägt jede Wasserzelle mit Pegel und seitlicher
 * Strömung das oberste Pixel ihres Betts, wenn es verwehbarer Stoff ist, `weite` px stromab auf den Grund dort. Ausgabe wie
 * `verweheSand` (Setzrutsch, `art: 'wasser'`). Liest nur Maske, Stoffkarte und Wasserfeld (deterministisch).
 *
 * @param {object} q - wie `verweheSand`, dazu `wasser` (Wasserfeld mit `levels`, `width`, `height`, `worldScale`, `flussAn`)
 * @param {number} takt - Simulationstakt
 * @returns {number} Zahl der gespülten Pixel
 */
export function wascheSand(q, takt) {
  const r = SANDWEHE.wasch;
  const w = q.wasser;
  const t = q.terrain;
  if (takt % r.alle !== 0 || !w?.levels || typeof w.flussAn !== 'function' || !t || !q.stoffkarte) return 0;
  const s = w.worldScale || 1;
  const figuren = q.figuren?.() ?? [];
  const inFigur = (x, y) => figuren.some(f => Math.abs(f.x - x) <= PLAYER_HALF_WIDTH + 1 && Math.abs(f.y - y) <= PLAYER_HALF_HEIGHT + 1);
  const zuege = [];
  for (let cy = 0; cy < w.height && zuege.length < r.maxPixel * 4; cy += 1) {
    for (let cx = 0; cx < w.width && zuege.length < r.maxPixel * 4; cx += 1) {
      if (w.levels[cy * w.width + cx] < r.pegel) continue;
      const wx = Math.min(t.width - 1, cx * s + (s >> 1));
      const wy = cy * s + (s >> 1);
      const f = w.flussAn(wx, wy);
      if (!(Math.abs(f) >= r.fluss)) continue;
      const grenze = Math.min(t.height - 1, wy + 2 * s + 2);
      let by = wy;
      while (by <= grenze && !t.isSolid(wx, by)) by += 1;
      if (by > grenze || by <= 0 || t.isSolid(wx, by - 1)) continue;
      if (!WEHBAR.has(stoffById(stoffAm(q.stoffkarte, wx, by))?.key)) continue;
      const zx = wx + (f < 0 ? -1 : 1) * r.weite;
      if (zx < 0 || zx >= t.width) continue;
      let zy = Math.max(0, by - 2 * s);
      while (zy < t.height && !t.isSolid(zx, zy)) zy += 1;
      zy -= 1;
      if (zy < 0 || zy >= t.height - 1 || t.isSolid(zx, zy) || inFigur(zx, zy)) continue; // Ziel schon voll (Haufen höher als das Bett): bleibt liegen
      t.setPixel(wx, by, false);
      t.setPixel(zx, zy, true);
      zuege.push(wx, by, zx, zy);
    }
  }
  if (zuege.length === 0) return 0;
  t.logEintrag(['r', ...zuege]);
  q.events?.emit('terrain_slumped', { zuege, art: 'wasser' });
  return zuege.length / 4;
}
