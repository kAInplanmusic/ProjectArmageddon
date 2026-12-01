/**
 * Götter-Launen (TODO 2.13o, Regeln in `shared/config/goetter.js`): Plan der Besuche von Günther und Cookie je Partie.
 *
 * Reine Funktion über einen Seed-RNG (Zweig `GOETTER`): dieselbe Ziehung ergibt denselben Plan.
 *
 * @module goetterLaune
 */
import { GOETTER_LAUNEN, GOETTER_DAUER, GOETTER_HORIZONT, GOETTER_COOKIE_X } from '../shared/config/goetter.js';

function ganz(rng, min, max) { return min + Math.floor(rng.next() * (max - min + 1)); }

/** Besuche ohne Überschneidung: sortierte Startrunden, jede Dauer endet vor dem nächsten Start. */
function besuche(rng, regel, horizont, mitX) {
  if (!regel) return [];
  if (regel === 'dauer') return [{ start: 1, ende: GOETTER_DAUER, ...(mitX ? { x: GOETTER_COOKIE_X[0] + rng.next() * (GOETTER_COOKIE_X[1] - GOETTER_COOKIE_X[0]) } : {}) }];
  const [aMin, aMax, dMin, dMax] = regel;
  const anzahl = ganz(rng, aMin, aMax);
  const starts = new Set();
  for (let v = 0; v < anzahl * 12 && starts.size < anzahl; v += 1) starts.add(ganz(rng, 1, horizont));
  const sortiert = [...starts].sort((a, b) => a - b);
  return sortiert.map((start, i) => {
    const naechster = sortiert[i + 1] ?? Infinity;
    const ende = Math.min(start + ganz(rng, dMin, dMax) - 1, naechster - 1);
    return { start, ende, ...(mitX ? { x: GOETTER_COOKIE_X[0] + rng.next() * (GOETTER_COOKIE_X[1] - GOETTER_COOKIE_X[0]) } : {}) };
  });
}

/**
 * Zieht die Laune der Partie und die Besuche beider Götter.
 * @param {{next: () => number}} rng - Zweig `GOETTER`
 * @returns {{laune: string, guenther: {start:number, ende:number}[], cookie: {start:number, ende:number, x:number}[]}}
 */
export function planeGoetter(rng, horizont = GOETTER_HORIZONT) {
  const launen = Object.keys(GOETTER_LAUNEN);
  const summe = launen.reduce((s, l) => s + GOETTER_LAUNEN[l].gewicht, 0);
  let rest = rng.next() * summe;
  let laune = launen[launen.length - 1];
  for (const l of launen) { rest -= GOETTER_LAUNEN[l].gewicht; if (rest < 0) { laune = l; break; } }
  const regel = GOETTER_LAUNEN[laune];
  return Object.freeze({
    laune,
    guenther: Object.freeze(besuche(rng, regel.guenther, horizont, false)),
    cookie: Object.freeze(besuche(rng, regel.cookie, horizont, true)),
  });
}

/** Der Besuch, der `runde` enthält, oder `null`. */
export function besuchIn(liste, runde) {
  return liste.find(b => runde >= b.start && runde <= b.ende) ?? null;
}
