/**
 * Bodenobjektfassung 12 (TODO 2.12f): Druckplatten starten auch ein Ereignis oder beamen zum Portal. Fassung 11 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../../src/engine/match.js';
import { BODENOBJEKTE_SACKEN, BODENOBJEKTE_PLATTEN_2, BODENOBJEKTE_STANDARD, PLATTEN, normalisiereBodenobjekte } from '../../src/shared/config/bodenobjekte.js';
import { EREIGNISSE_STANDARD } from '../../src/shared/config/ereignisse.js';

const partie = (seed, bodenobjekte) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', bodenobjekte, ereignisse: EREIGNISSE_STANDARD, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  return m;
};
const platten = m => (m.getState().bodenobjekte ?? []).filter(o => o.typ === 'platte');

function trete(m) {
  const p = platten(m)[0];
  const id = m.activePlayerId;
  m.world.setComponent(id, 'Position', 'x', p.x);
  m.world.setComponent(id, 'Position', 'y', p.y - 10);
  m.world.setComponent(id, 'Velocity', 'x', 0);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  m.consumeEvents();
  m.step();
  return { id, e: m.consumeEvents() };
}

test('Fassung 12 ist erreicht (Standard 13 seit den Booten); 11 bleibt gültig', () => {
  assert.ok(BODENOBJEKTE_STANDARD >= BODENOBJEKTE_PLATTEN_2, 'der Standard bringt mindestens die Druckplatten mit');
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_SACKEN), BODENOBJEKTE_SACKEN);
  assert.deepEqual(Object.keys(PLATTEN.wirkungen12).sort(), ['ereignis', 'falle', 'kisten', 'portal', 'steinschlag']);
});

test('Über viele Seeds kommen Ereignis und Portal (oder ihr Rückfall Kistenfund) vor; das Ereignis ist ein echtes Ereignis', () => {
  const gesehen = new Set();
  let ereignisGestartet = false;
  let gebeamt = false;
  for (let seed = 1; seed <= 40; seed += 1) {
    const m = partie(seed, BODENOBJEKTE_PLATTEN_2);
    if (!platten(m).length) continue;
    const { id, e } = trete(m);
    const p = e.find(x => x.type === 'platte_ausgeloest')?.payload;
    if (!p) continue;
    gesehen.add(p.wirkung);
    if (p.wirkung === 'ereignis') {
      assert.ok(p.ereignis, 'Art des Ereignisses steht in der Meldung');
      if (e.some(x => x.type === 'ereignis')) ereignisGestartet = true;
    }
    if (p.wirkung === 'portal') {
      const sprung = e.find(x => x.type === 'portal_sprung');
      assert.ok(sprung && sprung.payload.playerId === id, 'Figur gebeamt');
      assert.equal(m.world.getComponent(id, 'Position', 'x'), sprung.payload.nach.x);
      gebeamt = true;
    }
  }
  assert.ok(gesehen.has('ereignis') && ereignisGestartet, `Ereignis kam vor (${[...gesehen]})`);
  assert.ok(gebeamt || gesehen.has('kisten'), 'Portal (oder Rückfall) kam vor');
});

test('Fassung 11: nur die drei alten Wirkungen', () => {
  for (let seed = 1; seed <= 15; seed += 1) {
    const m = partie(seed, BODENOBJEKTE_SACKEN);
    if (!platten(m).length) continue;
    const p = trete(m).e.find(x => x.type === 'platte_ausgeloest')?.payload;
    if (p) assert.ok(Object.keys(PLATTEN.wirkungen).includes(p.wirkung), p.wirkung);
  }
});
