import assert from 'node:assert/strict';
import test from 'node:test';

import { reichweitenText } from '../src/client/waffenMenue.js';
import { weitenFaktor } from '../src/shared/reichweite.js';

// EndSSOT 3.4 (BAL-1), Anzeigeteil: `maxRange` eines Geschosses gilt nur für das neutrale Klassenprofil.
test('Geschoss: Reichweite ist als „bei neutralem Profil" gekennzeichnet', () => {
  assert.equal(reichweitenText({ delivery: 'projectile', maxRange: 919 }, 3840), 'Reichweite 919 bei neutralem Profil');
});

test('Strahl: Länge wie im Motor mit der Kartenbreite, ohne Karte mit Bezugsgröße', () => {
  const strahl = { delivery: 'hitscan', maxRange: 500 };
  assert.equal(reichweitenText(strahl, 3840), `Strahlweite ${Math.round(500 * weitenFaktor(3840))}`);
  assert.equal(reichweitenText(strahl), 'Strahlweite 500 auf 1920er Karte');
});
