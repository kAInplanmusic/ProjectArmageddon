/**
 * Biomregel-Fassung 20 (TODO 2.5): Sumpfschlamm wird Moor — hält fest, langsames Einsinken, herausspringen geht, Schaden nur
 * untergetaucht und 6 statt 14 je Sekunde. Fassung 19 bitgleich (14, kein Festhalten).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CharacterSystem } from '../src/engine/systems/characterSystem.js';
import {
  BIOMREGELN_LAST, BIOMREGELN_MOOR, BIOMREGELN_STANDARD, MOOR, normalisiereBiomregeln, treibsandFuer, wasserWirkungFuer,
} from '../src/shared/config/biomregeln.js';
import { wasserregelText } from '../src/client/biomregelAnzeige.js';

test('Fassung 20 (Moor) gilt im Standard; 19 bleibt gültig und kennt kein Moor', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_MOOR);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_LAST), BIOMREGELN_LAST);
  assert.equal(wasserWirkungFuer('swamp_sludge', BIOMREGELN_LAST).schaden, 14);
  assert.equal(treibsandFuer('swamp_sludge', BIOMREGELN_LAST), null);
  assert.equal(wasserWirkungFuer('swamp_sludge', BIOMREGELN_MOOR), MOOR);
  assert.deepEqual(treibsandFuer('swamp_sludge', BIOMREGELN_MOOR), { bremse: MOOR.bremse, sinken: MOOR.sinken });
  assert.equal(treibsandFuer('quicksand', BIOMREGELN_MOOR).bremse, 0.25, 'Treibsand unverändert');
  assert.match(wasserregelText('swamp_sludge', BIOMREGELN_MOOR), /^Moor: .*6 Leben je Sekunde/);
});

/** Figur in einem Sumpfbecken (Pegel 1 unter y = 100), 4 s. */
function becken(fassung, { gehen = 0, sprung = 0, y0 = 120 } = {}) {
  const komp = { Position: { x: 200, y: y0 }, Velocity: { x: 0, y: 0 } };
  let schaden = 0;
  const world = {
    services: {
      terrain: { width: 400, height: 400, isSolid: (_x, y) => y >= 300 },
      water: { levelAtWorld: (_x, y) => (y > 100 ? 1 : 0), getLevel: () => 1, flussAn: () => 0 },
      events: { emit() {} },
      match: { wasserSchaden: wasserWirkungFuer('swamp_sludge', fassung)?.schaden ?? null, treibsand: treibsandFuer('swamp_sludge', fassung) },
    },
    isActive: () => true,
    getSystem: () => ({ applyDamage(_w, _id, menge) { schaden += menge; } }),
    getComponent: (_id, k, f) => komp[k]?.[f] ?? 0,
    setComponent: (_id, k, f, w) => { if (komp[k]) komp[k][f] = w; },
  };
  const system = new CharacterSystem();
  let minY = y0;
  for (let t = 0; t < 240; t += 1) {
    if (gehen) komp.Velocity.x = gehen;
    if (sprung && t === 0) komp.Velocity.y = -sprung;
    system.update(world, [1], 1000 / 60);
    minY = Math.min(minY, komp.Position.y);
  }
  return { schaden, dx: komp.Position.x - 200, dy: komp.Position.y - y0, minY };
}

test('Moor: weniger Schaden als der alte Schlamm, langsamer vorwärts, langsamer gesunken; Springen trägt heraus', () => {
  const alt = becken(BIOMREGELN_LAST);
  const neu = becken(BIOMREGELN_MOOR);
  assert.ok(neu.schaden < alt.schaden * 0.5, `Schaden ${alt.schaden} → ${neu.schaden}`);
  assert.ok(neu.dy < alt.dy, `sinkt langsamer (${alt.dy} → ${neu.dy})`);
  const altGehen = becken(BIOMREGELN_LAST, { gehen: 0.5 });
  const neuGehen = becken(BIOMREGELN_MOOR, { gehen: 0.5 });
  assert.ok(neuGehen.dx < altGehen.dx * 0.8, `vorwärts ${altGehen.dx} → ${neuGehen.dx}`);
  const raus = becken(BIOMREGELN_MOOR, { sprung: 9 });
  assert.ok(raus.minY < 100, `Sprung trägt aus dem Moor (${raus.minY})`);
});
