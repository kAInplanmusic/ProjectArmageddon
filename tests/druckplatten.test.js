/**
 * Bodenobjektfassung 10 (TODO 2.12f): Druckplatten. Eine Figur auf der Platte löst einmal aus: Steinschlag, Falle oder Kisten.
 * Explosionen lösen Platten nicht aus. Fassung 9 legt keine Platten.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BODENOBJEKTE_BIOM_3, BODENOBJEKTE_AUSLOESER, BODENOBJEKTE_STANDARD, normalisiereBodenobjekte, PLATTEN } from '../src/shared/config/bodenobjekte.js';

const partie = (seed, bodenobjekte) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', bodenobjekte });
  m.start();
  return m;
};
const platten = m => (m.getState().bodenobjekte ?? []).filter(o => o.typ === 'platte');

test('Fassung 10 bleibt gültig (Standard ist neuer), 9 bleibt gültig und legt keine Platten', () => {
  assert.ok(BODENOBJEKTE_STANDARD >= BODENOBJEKTE_AUSLOESER);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_BIOM_3), BODENOBJEKTE_BIOM_3);
  assert.equal(platten(partie(3, BODENOBJEKTE_BIOM_3)).length, 0);
});

test('Der Kartenaufbau legt 1–2 Platten; eine Figur darauf löst genau einmal aus', () => {
  const wirkungen = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const m = partie(seed, BODENOBJEKTE_AUSLOESER);
    const liste = platten(m);
    assert.ok(liste.length >= PLATTEN.liegendMin && liste.length <= PLATTEN.liegendMax, `Seed ${seed}: ${liste.length}`);
    const p = liste[0];
    const id = m.activePlayerId;
    m.world.setComponent(id, 'Position', 'x', p.x);
    m.world.setComponent(id, 'Position', 'y', p.y - 10);
    m.world.setComponent(id, 'Velocity', 'x', 0);
    m.world.setComponent(id, 'Velocity', 'y', 0);
    m.consumeEvents();
    m.step();
    const e = m.consumeEvents().find(x => x.type === 'platte_ausgeloest');
    assert.ok(e, `Seed ${seed}: ausgelöst`);
    wirkungen.add(e.payload.wirkung);
    assert.ok(!platten(m).some(q => q.id === p.id), 'die Platte ist verbraucht');
    m.step();
    assert.ok(!m.consumeEvents().some(x => x.type === 'platte_ausgeloest' && x.payload.platteId === p.id), 'nur einmal');
  }
  assert.deepEqual([...wirkungen].sort(), Object.keys(PLATTEN.wirkungen).sort(), 'alle drei Wirkungen kommen vor');
});

test('Explosionen lösen Platten nicht aus', () => {
  const m = partie(3, BODENOBJEKTE_AUSLOESER);
  const p = platten(m)[0];
  m.bodenobjektSystem?.explosionBei?.(p.x, p.y, 80);
  for (let i = 0; i < 3; i += 1) m.step();
  assert.ok(platten(m).some(q => q.id === p.id), 'Platte liegt noch');
});
