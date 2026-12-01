/**
 * Ereignisfassung 14 (TODO 2.13c, 2.13i): Hurrikan und UFO-Kiste mit seltener Waffe. Fassung 13 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { WEAPONS } from '../src/shared/config/weapons.js';
import { createRng } from '../src/shared/prng.js';
import { EREIGNISSE, EREIGNISSE_BIOMWELT, EREIGNISSE_HURRIKAN, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';

function welt(gewichte14, fassung = EREIGNISSE_HURRIKAN, zufall = 0.1, biom = undefined) {
  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, preset: 'hills', biom, ereignisse: EREIGNISSE_BIOMWELT });
  m.start();
  m.consumeEvents();
  let i = 0;
  const folge = Array.isArray(zufall) ? zufall : [zufall];
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => folge[Math.min(i++, folge.length - 1)] }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte14, gewichte13: gewichte14 }, fassung);
  return { m, sys };
}
const ereignis = (m, art) => m.consumeEvents().filter(e => e.type === 'ereignis').map(e => e.payload).find(e => e.art === art);

test('Fassung 14 bleibt gültig (Standard ist neuer), Fassung 13 ebenso', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_HURRIKAN);
  assert.equal(normalisiereEreignisse(EREIGNISSE_BIOMWELT), EREIGNISSE_BIOMWELT);
});

test('Hurrikan: volle Windstärke, Figuren im Freien gestoßen, Kisten wehen in Windrichtung, kein Schaden', () => {
  const { m, sys } = welt({ hurrikan: 1 });
  const h = m.tierKontext;
  h.legeKiste(createRng(1), 900, h.surfaceYAt(900) - 14);
  const kisten = h.kisten().map(k => ({ ...k }));
  const leben = m.players.map(p => m.world.getComponent(p.entityId ?? p.id, 'Health', 'current'));
  assert.equal(sys.rundenbeginn(3), 'hurrikan');
  const e = ereignis(m, 'hurrikan');
  assert.ok(Math.abs(m.wind) > 0 && Math.sign(m.wind) === e.richtung, 'volle Windstärke in Richtung des Sturms');
  assert.ok(e.gestossen.length > 0);
  assert.ok(e.kisten.length > 0, 'Kisten fliegen mit');
  for (const k of e.kisten) assert.ok(Math.sign(k.nach.x - k.von.x) === e.richtung || k.nach.x === 20 || k.nach.x === m.width - 20);
  const nachher = h.kisten();
  assert.ok(nachher.some(k => !kisten.some(v => v.id === k.id && v.x === k.x)), 'eine Kiste liegt woanders');
  assert.deepEqual(m.players.map(p => m.world.getComponent(p.entityId ?? p.id, 'Health', 'current')), leben, 'kein Schaden');
});

test('Kein Hurrikan im All; Fassung 13 kennt ihn nicht', () => {
  const all = welt({ hurrikan: 1, erdbeben: 0.0001 }, EREIGNISSE_HURRIKAN, 0.1, 'kosmos');
  assert.equal(all.sys.rundenbeginn(3), 'erdbeben');
  assert.ok(!('hurrikan' in EREIGNISSE.gewichte13), 'die Tabelle der Fassung 13 kennt ihn nicht');
});

test('UFO-Absturz der Fassung 14 hinterlässt eine Kiste mit epischer oder legendärer Waffe', () => {
  const { m, sys } = welt({ ufo: 1 }, EREIGNISSE_HURRIKAN, [0.1, 0.1, 0.1, 0.9, 0.5, 0.5, 0.5]);
  const vorher = new Set(m.tierKontext.kisten().map(k => k.id));
  sys.rundenbeginn(3);
  assert.equal(ereignis(m, 'ufo').ausgang, 'absturz');
  const neu = m.tierKontext.kisten().find(k => !vorher.has(k.id));
  assert.ok(neu, 'Kiste liegt');
  const index = m.world.getComponent(neu.id, 'Crate', 'weaponId');
  const waffe = WEAPONS.find(w => w.index === index);
  assert.ok(waffe && ['epic', 'legendary'].includes(waffe.powerTier), `seltene Waffe (${waffe?.powerTier})`);
});
