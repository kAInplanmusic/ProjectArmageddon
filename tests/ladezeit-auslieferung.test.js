/** LADEZEIT: Waffen-Icons im Bau und Cache-Regel des Web-Zugangs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { WEAPONS } from '../src/shared/config/weapons.js';
import { waffenIcons } from '../vite.config.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const lies = (...teile) => fs.readFileSync(path.join(ROOT, ...teile), 'utf8');

test('Jedes Waffen-Icon liegt im Bau unter dem Pfad, den iconUrlFor anfragt', () => {
  const dateien = new Set();
  waffenIcons.generateBundle.call({ emitFile: f => dateien.add(f.fileName) });
  const basis = 'http://spiel/assets/index-abcdefgh.js';
  const fehlen = WEAPONS.filter(w => w.iconPath && !dateien.has(new URL(w.iconPath, basis).pathname.slice(1)));
  assert.ok(WEAPONS.some(w => w.iconPath));
  assert.deepEqual(fehlen.map(w => w.id), []);
});

test('Web-Zugang: /assets/* liegt einen Tag im Cache, nie unbegrenzt (fehlende Dateien kommen als Startseite mit 200)', () => {
  const kopf = lies('public', '_headers');
  assert.match(kopf, /^\/assets\/\*\n {2}Cache-Control: public, max-age=86400$/m);
  assert.doesNotMatch(kopf, /^ {2}Cache-Control:.*immutable/m);
});
