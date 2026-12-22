/**
 * LADEZEIT: Nachladen des Spielcodes (Vorladen, Fehlerfall) und Reihenfolge der Match-Bilder.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ladeSpielCode, spielCodeOderMeldung, spielCodeVorladen } from '../src/client/spielCode.js';
import { ohneKommentare } from './helfer/ohne-kommentare.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const lies = (...teile) => fs.readFileSync(path.join(ROOT, ...teile), 'utf8');

/** DOM-Ersatz, gerade groß genug für die Meldung. */
function miniDoc() {
  const element = () => ({
    kinder: [], hoerer: {}, weg: false,
    setAttribute() {}, append(...k) { this.kinder.push(...k); },
    addEventListener(art, fn) { this.hoerer[art] = fn; },
    remove() { this.weg = true; },
  });
  const body = element();
  return {
    body, createElement: element,
    getElementById: id => body.kinder.find(k => k.id === id && !k.weg) ?? null,
  };
}

test('Spielcode: ein Lauf für mehrere Aufrufe; ein Fehlschlag wird nicht gemerkt', async () => {
  let aufrufe = 0;
  const lader = { match: async () => { aufrufe += 1; if (aufrufe === 1) throw new Error('offline'); return { ok: true }; } };
  await assert.rejects(ladeSpielCode('match', lader), /offline/);
  const [a, b] = await Promise.all([ladeSpielCode('match', lader), ladeSpielCode('match', lader)]);
  assert.equal(a, b);
  assert.equal(aufrufe, 2);
});

test('Spielcode: Fehlschlag liefert null, meldet sich einmal und „Erneut versuchen“ ruft erneut', async () => {
  const doc = miniDoc();
  const lader = { replay: async () => { throw new Error('404'); } };
  let nochmal = 0;
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await spielCodeOderMeldung('replay', () => { nochmal += 1; }, { lader, doc }), null);
    assert.equal(await spielCodeOderMeldung('replay', () => { nochmal += 1; }, { lader, doc }), null);
  } finally { console.warn = warn; }
  const offen = doc.body.kinder.filter(k => !k.weg);
  assert.equal(offen.length, 1, 'höchstens eine Meldung');
  const [text, erneut, neu] = offen[0].kinder[0].kinder;
  assert.match(text.textContent, /nicht geladen/);
  assert.match(neu.textContent, /neu laden/);
  erneut.hoerer.click();
  assert.equal(nochmal, 1);
  assert.equal(offen[0].weg, true);
});

test('Spielcode: Vorladen erst nach load und im Leerlauf, nicht im Datensparmodus', async () => {
  const lader = { match: async () => ({}) };
  const warteschlange = [];
  const fenster = {
    document: { readyState: 'loading' },
    addEventListener: (art, fn) => warteschlange.push([art, fn]),
    requestIdleCallback: fn => warteschlange.push(['idle', fn]),
  };
  spielCodeVorladen({ ...fenster, navigator: { connection: { saveData: true } } }, lader);
  assert.equal(warteschlange.length, 0);
  spielCodeVorladen(fenster, lader);
  assert.deepEqual(warteschlange.map(e => e[0]), ['load']);
  warteschlange[0][1]();
  assert.deepEqual(warteschlange.map(e => e[0]), ['load', 'idle']);
});

test('main.js: Motor nur über spielCode, Effekt-Sheets erst nach den Texturen', () => {
  const main = ohneKommentare(lies('src', 'client', 'main.js'));
  assert.doesNotMatch(main, /import\(['"]\.\.\/engine\/(match|replay)\.js['"]\)/);
  assert.match(main, /spielCodeVorladen\(\)/);
  assert.match(main, /stoffTexturenBereit\(\)\)\.finally\(\(\) => this\.renderer\.sheets\.vorladen\(\)\)/);
  assert.match(ohneKommentare(lies('src', 'client', 'tierBilder.js')), /stoffTexturenBereit\(\)\.finally\(/);
});
