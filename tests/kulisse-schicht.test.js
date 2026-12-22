import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/*
 * `kulisseUndWasser.js` ist in node nicht ladbar (`import.meta.glob` über `kulissenUrls.js`); geprüft wird
 * deshalb die Funktion `legeKulisseAuf` aus dem Quelltext, mit mitschreibenden Flächen.
 */
const quelle = readFileSync(new URL('../src/client/kulisseUndWasser.js', import.meta.url), 'utf8');
const anfang = quelle.indexOf('function legeKulisseAuf(');
const legeKulisseAuf = new Function('KULISSE_BEWEGT_ANTEIL',
  `${quelle.slice(anfang, quelle.indexOf('\n}\n', anfang) + 2)}; return legeKulisseAuf;`)(0.7);

function aufbau() {
  const flaeche = name => {
    const canvas = { name, width: 100, height: 50 };
    const rufe = [];
    return { canvas, rufe, ctx: { drawImage: bild => rufe.push(bild.name) } };
  };
  const himmel = flaeche('himmel');
  const bewegt = flaeche('bewegt');
  const gesamt = flaeche('gesamt');
  const ziel = flaeche('ziel');
  const r = { width: 200, height: 100, ctx: ziel.ctx };
  const c = { himmel, bewegt };
  const bild = frisch => { ziel.rufe.length = 0; legeKulisseAuf(r, c, frisch, () => gesamt); return [...ziel.rufe]; };
  return { bild, gesamt };
}

test('unveränderte Kulisse liegt als ein Bild auf und wird nur einmal zusammengesetzt', () => {
  const { bild, gesamt } = aufbau();
  assert.deepEqual(bild(true), ['himmel', 'bewegt']);
  assert.deepEqual(bild(false), ['gesamt']);
  assert.deepEqual(bild(false), ['gesamt']);
  assert.deepEqual(gesamt.rufe, ['himmel', 'bewegt']);
  // Neue bewegte Schicht: das zusammengesetzte Bild wird sofort neu gebaut, nicht der alte Stand gezeigt.
  assert.deepEqual(bild(true), ['gesamt']);
  assert.deepEqual(gesamt.rufe, ['himmel', 'bewegt', 'himmel', 'bewegt']);
});

test('wird jedes Bild neu gezeichnet, entsteht kein Umweg', () => {
  const { bild, gesamt } = aufbau();
  for (let i = 0; i < 4; i += 1) assert.deepEqual(bild(true), ['himmel', 'bewegt']);
  assert.deepEqual(gesamt.rufe, []);
});
