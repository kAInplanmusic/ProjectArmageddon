/**
 * Laufvorhersage (nur Anzeige, Online): Die Figur am eigenen Zug läuft sofort mit, statt in Schritten
 * zu den 20-Hz-Snapshots zu springen.
 *
 * Der Server bleibt die Quelle der Wahrheit. Der Client rechnet ab dem letzten Snapshot dieselben Schritte
 * (`gehSchritt`, dieselbe reine Funktion wie der Motor) so viele Takte weiter, wie seit dem Eintreffen
 * vergangen sind, und gleitet nach einem Stopp weich auf die Serverposition zurück (Rekonziliation).
 * Nichts davon fließt in den Zustand: Positionen, Fallschaden und Treffer entscheidet allein der Server.
 *
 * @module laufVorhersage
 */
import { gehSchritt, glaetteSchwung, klassenTempo } from '../engine/systems/bewegungSystem.js';
import { gehSchrittRadial } from '../engine/planetFigur.js';
import { BEWEGUNG } from '../shared/config/bewegung.js';
import { GLAETTE } from '../shared/config/biomregeln.js';
import { PLAYER_HALF_HEIGHT } from '../shared/config/player.js';
import { stoffAm } from '../shared/stoffkarte.js';
import { stoffById } from '../shared/config/stoffe.js';

/** Höchstens so viele Takte (200 ms) wird vorausgerechnet — bei Funkstille nicht ins Leere laufen. */
const MAX_VORAUS_TAKTE = 12;
/** Zeitkonstante der Rückführung auf die Serverposition (ms). */
const GLAETTUNG_MS = 70;
/** Ab diesem Abstand (px) springt die Anzeige, statt zu gleiten (Teleport, Stoß, Sturz). */
const SPRUNG_PX = 40;

/** Reibung unter den Füßen aus der Stoffkarte (derselbe Punkt wie im Motor, `BewegungSystem#stoffUnter`) oder `null` ohne Karte. */
export function reibungAus(stoffkarte) {
  return stoffkarte ? (x, y) => stoffById(stoffAm(stoffkarte, x, y + PLAYER_HALF_HEIGHT + 2))?.reibung ?? 1 : null;
}

/** Höchster glaubhafter Schwung (px je Takt) aus zwei Snapshots; darüber war es ein Stoß oder Teleport. */
const SCHWUNG_MAX = 4;

/**
 * Rechnet `takte` Geh-Schritte ab (x, y) vor. Hört an Wänden und Kanten auf (den Sturz rechnet der Server).
 *
 * @returns {{x:number, y:number}}
 */
function extrapoliereGehen({ isSolid, breite, x, y, richtung, tempo, takte, zentrum = null }) {
  const terrain = { isSolid, width: breite };
  let punkt = { x, y };
  const n = Math.max(0, Math.min(MAX_VORAUS_TAKTE, Math.floor(takte)));
  for (let i = 0; i < n; i += 1) {
    // Biomregel 13 (TODO 2.12a C2): auf Planeten derselbe radiale Schritt wie der Motor.
    const ziel = zentrum ? gehSchrittRadial(terrain, punkt.x, punkt.y, richtung, tempo, zentrum, BEWEGUNG) : gehSchritt(terrain, punkt.x, punkt.y, richtung, tempo);
    if (ziel.blockiert) break;
    punkt = { x: ziel.x, y: ziel.y };
    if (ziel.abgrund) break;
  }
  return punkt;
}

/**
 * Rechnet `takte` Takte auf Eis vor (Biomregel 16): Anlauf mit gedrückter Taste, Ausrutschen ohne. Endet das Eis,
 * geht die Figur mit gedrückter Taste normal weiter und bleibt sonst stehen (wie im Motor).
 */
function extrapoliereEis({ isSolid, breite, x, y, richtung, tempo, takte, zentrum = null, schwung, reibungAn }) {
  const terrain = { isSolid, width: breite };
  let punkt = { x, y };
  let v = schwung;
  const n = Math.max(0, Math.min(MAX_VORAUS_TAKTE, Math.floor(takte)));
  for (let i = 0; i < n; i += 1) {
    const reibung = reibungAn(punkt.x, punkt.y);
    if (reibung < GLAETTE.schwelle) {
      v = glaetteSchwung(v, richtung !== 0 ? richtung * tempo : null, reibung);
      if (richtung === 0 && Math.abs(v) < GLAETTE.stopp) break;
    } else if (richtung !== 0) v = richtung * tempo;
    else break;
    const seite = v < 0 ? -1 : 1;
    const ziel = zentrum ? gehSchrittRadial(terrain, punkt.x, punkt.y, seite, Math.abs(v), zentrum, BEWEGUNG) : gehSchritt(terrain, punkt.x, punkt.y, seite, Math.abs(v));
    if (ziel.blockiert) break;
    punkt = { x: ziel.x, y: ziel.y };
    if (ziel.abgrund) break;
  }
  return punkt;
}

export class LaufVorhersage {
  /** Letzter Serverstand der Figur (`id`, `x`, `tick`) und der daraus gemessene Schwung (nur auf Eis gebraucht). */
  #stand = null;
  #schwung = 0;
  #richtung = 0;
  #angezeigt = null;
  #zuletzt = 0;

  get richtung() { return this.#richtung; }

  /** Die Absicht des Spielers (Taste gedrückt/losgelassen). */
  setzeRichtung(richtung) { this.#richtung = richtung; }

  /** Vergisst die Glättung (Zugwechsel, Teleport, neue Partie). */
  zuruecksetzen() { this.#angezeigt = null; this.#richtung = 0; this.#stand = null; this.#schwung = 0; }

  /** Schwung aus zwei Serverständen: der Snapshot trägt ihn nicht, der Weg je Takt verrät ihn. */
  #messeSchwung(figur, tick) {
    const alt = this.#stand;
    if (alt && alt.id === figur.entityId && alt.tick === tick) return;
    this.#stand = { id: figur.entityId, x: figur.x, tick };
    const takte = alt && alt.id === figur.entityId ? tick - alt.tick : 0;
    const v = takte > 0 ? (figur.x - alt.x) / takte : 0;
    this.#schwung = Math.abs(v) <= SCHWUNG_MAX ? v : 0;
  }

  /**
   * Die anzuzeigende Position der eigenen Figur am Zug.
   *
   * @param {{x:number,y:number,classId?:number,archetypeId?:number,sidegradeId?:string|null}} figur - Serverstand
   * @param {{isSolid:function, breite:number, jetzt:number, snapshotAt:number, tick?:number, reibungAn?:function|null}} umgebung -
   *   `reibungAn(x, y)` = Reibung unter den Füßen (nur mit Biomregel 16), `tick` = Takt des Snapshots
   * @returns {{x:number, y:number}}
   */
  anzeige(figur, { isSolid, breite, jetzt, snapshotAt, klassen, zentrum = null, tick = 0, reibungAn = null }) {
    let ziel = { x: figur.x, y: figur.y };
    this.#messeSchwung(figur, tick);
    if (isSolid && reibungAn && reibungAn(figur.x, figur.y) < GLAETTE.schwelle) {
      ziel = extrapoliereEis({
        isSolid, breite, x: figur.x, y: figur.y, richtung: this.#richtung,
        tempo: klassenTempo(figur.classId, figur.archetypeId, figur.sidegradeId, klassen),
        takte: Math.max(0, jetzt - snapshotAt) * 0.06, zentrum, schwung: this.#schwung, reibungAn,
      });
    } else if (this.#richtung !== 0 && isSolid) {
      ziel = extrapoliereGehen({
        isSolid, breite, x: figur.x, y: figur.y, richtung: this.#richtung,
        tempo: klassenTempo(figur.classId, figur.archetypeId, figur.sidegradeId, klassen),
        takte: Math.max(0, jetzt - snapshotAt) * 0.06, zentrum,
      });
    }
    const alt = this.#angezeigt;
    if (!alt || Math.abs(alt.x - ziel.x) > SPRUNG_PX || Math.abs(alt.y - ziel.y) > SPRUNG_PX) {
      this.#angezeigt = ziel;
    } else {
      const dt = Math.max(0, jetzt - this.#zuletzt);
      const k = 1 - Math.exp(-dt / GLAETTUNG_MS);
      this.#angezeigt = { x: alt.x + (ziel.x - alt.x) * k, y: ziel.y };
    }
    this.#zuletzt = jetzt;
    return this.#angezeigt;
  }
}

export default LaufVorhersage;
