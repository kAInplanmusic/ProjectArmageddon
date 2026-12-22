import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legeSchichtAuf, zeichneVignette } from '../src/client/bildschirmSchichten.js';
import { zeichneNebelVorn, zeichneSturmHimmel } from '../src/client/wetterZeichnen.js';

/** Zeichenfläche, die nur mitschreibt. */
function flaeche(breite = 320, hoehe = 180) {
  const rufe = [];
  const verlauf = { addColorStop: () => {} };
  const ctx = new Proxy({ canvas: { width: breite, height: hoehe }, globalAlpha: 1 }, {
    get(ziel, k) {
      if (k in ziel) return ziel[k];
      return (...a) => { rufe.push([k, ...a, ziel.globalAlpha]); return verlauf; };
    },
  });
  return { ctx, rufe, zahl: name => rufe.filter(r => r[0] === name).length };
}

/** Ersetzt `document` für die Dauer von `lauf`; liefert die angelegten Flächen. */
function mitDocument(lauf) {
  const angelegt = [];
  const vorher = globalThis.document;
  globalThis.document = {
    createElement: () => {
      const f = flaeche(0, 0);
      const canvas = { width: 0, height: 0, getContext: () => f.ctx };
      angelegt.push({ canvas, f });
      return canvas;
    },
  };
  try { lauf(angelegt); } finally { globalThis.document = vorher; }
}

test('Vignette: der Verlauf wird einmal gemalt, danach nur noch aufgelegt', () => {
  mitDocument(angelegt => {
    const ziel = flaeche();
    for (let i = 0; i < 5; i += 1) zeichneVignette(ziel.ctx);
    assert.equal(ziel.zahl('createRadialGradient'), 0, 'kein Verlauf je Bild auf dem Ziel');
    assert.equal(ziel.zahl('drawImage'), 5);
    assert.equal(angelegt.length, 1);
    assert.equal(angelegt[0].f.zahl('createRadialGradient'), 1);
    assert.deepEqual([angelegt[0].canvas.width, angelegt[0].canvas.height], [320, 180]);
  });
});

test('Schicht: neue Größe malt neu in dieselbe Fläche, Deckkraft 0 zeichnet nichts', () => {
  mitDocument(angelegt => {
    const ziel = flaeche();
    let gemalt = 0;
    const male = () => { gemalt += 1; };
    legeSchichtAuf(ziel.ctx, 'x', 100, 50, male, 0.5);
    legeSchichtAuf(ziel.ctx, 'x', 100, 50, male, 0.25);
    legeSchichtAuf(ziel.ctx, 'x', 200, 50, male, 0.25);
    legeSchichtAuf(ziel.ctx, 'x', 200, 50, male, 0);
    assert.equal(gemalt, 2);
    assert.equal(angelegt.length, 1);
    assert.deepEqual(ziel.rufe.map(r => [r[0], r.at(-1)]), [['drawImage', 0.5], ['drawImage', 0.25], ['drawImage', 0.25]]);
    assert.equal(ziel.ctx.globalAlpha, 1);
  });
});

test('Sturm und Dunst legen je Bild ein fertiges Bild auf, mit der Wetterstärke als Deckkraft', () => {
  mitDocument(() => {
    const ziel = flaeche();
    const p = { ctx: ziel.ctx, b: 320, h: 180, t: 1, still: true, richtung: 1, boe: 1 };
    zeichneSturmHimmel(p, 0.6);
    zeichneNebelVorn(p, 0.6);
    zeichneSturmHimmel(p, 0.6);
    zeichneNebelVorn(p, 0.6);
    assert.equal(ziel.zahl('createLinearGradient'), 0);
    const deckung = ziel.rufe.filter(r => r[0] === 'drawImage' && r.length === 5).map(r => r.at(-1).toFixed(2));
    assert.deepEqual(deckung, ['0.30', '0.12', '0.30', '0.12']);
  });
});

test('ohne document wird direkt gemalt', () => {
  const ziel = flaeche();
  zeichneVignette(ziel.ctx);
  assert.equal(ziel.zahl('createRadialGradient'), 1);
  assert.equal(ziel.zahl('fillRect'), 1);
});
