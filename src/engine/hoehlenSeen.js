/**
 * Seen in Höhlen (Geländefassung 22, TODO 2.2): Beim Partiebeginn bekommt jeder geschlossene Hohlraum über dem Meeresspiegel
 * (Luft, die weder den Himmel noch den Kartenrand erreicht) einen flachen See am Grund: höchstens `HOEHLEN_SEEN.maxTiefe` px tief
 * (unter der halben Figurenhöhe) und höchstens `HOEHLEN_SEEN.anteil` der Hohlraumhöhe, damit niemand darin ertrinkt. Wird die Höhle aufgeschossen, läuft das Wasser
 * mit dem Wasserlauf (Biomregel 5) aus. Rechnet auf dem Raster des Wasserfelds, ohne Zufall.
 *
 * @module hoehlenSeen
 */
import { HOEHLEN_SEEN } from '../shared/config/gelaende.js';

/**
 * @param {object} feld - Wasserfeld (`width`, `height`, `worldScale`, `setLevel`, `getLevel`)
 * @param {(gx:number, gy:number) => boolean} fest - fest auf dem Wasserraster
 * @param {number} spiegel - Meeresspiegel als Rasterzeile (darunter ist schon geflutet)
 * @returns {{seen:number, zellen:number}}
 */
export function fuelleHoehlenSeen(feld, fest, spiegel) {
  const W = feld.width;
  const H = feld.height;
  const s = feld.worldScale || 1;
  const grenze = Math.min(H, spiegel);
  const marke = new Int32Array(W * H); // 0 = unbesucht, -1 = außen, k > 0 = Hohlraum k
  const stapel = [];
  const flute = (start, wert, liste) => {
    stapel.length = 0;
    stapel.push(start);
    marke[start] = wert;
    while (stapel.length) {
      const i = stapel.pop();
      if (liste) liste.push(i);
      const x = i % W;
      const y = (i - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= grenze) continue;
        const j = ny * W + nx;
        if (marke[j] !== 0 || fest(nx, ny)) continue;
        marke[j] = wert;
        stapel.push(j);
      }
    }
  };
  // 1. Außenluft: alles, was vom oberen Rand, den Seitenrändern oder dem Meer (Zeile über dem Spiegel) erreichbar ist.
  for (let x = 0; x < W; x += 1) {
    if (!fest(x, 0) && marke[x] === 0) flute(x, -1, null);
    const y = grenze - 1;
    if (y > 0 && !fest(x, y) && marke[y * W + x] === 0) flute(y * W + x, -1, null);
  }
  for (let y = 0; y < grenze; y += 1) {
    for (const x of [0, W - 1]) if (!fest(x, y) && marke[y * W + x] === 0) flute(y * W + x, -1, null);
  }
  // 2. Geschlossene Hohlräume: flacher See am Grund.
  const maxTiefe = Math.max(1, Math.floor(HOEHLEN_SEEN.maxTiefe / s));
  let seen = 0;
  let zellen = 0;
  let k = 0;
  for (let i = 0; i < W * grenze; i += 1) {
    if (marke[i] !== 0 || fest(i % W, (i - (i % W)) / W)) continue;
    k += 1;
    const raum = [];
    flute(i, k, raum);
    if (raum.length < HOEHLEN_SEEN.minZellen) continue;
    let oben = Infinity;
    let unten = -1;
    for (const j of raum) { const y = Math.floor(j / W); if (y < oben) oben = y; if (y > unten) unten = y; }
    const tiefe = Math.min(maxTiefe, Math.floor((unten - oben + 1) * HOEHLEN_SEEN.anteil));
    if (tiefe < 1) continue;
    const ab = unten - tiefe + 1;
    let n = 0;
    for (const j of raum) if (Math.floor(j / W) >= ab) { feld.setLevel(j % W, Math.floor(j / W), 1); n += 1; }
    if (n > 0) { seen += 1; zellen += n; }
  }
  return { seen, zellen };
}
