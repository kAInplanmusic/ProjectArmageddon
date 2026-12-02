/**
 * TODO 2.3 „Hintergrund in der Höhle“ (reine Optik): Auf Planeten ist die Ringhöhle über Tunnel mit dem All verbunden; trotzdem
 * wird sie dunkel gefüllt (`planetInneres`), statt die Kulisse durchscheinen zu lassen. Ohne Zentrum bleibt alles wie bisher.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { fuelleHoehlenluft, planetInneres } from '../src/client/gelaendeStil.js';

/** 200 × 200: Planet um (100, 100) mit Kern r < 20, Ringhöhle 20..50, Kruste 50..80, Tunnel nach links (|y-100| < 4). */
function planet() {
  const B = 200; const H = 200;
  const bm = new Uint8Array(B * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < B; x += 1) {
      const r = Math.hypot(x - 100, y - 100);
      const tunnel = x < 100 && Math.abs(y - 100) < 4 && r >= 20;
      if ((r < 20 || (r >= 50 && r < 80)) && !tunnel) bm[y * B + x] = 1;
    }
  }
  bm[10 * B + 100] = 1; // ein „Mond“ weit draußen: zählt nicht
  return { B, H, bm };
}
const zentrum = { x: 100, y: 100 };

test('planetInneres: Ringhöhle innen, All und Tunnelmündung außen', () => {
  const { B, H, bm } = planet();
  const innen = planetInneres(bm, B, H, zentrum);
  assert.equal(innen(100 * B + 135), true, 'Ringhöhle rechts');
  assert.equal(innen(70 * B + 100), true, 'Ringhöhle oben');
  assert.equal(innen(100 * B + 190), false, 'All rechts');
  assert.equal(innen(5 * B + 100), false, 'All oben (hinter dem Mond)');
  assert.equal(innen(100 * B + 30), false, 'Tunnel in Richtung der Öffnung bleibt offen');
});

test('fuelleHoehlenluft: mit Zentrum wird die offene Ringhöhle gefüllt, ohne bleibt sie durchsichtig', () => {
  const { B, H, bm } = planet();
  const ohne = new Uint8ClampedArray(B * H * 4);
  fuelleHoehlenluft(ohne, bm, B, H);
  assert.equal(ohne[(100 * B + 135) * 4 + 3], 0, 'ohne Zentrum: Höhle offen (über den Tunnel)');
  const mit = new Uint8ClampedArray(B * H * 4);
  fuelleHoehlenluft(mit, bm, B, H, undefined, undefined, zentrum);
  assert.ok(mit[(100 * B + 135) * 4 + 3] > 200, 'mit Zentrum: Höhle dunkel gefüllt');
  assert.equal(mit[(100 * B + 190) * 4 + 3], 0, 'All bleibt durchsichtig');
  assert.equal(mit[(5 * B + 100) * 4 + 3], 0, 'auch zwischen Planet und Mond');
});
