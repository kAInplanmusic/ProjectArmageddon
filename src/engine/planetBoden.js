/**
 * Dinge auf dem Planeten (Biomregel-Fassung 24, TODO 2.12a): Kisten, Geschütze, Minen, Fässer und abgetrennte
 * Geländestücke richten sich zur Kartenmitte statt nach unten. Gegenstück zu `planetFigur.js` (Figuren).
 *
 * Determinismus: nur `+ − · /` und `Math.sqrt`, keine Winkelfunktionen.
 *
 * @module planetBoden
 */
import { untenAn } from './planetFigur.js';

const fest = (terrain, x, y) => terrain.isSolid(Math.floor(x), Math.floor(y));

/**
 * Bodenpunkt NEBEN einer Stelle: `versatz` px entlang der Oberfläche (positiv = im Uhrzeigersinn), dann aus dem Fels
 * heraus bzw. zur Mitte bis auf den Boden. Der Punkt liegt `abstand` px über der Oberfläche; `null` ohne Boden.
 * (Fassung 21 deutete stattdessen `x` als Stelle am Kartenrand; ein Geschütz stand dann auf der falschen Planetenseite.)
 */
export function planetBodenNahe(terrain, zentrum, x, y, versatz = 0, abstand = 0) {
  const start = untenAn(x, y, zentrum);
  const radius = Math.sqrt((zentrum.x - x) ** 2 + (zentrum.y - y) ** 2);
  // Tangente „rechts“ wie in `sprungRadial`; danach zurück auf denselben Abstand zur Mitte.
  const { ux, uy } = untenAn(x + start.uy * versatz, y - start.ux * versatz, zentrum);
  let r = radius;
  const px = () => zentrum.x - ux * r;
  const py = () => zentrum.y - uy * r;
  const grenze = terrain.width + terrain.height;
  if (fest(terrain, px(), py())) {
    while (fest(terrain, px(), py())) { r += 1; if (r > grenze) return null; }
    r -= 1; // letzter fester Punkt unter der Oberfläche
  } else {
    while (!fest(terrain, px(), py())) { r -= 1; if (r <= 0) return null; }
  }
  const aus = { x: px() - ux * abstand, y: py() - uy * abstand };
  return aus.x < 0 || aus.y < 0 || aus.x >= terrain.width || aus.y >= terrain.height ? null : aus;
}

/** Zielt der Winkel nach rechts (1) oder links (−1)? Auf dem Planeten entlang der Oberfläche, ohne `zentrum` waagrecht. */
export function seiteEntlang(zentrum, x, y, winkel) {
  const { ux, uy } = zentrum ? untenAn(x, y, zentrum) : { ux: 0, uy: 1 };
  return Math.cos(winkel) * uy + Math.sin(winkel) * ux < 0 ? -1 : 1;
}

/** Liegt in Richtung Mitte innerhalb von `reichweite` px Boden? */
export function liegtRadial(terrain, zentrum, x, y, reichweite) {
  const { ux, uy } = untenAn(x, y, zentrum);
  for (let i = 0; i <= reichweite; i += 1) if (fest(terrain, x + ux * i, y + uy * i)) return true;
  return false;
}

/**
 * Sinkt um höchstens `strecke` px zur Mitte, bis der Boden `abstand` px entfernt ist.
 * @returns {{x:number, y:number, liegt:boolean}}
 */
export function sinkeRadial(terrain, zentrum, x, y, abstand, strecke) {
  for (let i = 0; i < strecke; i += 1) {
    if (liegtRadial(terrain, zentrum, x, y, abstand)) return { x, y, liegt: true };
    const dx = zentrum.x - x;
    const dy = zentrum.y - y;
    if (dx * dx + dy * dy < 4) return { x, y, liegt: true }; // in der Mitte zieht nichts mehr
    const { ux, uy } = untenAn(x, y, zentrum);
    x += ux;
    y += uy;
  }
  return { x, y, liegt: liegtRadial(terrain, zentrum, x, y, abstand) };
}

/** Hebt eine verschüttete Stelle von der Mitte weg, bis sie frei ist (höchstens `max` px). */
export function hebeRadial(terrain, zentrum, x, y, max = 400) {
  const { ux, uy } = untenAn(x, y, zentrum);
  for (let i = 0; i < max && fest(terrain, x, y); i += 1) { x -= ux; y -= uy; }
  return { x, y };
}

/**
 * Weg eines starren Geländestücks zur Mitte: eine feste Folge von Einzelschritten (1 px waagrecht oder senkrecht) entlang der
 * Geraden vom Schwerpunkt zur Mitte. `naechster()` liefert den nächsten Schritt, `null` am Ziel.
 */
export class InselWeg {
  #rx; #ry; #sx; #sy; #fehler = 0;

  constructor(x, y, zentrum) {
    const dx = Math.round(zentrum.x - x);
    const dy = Math.round(zentrum.y - y);
    this.#rx = Math.abs(dx);
    this.#ry = Math.abs(dy);
    this.#sx = dx < 0 ? -1 : 1;
    this.#sy = dy < 0 ? -1 : 1;
    this.richtung = untenAn(x, y, zentrum);
    this.rest = this.#rx + this.#ry;
  }

  naechster() {
    if (this.rest <= 0) return null;
    this.rest -= 1;
    // Bresenham in Viererschritten: Abweichung von der Geraden klein halten.
    const a = this.#fehler + this.#ry;
    const b = this.#fehler - this.#rx;
    if (this.#ry === 0 || (this.#rx > 0 && Math.abs(a) <= Math.abs(b))) { this.#fehler = a; return { dx: this.#sx, dy: 0 }; }
    this.#fehler = b;
    return { dx: 0, dy: this.#sy };
  }
}
