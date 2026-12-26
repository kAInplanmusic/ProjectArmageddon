/** Sprechblasen der Tiere decken das Namensschild der Figur am Zug nicht zu (EndSSOT 5.18). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { blaseAusweichen } from '../src/client/tierBuehne.js';

const blase = { x: 100, y: 50, breite: 60, hoehe: 20 };

test('Überschneidung: die Blase steigt über das Schild', () => {
  const frei = { x: 80, y: 35, breite: 60, hoehe: 25 };
  assert.ok(blaseAusweichen(blase, frei) + 7 < frei.y, 'auch der Zipfel liegt darüber');
});

test('Ohne Schild oder ohne Überschneidung bleibt sie an ihrem Ort', () => {
  assert.equal(blaseAusweichen(blase, null), 50);
  assert.equal(blaseAusweichen(blase, { x: 200, y: 35, breite: 60, hoehe: 25 }), 50);
  assert.equal(blaseAusweichen(blase, { x: 80, y: 80, breite: 60, hoehe: 25 }), 50);
});
