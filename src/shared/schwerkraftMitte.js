/**
 * Schwerkraft zur Kartenmitte (TODO 2.12a, Schritt B; Spezifikation `docs/auftraege/schwerkraft-rund.md`).
 *
 * Auf Planetenkarten (Kartenarten `planet`, `rundPlanet`, `schwebendeInsel`, Sonderbiome `planet_*`; Entscheidung des
 * Auftraggebers 2026-12-01: nur Planeten, runde Höhlen bleiben „unten“) zieht die Schwerkraft der Geschosse zum Schwerpunkt
 * des festen Geländes der STARTKARTE. Server und Client rechnen ihn aus derselben Karte gleich aus (nur Ganzzahlen).
 *
 * Determinismus: nur `+ − · /` und `Math.sqrt` (IEEE 754, exakt gerundet), keine Winkelfunktionen.
 *
 * @module schwerkraftMitte
 */

/** Kartenarten mit Anziehung zur Mitte. */
export const MITTE_KARTENARTEN = Object.freeze(['planet', 'rundPlanet', 'schwebendeInsel']);
/** Abtastraster für den Schwerpunkt (px). */
const RASTER = 4;
/** Innerhalb dieses Anteils der kürzeren Kartenseite nimmt die Anziehung linear ab (keine Division durch 0). */
export const KERN_ANTEIL = 0.08;

/** Zieht die Schwerkraft auf dieser Karte zur Mitte? */
export function mitteAktiv({ kartenart = null, biom = null } = {}) {
  return MITTE_KARTENARTEN.includes(kartenart) || (typeof biom === 'string' && biom.startsWith('planet_'));
}

/**
 * Schwerpunkt des festen Geländes `{x, y, kern}` oder `null` (keine feste Zelle).
 * @param {(x:number, y:number) => boolean} istFest
 */
export function schwerpunkt(istFest, breite, hoehe) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < hoehe; y += RASTER) {
    for (let x = 0; x < breite; x += RASTER) {
      if (!istFest(x, y)) continue;
      sx += x;
      sy += y;
      n += 1;
    }
  }
  if (n === 0) return null;
  return { x: Math.round(sx / n), y: Math.round(sy / n), kern: Math.round(Math.min(breite, hoehe) * KERN_ANTEIL) };
}

/**
 * Schwerkraftvektor an `(x, y)` mit Betrag `g` zur Mitte `zentrum` (im Kern linear schwächer).
 * @returns {{gx:number, gy:number}}
 */
export function zugZurMitte(x, y, g, zentrum) {
  const dx = zentrum.x - x;
  const dy = zentrum.y - y;
  const r = Math.sqrt(dx * dx + dy * dy);
  if (r === 0) return { gx: 0, gy: 0 };
  const f = r < zentrum.kern ? r / zentrum.kern : 1;
  return { gx: (g * f * dx) / r, gy: (g * f * dy) / r };
}
