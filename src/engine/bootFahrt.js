/**
 * Schlauchboot über Wasser (Waffenfassung 24, TODO 2.12f „Boote“, Entscheidung des Auftraggebers 2026-12-02: Variante 2).
 *
 * Liegt in Zielrichtung (Vorzeichen von cos(Winkel)) innerhalb von `BOOT.suche` px Wasser, folgt die Fahrt dem Wasser und legt am
 * ersten trockenen Ufer an (höchstens `BOOT.max` px). Ohne Wasser in Reichweite oder ohne Ufer liefert die Funktion `null`; der
 * Aufrufer versetzt dann wie bisher. Reine Rechnung über Maske und Wasserfeld (deterministisch).
 *
 * @module bootFahrt
 */
import { BOOT } from '../shared/config/waffen-fassung.js';
import { WET_LEVEL } from '../shared/config/water.js';
import { PLAYER_HALF_WIDTH, PLAYER_HALF_HEIGHT } from '../shared/config/player.js';
import { bodenNaheHoehe } from './boden.js';

/** Steht in dieser Spalte nahe der Höhe `y` (−40 … +120 px) Wasser an der Oberfläche? */
function wasserIn(quelle, wasser, x, y) {
  for (let yy = Math.max(0, Math.round(y) - 40); yy <= Math.round(y) + 120; yy += 4) {
    if (quelle.terrain.isSolid(Math.floor(x), yy)) return false;
    if ((wasser.levelAtWorld?.(x, yy) ?? 0) >= WET_LEVEL) return true;
  }
  return false;
}

/**
 * @param {object} quelle - Schussquelle (`world`, `terrain`, `width`)
 * @param {number} playerId
 * @param {number} winkel - Zielwinkel (Richtung der Fahrt: rechts bei cos ≥ 0)
 * @returns {{dx:number, dy:number, strecke:number}|null}
 */
export function bootFahrt(quelle, playerId, winkel) {
  const wasser = quelle.world.services?.water;
  if (!wasser || !quelle.terrain) return null;
  const x0 = quelle.world.getComponent(playerId, 'Position', 'x') ?? 0;
  const y0 = quelle.world.getComponent(playerId, 'Position', 'y') ?? 0;
  const richtung = Math.cos(winkel) >= 0 ? 1 : -1;
  const imFeld = x => x >= PLAYER_HALF_WIDTH && x <= quelle.width - PLAYER_HALF_WIDTH;
  // 1. Wasser in Reichweite?
  let start = null;
  for (let d = 0; d <= BOOT.suche; d += 4) {
    const px = x0 + richtung * d;
    if (!imFeld(px)) break;
    if (wasserIn(quelle, wasser, px, y0)) { start = px; break; }
  }
  if (start === null) return null;
  // 2. Dem Wasser folgen bis zum ersten trockenen Ufer.
  let ufer = null;
  for (let d = 0; d <= BOOT.max; d += 4) {
    const px = start + richtung * d;
    if (!imFeld(px)) break;
    if (wasserIn(quelle, wasser, px, y0)) continue;
    const boden = bodenNaheHoehe(quelle, Math.round(px), y0);
    if (boden < 0 || quelle.terrain.isSolid(Math.floor(px), Math.floor(boden - PLAYER_HALF_HEIGHT))) break; // Wand: keine Landung
    ufer = { x: px + richtung * BOOT.landeAbstand, y: boden };
    break;
  }
  if (!ufer || !imFeld(ufer.x)) return null;
  const y = bodenNaheHoehe(quelle, Math.round(ufer.x), ufer.y);
  if (y < 0) return null;
  quelle.world.setComponent(playerId, 'Position', 'x', ufer.x);
  quelle.world.setComponent(playerId, 'Position', 'y', y);
  quelle.world.setComponent(playerId, 'Velocity', 'x', 0);
  quelle.world.setComponent(playerId, 'Velocity', 'y', 0);
  return { dx: ufer.x - x0, dy: y - y0, strecke: Math.abs(ufer.x - x0) };
}
