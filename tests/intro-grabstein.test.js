import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import { introFaellig, INTRO_MERKER } from '../src/client/intro.js';
import { grabVariante } from '../src/client/grabsteinBild.js';

const speicher = (werte = {}) => ({ getItem: (k) => werte[k] ?? null });

test('Intro: nur beim ersten Besuch eines normalen Browsers', () => {
  assert.equal(introFaellig({ navigator: {}, localStorage: speicher() }), true);
  assert.equal(introFaellig({ navigator: {}, localStorage: speicher({ [INTRO_MERKER]: '1' }) }), false);
  assert.equal(introFaellig({ navigator: { webdriver: true }, localStorage: speicher() }), false);
  assert.equal(introFaellig({ navigator: {}, matchMedia: () => ({ matches: true }), localStorage: speicher() }), false);
  assert.equal(introFaellig({ navigator: {} }), false, 'ohne Speicher käme es jedes Mal wieder');
});

test('Intro und Grabsteine: die eingebundenen Dateien liegen im Repo', () => {
  for (const datei of ['intro-granate.mp4', 'grabsteine/g0.webp', 'grabsteine/g1.webp', 'grabsteine/g2.webp']) {
    assert.ok(existsSync(new URL(`../src/client/assets/design/${datei}`, import.meta.url)), datei);
  }
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /src="\/src\/client\/intro\.js"/);
});

test('Grabstein-Variante: stabil je Figur, immer eine der drei', () => {
  assert.deepEqual([0, 1, 2, 3, 4, -5, undefined].map(grabVariante), [0, 1, 2, 0, 1, 2, 0]);
});
