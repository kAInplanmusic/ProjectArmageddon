/**
 * Waffenfassung 24 (TODO 2.12f „Boote“, Variante 2): Das Schlauchboot fährt über Wasser zum anderen Ufer; ohne Wasser versetzt es wie
 * bisher. Fassung 23 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController, WATER_SCALE } from '../src/engine/match.js';
import { WAFFEN_TURM, WAFFEN_BOOT, WAFFEN_STANDARD, BOOT, normalisiereWaffen } from '../src/shared/config/waffen-fassung.js';

/** Karte mit einem Becken (200 px breit) voll Wasser; die Figur am Zug steht 40 px links davon. */
function becken(waffen, { mitWasser = true } = {}) {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, preset: 'flat', waffen, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  const c = Math.round(m.width / 2);
  const boden = m.surfaceYAt(c);
  // Das Becken ist nach oben offen (die Karte ist nicht ganz eben: von oben bis 40 px unter den Boden in der Mitte freiräumen).
  for (let x = c - 100; x <= c + 100; x += 1) for (let y = 0; y < boden + 40; y += 1) m.terrain.setPixel(x, y, false);
  if (mitWasser) {
    for (let gx = Math.ceil((c - 100) / WATER_SCALE); gx <= Math.floor((c + 100) / WATER_SCALE); gx += 1) {
      for (let gy = Math.ceil((boden + 4) / WATER_SCALE); gy < Math.floor((boden + 40) / WATER_SCALE); gy += 1) m.water.setLevel(gx, gy, 1);
    }
  }
  const id = m.activePlayerId;
  const ufer = c - 140;
  m.world.setComponent(id, 'Position', 'x', ufer);
  m.world.setComponent(id, 'Position', 'y', m.surfaceYAt(ufer) - 11);
  m.world.setComponent(id, 'Velocity', 'x', 0);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  m.inventory.register(id, ['pa_131']);
  m.inventory.selectWeapon(id, 'pa_131');
  m.consumeEvents();
  return { m, id, c };
}

test('Fassung 24 ist der Standard; 23 bleibt gültig', () => {
  assert.equal(WAFFEN_STANDARD, WAFFEN_BOOT);
  assert.equal(normalisiereWaffen(WAFFEN_TURM), WAFFEN_TURM);
  assert.ok(BOOT.max >= 300);
});

test('Über das Becken: die Figur legt am anderen Ufer an (rechts vom Wasser), mit Meldung', () => {
  const { m, id, c } = becken(WAFFEN_BOOT);
  const r = m.fire(id, 0.2, 50, 'pa_131');
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const x = m.world.getComponent(id, 'Position', 'x');
  assert.ok(x > c + 100 && x < c + 100 + 40, `am rechten Ufer (${x}, Becken bis ${c + 100})`);
  const e = m.consumeEvents().find(v => v.type === 'boot_fahrt');
  assert.ok(e && e.payload.strecke > 200, 'Meldung mit Strecke');
});

test('Fassung 23 und ohne Wasser: versetzt nur wie bisher (50 px)', () => {
  const alt = becken(WAFFEN_TURM);
  const x0 = alt.m.world.getComponent(alt.id, 'Position', 'x');
  alt.m.fire(alt.id, 0.2, 50, 'pa_131');
  assert.ok(Math.abs(alt.m.world.getComponent(alt.id, 'Position', 'x') - x0) <= 60, 'Fassung 23: kurzer Versatz');
  const trocken = becken(WAFFEN_BOOT, { mitWasser: false });
  const y0 = trocken.m.world.getComponent(trocken.id, 'Position', 'x');
  trocken.m.fire(trocken.id, 0.2, 50, 'pa_131');
  assert.ok(Math.abs(trocken.m.world.getComponent(trocken.id, 'Position', 'x') - y0) <= 60, 'ohne Wasser: kurzer Versatz');
  assert.ok(!trocken.m.consumeEvents().some(v => v.type === 'boot_fahrt'));
});
