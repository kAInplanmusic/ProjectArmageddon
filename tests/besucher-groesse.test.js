/** Größe der Besucher gegen die Spielfigur (vom Auftraggeber am 2026-12-22 festgelegt), gemessen am Pixelinhalt der Bilder. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { SPRITE_HOEHE } from '../src/client/figuren.js';
import { tierKante } from '../src/client/tierBilder.js';

/** Höhe des sichtbaren Körpers in Bildpunkten (PNG, 8 Bit, RGBA oder Palette). */
function koerperhoehe(datei) {
  const b = readFileSync(datei);
  const breite = b.readUInt32BE(16), hoehe = b.readUInt32BE(20);
  assert.ok(b[24] === 8 && (b[25] === 6 || b[25] === 3) && b[28] === 0, `${datei}: RGBA oder Palette mit 8 Bit`);
  const bpp = b[25] === 6 ? 4 : 1;
  const teile = [];
  let deckung = Buffer.alloc(0);
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') teile.push(b.subarray(i + 8, i + 8 + n)); if (b.toString('latin1', i + 4, i + 8) === 'tRNS') deckung = b.subarray(i + 8, i + 8 + n); i += 12 + n; }
  const roh = inflateSync(Buffer.concat(teile)), z = breite * bpp;
  let vor = new Uint8Array(z), oben = -1, unten = -1;
  for (let y = 0; y < hoehe; y++) {
    const f = roh[y * (z + 1)], zeile = new Uint8Array(z);
    for (let x = 0; x < z; x++) {
      const a = x >= bpp ? zeile[x - bpp] : 0, o = vor[x], c = x >= bpp ? vor[x - bpp] : 0, p = a + o - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - o), pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? o : c;
      zeile[x] = roh[y * (z + 1) + 1 + x] + [0, a, o, (a + o) >> 1, paeth][f];
    }
    for (let x = bpp - 1; x < z; x += bpp) if ((bpp === 4 ? zeile[x] : deckung[zeile[x]] ?? 255) > 60) { if (oben < 0) oben = y; unten = y; break; }
    vor = zeile;
  }
  return unten - oben + 1;
}

const SOLL = { heiler: 0.9, pilzschamanin: 1, strickoma: 1, blondine: 1.05, schrotthaendler: 1.1, dealer: 1.2, yeti: 1.5 };

test('Besucher stehen in der festgelegten Größe neben der Spielfigur', () => {
  const figur = SPRITE_HOEHE * 0.93; // sichtbarer Anteil des Figurenbilds (`INHALT_ANTEIL`)
  for (const [art, soll] of Object.entries(SOLL)) {
    const ist = (koerperhoehe(new URL(`../src/client/assets/besucher/${art}/stehen.png`, import.meta.url)) / 256) * tierKante(art) / figur;
    assert.ok(Math.abs(ist - soll) < 0.02, `${art}: ${ist.toFixed(2)} statt ${soll}`);
  }
});

test('Besucher stehen auf dem Boden neben der Figur, auch am Hang', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const width = 1000, height = 600, bitmap = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) for (let y = 300 + Math.round((x - 300) / 2); y < height; y++) if (y >= 0) bitmap[y * width + x] = 1; // Gefälle nach rechts
  const bild = { width: 256, height: 256 };
  const fuss = (art, x, n = {}) => {
    const b = new TierBuehne(); b.karteBreite = width;
    b.besucherBild = () => ({ bild, anker: { x: 128, y: 240 }, kante: 60, spiegeln: false });
    b.fest = (x, y) => x >= 0 && x < width && y >= 0 && y < height && bitmap[y * width + x] === 1;
    b.ereignis('ereignis', { art, x, y: 300 + (x - 300) / 2 - 10, ...n }); // Körpermitte der Figur
    for (let i = 0; i < 60; i++) b.schritt({}, 1 / 60);
    let y = null;
    const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 40 }) : k === 'translate' ? (tx, ty) => { y ??= [tx, ty]; } : () => {}), set: () => true });
    b.zeichne(ctx);
    return y;
  };
  for (const [art, n] of [['heiler'], ['strickoma'], ['blondine', { ausgang: 'kuss' }], ['yeti'], ['dealer', { phase: 'angebot' }]]) {
    for (const x of [300, 700]) { const [bx, by] = fuss(art, x, n); assert.ok(Math.abs(by - (300 + (bx - 300) / 2)) <= 1, `${art} bei ${x}: ${by}`); }
  }
});

test('An einer Klippe steht der Besucher auf der Seite mit Boden', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const width = 1000, height = 600, bitmap = new Uint8Array(width * height);
  for (let x = 0; x <= 310; x++) for (let y = 300; y < height; y++) bitmap[y * width + x] = 1; // rechts von 310 Abgrund
  const b = new TierBuehne(); b.karteBreite = width; // Kartenmitte liegt rechts: dort wäre er sonst
  b.fest = (x, y) => x >= 0 && x < width && y >= 0 && y < height && bitmap[y * width + x] === 1;
  b.ereignis('ereignis', { art: 'heiler', x: 300, y: 290 });
  assert.deepEqual([b.blasen[0].x, b.blasen[0].y], [254, 300]);
});
