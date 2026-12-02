/**
 * Einsturz unter Last (Biomregel-Fassung 19, Wunsch des Auftraggebers 2026-12-02: „Brücken können zusammenbrechen,
 * Felsvorsprünge herunterstürzen“).
 *
 * Zu jedem Zugbeginn prüft der Motor für jede lebende Figur, die steht, den Boden direkt unter den Füßen: Ist er höchstens
 * `LAST.duenn` px dick (faseriger Stoff wie Holz: `LAST.duennHolz`) und liegt darunter Luft, gibt er nach — ein kleiner Krater
 * (`LAST.radius`) unter den Füßen. Trennt er ein Stück ab, stürzt es über die gewöhnliche Inselsuche der Zerstörung
 * (`zerstoerung.js`) samt Figur. Keine Zufallszahl; Reihenfolge nach Entity-ID.
 *
 * @module lastBruch
 */
import { LAST } from '../shared/config/biomregeln.js';
import { PLAYER_HALF_HEIGHT } from '../shared/config/player.js';
import { stoffAm } from '../shared/stoffkarte.js';
import { stoffById } from '../shared/config/stoffe.js';

/**
 * Dicke des Bodens unter einem Fußpunkt: Zahl fester Pixel ab `fuss` abwärts bis zur ersten Luft, höchstens `grenze + 1`.
 * Reicht der Boden bis an den Kartenrand, gilt er als dick (`Infinity`).
 */
export function bodenDicke(terrain, x, fuss, grenze) {
  let n = 0;
  for (let y = fuss; n <= grenze; y += 1, n += 1) {
    if (y >= terrain.height) return Infinity;
    if (!terrain.isSolid(x, y)) return n;
  }
  return n;
}

/**
 * @param {object} q - `terrain` (`isSolid`, `height`), `stoffkarte` (oder `null`), `figuren()` → `[{id, x, y, steht}]`,
 *   `krater(x, y, radius)`, `events`
 * @returns {number} Zahl der Stellen, die nachgegeben haben
 */
export function brichUnterLast(q) {
  const t = q.terrain;
  if (!t || typeof q.krater !== 'function') return 0;
  let n = 0;
  for (const f of [...q.figuren()].sort((a, b) => a.id - b.id)) {
    if (!f.steht) continue;
    const x = Math.round(f.x);
    let fuss = Math.floor(f.y + PLAYER_HALF_HEIGHT);
    while (fuss < t.height && !t.isSolid(x, fuss) && fuss < f.y + PLAYER_HALF_HEIGHT + 3) fuss += 1;
    if (!t.isSolid(x, fuss)) continue;
    const holz = q.stoffkarte ? stoffById(stoffAm(q.stoffkarte, x, fuss))?.bruch === 'faser' : false;
    const grenze = holz ? LAST.duennHolz : LAST.duenn;
    if (bodenDicke(t, x, fuss, grenze) > grenze) continue;
    q.krater(x, fuss + 1, LAST.radius);
    q.events?.emit('last_bricht', { playerId: f.id, x, y: fuss });
    n += 1;
  }
  return n;
}
