/**
 * Figuren auf dem Planeten (TODO 2.12a, Schritt C1; Spezifikation `docs/auftraege/schwerkraft-rund.md`).
 *
 * Ab Biomregel-Fassung 13 fallen, landen und stehen Figuren auf Planetenkarten entlang der Schwerkraft zur Mitte
 * (`shared/schwerkraftMitte.js`): „unten“ ist die Richtung zur Mitte, „oben“ die Gegenrichtung. Die Position einer Figur ist
 * wie bisher ihr Körpermittelpunkt; die Füße liegen `PLAYER_HALF_HEIGHT` in Richtung „unten“.
 *
 * Determinismus: nur `+ − · /` und `Math.sqrt`, keine Winkelfunktionen.
 *
 * @module planetFigur
 */
import { PLAYER_HALF_HEIGHT } from '../shared/config/player.js';

/** Einheitsvektor „unten“ (zur Mitte) an `(x, y)`; in der Mitte selbst nach unten (+y). */
export function untenAn(x, y, zentrum) {
  const dx = zentrum.x - x;
  const dy = zentrum.y - y;
  const r = Math.sqrt(dx * dx + dy * dy);
  return r === 0 ? { ux: 0, uy: 1 } : { ux: dx / r, uy: dy / r };
}

/**
 * Erste feste Stelle auf dem Weg der Füße von `(x0, y0)` nach `(x1, y1)` (Schritt 1 px) oder `null`.
 * @returns {{x:number, y:number}|null}
 */
export function ersterFesterPunkt(terrain, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy)));
  for (let i = 0; i <= n; i += 1) {
    const px = x0 + (dx * i) / n;
    const py = y0 + (dy * i) / n;
    if (terrain.isSolid(Math.floor(px), Math.floor(py))) return { x: px, y: py };
  }
  return null;
}

/** Steht die Figur? Ein Punkt knapp unter den Füßen (in Richtung Mitte) ist fest und sie bewegt sich nicht nach „oben“. */
export function amBodenRadial(terrain, x, y, vx, vy, zentrum) {
  const { ux, uy } = untenAn(x, y, zentrum);
  if (vx * ux + vy * uy < -0.5) return false; // Bewegung von der Mitte weg: in der Luft
  return terrain.isSolid(Math.floor(x + ux * (PLAYER_HALF_HEIGHT + 1)), Math.floor(y + uy * (PLAYER_HALF_HEIGHT + 1)));
}

/** Sprungimpuls auf dem Planeten: `impuls` nach „oben“, `seite` entlang der Tangente (positiv = im Uhrzeigersinn, wie „rechts“ oben auf dem Planeten). */
export function sprungRadial(x, y, impuls, seite, zentrum) {
  const { ux, uy } = untenAn(x, y, zentrum);
  // Tangente „rechts“: oben auf dem Planeten (unten = (0, 1)) zeigt sie nach (1, 0).
  const tx = uy;
  const ty = -ux;
  return { vx: -ux * impuls + tx * seite, vy: -uy * impuls + ty * seite };
}

/**
 * Ein Physikschritt einer Figur auf dem Planeten. Liefert die neue Lage und Geschwindigkeit und, bei einer Landung, das
 * Aufpralltempo entlang „unten“ (für den Fallschaden).
 *
 * @returns {{x:number, y:number, vx:number, vy:number, gelandet:boolean, aufprall:number}}
 */
export function figurSchrittRadial({ terrain, x, y, vx, vy, g, zentrum, reibung = 0.85, wasser = false }) {
  let { ux, uy } = untenAn(x, y, zentrum);
  vx += ux * g * (wasser ? 0.25 : 1);
  vy += uy * g * (wasser ? 0.25 : 1);
  if (wasser) { vx *= 0.72; vy *= 0.72; } else { vx *= 0.995; vy *= 0.995; }
  const nx = x + vx;
  const ny = y + vy;
  const runter = vx * ux + vy * uy; // Tempo zur Mitte
  if (terrain && runter > 0) {
    const fussAlt = { x: x + ux * PLAYER_HALF_HEIGHT, y: y + uy * PLAYER_HALF_HEIGHT };
    const neu = untenAn(nx, ny, zentrum);
    const fussNeu = { x: nx + neu.ux * PLAYER_HALF_HEIGHT, y: ny + neu.uy * PLAYER_HALF_HEIGHT };
    const treffer = ersterFesterPunkt(terrain, fussAlt.x, fussAlt.y, fussNeu.x, fussNeu.y);
    if (treffer) {
      ({ ux, uy } = untenAn(treffer.x, treffer.y, zentrum));
      // Körpermitte eine halbe Körperhöhe über dem Aufsetzpunkt (gegen „unten“), Bewegung zur Mitte gelöscht.
      const tx = uy;
      const ty = -ux;
      const tang = (vx * tx + vy * ty) * reibung;
      return { x: treffer.x - ux * (PLAYER_HALF_HEIGHT + 0.5), y: treffer.y - uy * (PLAYER_HALF_HEIGHT + 0.5), vx: tx * tang, vy: ty * tang, gelandet: true, aufprall: runter };
    }
  }
  if (terrain && terrain.isSolid(Math.floor(nx), Math.floor(ny))) return { x, y, vx: vx * -0.2, vy: vy * -0.2, gelandet: false, aufprall: 0 };
  return { x: nx, y: ny, vx, vy, gelandet: false, aufprall: 0 };
}

/**
 * Gehen auf dem Planeten (Schritt C2): `tempo` px entlang der Tangente („rechts“ = oben auf dem Planeten nach rechts), dann
 * entlang „unten“ auf die Oberfläche setzen. Stufen bis `maxStufe` px hinauf, Abstiege bis `maxAbstieg` px; höher ist
 * blockiert, tiefer ist ein Abgrund (die Figur geht weiter und fällt).
 *
 * @returns {{x:number, y:number, blockiert:boolean, abgrund:boolean}}
 */
export function gehSchrittRadial(terrain, x, y, richtung, tempo, zentrum, werte) {
  const { ux, uy } = untenAn(x, y, zentrum);
  const nx = x + uy * richtung * tempo;
  const ny = y - ux * richtung * tempo;
  const blockiert = { x, y, blockiert: true, abgrund: false };
  const neu = untenAn(nx, ny, zentrum);
  const fest = (s) => terrain.isSolid(Math.floor(nx + neu.ux * (PLAYER_HALF_HEIGHT + s)), Math.floor(ny + neu.uy * (PLAYER_HALF_HEIGHT + s)));
  if (fest(-werte.maxStufe - 1)) return blockiert; // zu hohe Stufe oder Wand
  for (let s = -werte.maxStufe; s <= werte.maxAbstieg; s += 1) {
    if (!fest(s)) continue;
    const mitteX = nx + neu.ux * (s - 0.5);
    const mitteY = ny + neu.uy * (s - 0.5);
    if (terrain.isSolid(Math.floor(mitteX), Math.floor(mitteY))) return blockiert; // Kopffreiheit
    return { x: mitteX, y: mitteY, blockiert: false, abgrund: false };
  }
  return { x: nx, y: ny, blockiert: false, abgrund: true };
}

/**
 * Biomregel 15 (TODO 2.12a): ein Bodenpunkt rund um den Planeten. `t` (0 bis 1) läuft im Uhrzeigersinn um den Kartenrand
 * (oben links beginnend); von dort geht es geradewegs zur Mitte, aus festem Rand heraus, bis zum ersten festen Punkt. Zurück kommt der Punkt
 * `abstand` px davor (nach außen) oder `null`, wenn der Strahl nichts trifft. Nur `+ − · /` und `sqrt` (deterministisch).
 */
export function planetBodenpunkt(terrain, zentrum, breite, hoehe, t, abstand = 0) {
  const u = Math.min(1, Math.max(0, t)) * 2 * (breite + hoehe);
  const [rx, ry] = u < breite ? [u, 0]
    : u < breite + hoehe ? [breite - 1, u - breite]
      : u < 2 * breite + hoehe ? [breite - (u - breite - hoehe), hoehe - 1]
        : [0, hoehe - (u - 2 * breite - hoehe)];
  // Erst aus festem Rand (Kartenboden, Felsen am Rand) heraus, dann bis zum ersten festen Punkt.
  const sx = zentrum.x - rx;
  const sy = zentrum.y - ry;
  const n = Math.max(1, Math.ceil(Math.sqrt(sx * sx + sy * sy)));
  let frei = false;
  let treffer = null;
  for (let i = 0; i <= n && !treffer; i += 1) {
    const px = rx + (sx * i) / n;
    const py = ry + (sy * i) / n;
    const fest = terrain.isSolid(Math.floor(px), Math.floor(py));
    if (!fest) frei = true;
    else if (frei) treffer = { x: px, y: py };
  }
  if (!treffer) return null;
  const dx = zentrum.x - treffer.x;
  const dy = zentrum.y - treffer.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x: treffer.x - (dx / d) * abstand, y: treffer.y - (dy / d) * abstand };
}
