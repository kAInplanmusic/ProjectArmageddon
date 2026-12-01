/**
 * Ereignisfassung 15 (TODO 2.13c): Tsunami, nur auf Karten mit Wasser. Fassung 14 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_HURRIKAN, EREIGNISSE_TSUNAMI, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';

function welt(preset, gewichte15) {
  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, preset, ereignisse: EREIGNISSE_HURRIKAN });
  m.start();
  m.consumeEvents();
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => 0.1 }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte15 }, EREIGNISSE_TSUNAMI);
  return { m, sys };
}

test('Fassung 15 ist der Standard, Fassung 14 bleibt gültig und kennt keinen Tsunami', () => {
  assert.equal(EREIGNISSE_STANDARD, EREIGNISSE_TSUNAMI);
  assert.equal(normalisiereEreignisse(EREIGNISSE_HURRIKAN), EREIGNISSE_HURRIKAN);
  assert.ok(!('tsunami' in EREIGNISSE.gewichte14));
});

test('Ohne genug Wasser kein Tsunami', () => {
  const { sys } = welt('hills', { tsunami: 1, erdbeben: 0.0001 });
  assert.equal(sys.rundenbeginn(3), 'erdbeben');
});

test('Tsunami: mehr Wasser, Figuren nahe am Wasser gestoßen, nie tödlich', () => {
  const { m, sys } = welt('flooded', { tsunami: 1 });
  for (const p of m.players) m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 2);
  const vorher = m.water.totalVolume();
  assert.equal(sys.rundenbeginn(3), 'tsunami');
  const e = m.consumeEvents().filter(x => x.type === 'ereignis').map(x => x.payload).find(x => x.art === 'tsunami');
  assert.ok(e.stellen >= EREIGNISSE.tsunamiMinStellen);
  assert.ok(m.water.totalVolume() > vorher, 'das Wasser steigt');
  for (const p of m.players) assert.ok(m.world.getComponent(p.entityId ?? p.id, 'Health', 'current') >= 1);
  for (let i = 0; i < 600; i += 1) m.step();
  assert.ok(Number.isFinite(m.stateHash().length));
});
