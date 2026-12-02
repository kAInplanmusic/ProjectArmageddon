/**
 * Geheimgänge (Geländefassung 23, TODO 2.12f): Durch breite Hügel führt ein versteckter Gang (`GEHEIMGANG.hoehe` px hoch), an beiden
 * Enden durch eine dünne Wand verschlossen (`GEHEIMGANG.wand` bis `GEHEIMGANG.maxWand` px). Im Motor ist der Gang echte Luft; der Client übermalt
 * ihn mit dem Fels darüber, bis ein Krater ihn berührt (`client/geheimgang.js`). Eine Waffe an der Flanke öffnet ihn.
 *
 * Rein und ohne Zufall (die Auswahl folgt der Karte), damit die übrigen Ziehungen des Generators unverändert bleiben.
 *
 * @module geheimgang
 */
import { GEHEIMGANG } from './config/gelaende.js';

/**
 * Gräbt bis zu `GEHEIMGANG.anzahl` Gänge in die Bitmap (1 = fest) und liefert ihre Rechtecke `{x0, y0, x1, y1}` (einschließlich).
 * @param {Uint8Array} bitmap
 * @param {number} breite
 * @param {number} hoehe
 * @param {number} wasserY - Meeresspiegel (Gänge liegen darüber)
 */
export function grabeGeheimgaenge(bitmap, breite, hoehe, wasserY) {
  const G = GEHEIMGANG;
  const fest = (x, y) => x >= 0 && y >= 0 && x < breite && y < hoehe && bitmap[y * breite + x] === 1;
  const lauf = (x, y) => {
    if (!fest(x, y)) return null;
    let a = x; let b = x;
    while (fest(a - 1, y)) a -= 1;
    while (fest(b + 1, y)) b += 1;
    return [a, b];
  };
  const halb = G.hoehe >> 1;
  const kandidaten = [];
  const bis = Math.min(hoehe, wasserY) - halb - G.decke - 8;
  for (let c = Math.max(halb + G.decke + 8, Math.round(hoehe * 0.2)); c < bis; c += 8) {
    for (let x = 0; x < breite;) {
      const r = lauf(x, c);
      if (!r) { x += 1; continue; }
      const [a, b] = r;
      x = b + 1;
      if (b - a < G.minBreite || b - a > G.maxBreite || a === 0 || b === breite - 1) continue;
      // Engste Stelle des Hügels über die Ganghöhe plus Decke und Sohle.
      const m = (a + b) >> 1;
      let links = a; let rechts = b; let ok = true;
      for (let y = c - halb - G.decke; y <= c + halb + G.decke && ok; y += 1) {
        const q = lauf(m, y);
        if (!q) { ok = false; break; }
        links = Math.max(links, q[0]); rechts = Math.min(rechts, q[1]);
      }
      const x0 = links + G.wand;
      const x1 = rechts - G.wand;
      if (!ok || x1 - x0 < G.minBreite) continue;
      // Die Wand auf Ganghöhe bleibt dünn (höchstens `maxWand` px bis zur Luft der Flanke).
      if (links - a + G.wand > G.maxWand || b - rechts + G.wand > G.maxWand) continue;
      kandidaten.push({ x0, y0: c - halb, x1, y1: c + halb - 1, breite: x1 - x0 });
    }
  }
  kandidaten.sort((p, q) => q.breite - p.breite || p.x0 - q.x0 || p.y0 - q.y0);
  const gaenge = [];
  for (const k of kandidaten) {
    if (gaenge.length >= G.anzahl) break;
    if (gaenge.some(g => k.x0 <= g.x1 + G.abstand && k.x1 >= g.x0 - G.abstand)) continue;
    for (let y = k.y0; y <= k.y1; y += 1) bitmap.fill(0, y * breite + k.x0, y * breite + k.x1 + 1);
    gaenge.push({ x0: k.x0, y0: k.y0, x1: k.x1, y1: k.y1 });
  }
  return gaenge;
}

/** Liegt der Punkt `(x, y)` (px) in einem der Gänge `{x0, y0, x1, y1}` (einschließlich)? Geländefassung 24: dort entsteht kein See. */
export function imGeheimgang(gaenge, x, y) {
  if (!gaenge) return false;
  for (const g of gaenge) if (x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1) return true;
  return false;
}
