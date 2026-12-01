/**
 * Ereignisfassung 11 (TODO 2.13h–j): Unglücke — Flugzeugabsturz, UFO, U-Boot-Unfall. Nie tödlich; das U-Boot nur mit Wasser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_BESUCHER, EREIGNISSE_UNGLUECKE, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';

function bereit(gewichte11, preset = 'hills', zufall = 0.1) {
  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, preset, ereignisse: EREIGNISSE_BESUCHER });
  m.start();
  m.consumeEvents();
  let i = 0;
  const folge = Array.isArray(zufall) ? zufall : [zufall];
  const rng = { next: () => folge[Math.min(i++, folge.length - 1)] };
  const sys = new (m.ereignisSystem.constructor)(m, rng, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte11 }, EREIGNISSE_UNGLUECKE);
  return { m, sys };
}
const ereignis = m => m.consumeEvents().filter(e => e.type === 'ereignis').map(e => e.payload);
const leben = m => m.players.map(p => m.world.getComponent(p.entityId ?? p.id, 'Health', 'current'));

test('Fassung 11 bleibt gültig (Standard ist neuer), Fassung 10 ebenso', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_UNGLUECKE);
  assert.equal(normalisiereEreignisse(EREIGNISSE_BESUCHER), EREIGNISSE_BESUCHER);
  assert.equal(normalisiereEreignisse(EREIGNISSE_UNGLUECKE), EREIGNISSE_UNGLUECKE);
});

test('Flugzeugabsturz: Krater, Kisten, nie tödlich', () => {
  const { m, sys } = bereit({ flugzeugabsturz: 1 });
  for (const p of m.players) m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 2);
  const kisten = m.tierKontext.kisten().length;
  assert.equal(sys.rundenbeginn(3), 'flugzeugabsturz');
  const e = ereignis(m).find(x => x.art === 'flugzeugabsturz');
  assert.ok(e && Number.isFinite(e.x) && Number.isFinite(e.y));
  assert.ok(e.kisten >= 1 && m.tierKontext.kisten().length === kisten + e.kisten, 'Kisten fallen heraus');
  for (const l of leben(m)) assert.ok(l >= 1, 'nie tödlich');
});

test('UFO: Entführung versetzt eine Figur weit weg; Absturz reißt Krater und lässt eine Kiste', () => {
  const ent = bereit({ ufo: 1 }, 'hills', [0.1, 0.1, 0.1, 0.1, 0.95, 0.05, 0.5]);
  const vorher = ent.m.players.map(p => ent.m.world.getComponent(p.entityId ?? p.id, 'Position', 'x'));
  assert.equal(ent.sys.rundenbeginn(3), 'ufo');
  const e = ereignis(ent.m).find(x => x.art === 'ufo');
  assert.equal(e.ausgang, 'entfuehrung');
  assert.ok(Math.abs(e.nach.x - e.von.x) >= EREIGNISSE.ufoMinWeg);
  const idx = ent.m.players.findIndex(p => (p.entityId ?? p.id) === e.playerId);
  assert.notEqual(ent.m.world.getComponent(e.playerId, 'Position', 'x'), vorher[idx]);

  const ab = bereit({ ufo: 1 }, 'hills', [0.1, 0.1, 0.1, 0.9, 0.5, 0.5, 0.5]);
  const kisten = ab.m.tierKontext.kisten().length;
  ab.sys.rundenbeginn(3);
  const a = ereignis(ab.m).find(x => x.art === 'ufo');
  assert.equal(a.ausgang, 'absturz');
  assert.equal(a.kiste, true);
  assert.equal(ab.m.tierKontext.kisten().length, kisten + 1);
});

test('U-Boot nur mit Wasser: ohne Wasser kein U-Boot, mit Wasser Torpedo oder Explosion (nie tödlich)', () => {
  const trocken = bereit({ uboot: 1, erdbeben: 0.0001 });
  assert.equal(trocken.sys.rundenbeginn(3), 'erdbeben', 'ohne Wasser fällt das U-Boot weg');
  const nass = bereit({ uboot: 1 }, 'flooded');
  for (const p of nass.m.players) nass.m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 2);
  assert.equal(nass.sys.rundenbeginn(3), 'uboot');
  const e = ereignis(nass.m).find(x => x.art === 'uboot');
  assert.ok(e.ausgang === 'torpedo' || e.ausgang === 'explosion');
  assert.ok(nass.m.waterLevelAt(e.x, e.y + 4) >= 0.5, 'taucht im Wasser auf');
  for (const l of leben(nass.m)) assert.ok(l >= 1);
});

test('Ganze Partien der Fassung 11 sind deterministisch', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 21, teams: 2, playersPerTeam: 2, preset: 'flooded', ereignisse: EREIGNISSE_UNGLUECKE, maxRounds: 8, turnDurationMs: 300 });
    m.start();
    const arten = [];
    for (let n = 0; m.status === 'playing' && n < 40_000; n += 1) {
      m.step();
      for (const e of m.consumeEvents()) if (e.type === 'ereignis') arten.push(e.payload.art);
    }
    return { hash: m.stateHash(), arten };
  };
  const a = lauf();
  const b = lauf();
  assert.equal(a.hash, b.hash);
  assert.deepEqual(a.arten, b.arten);
});

test('Client: jedes Unglück zeichnet sein Fahrzeug in den richtigen Posen und räumt es danach ab', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const gezeichnet = [];
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === 'measureText') return () => ({ width: 40 });
      if (name === 'drawImage') return bild => gezeichnet.push(bild.id);
      return () => {};
    },
    set: () => true,
  });
  const b = new TierBuehne();
  b.besucherBild = (art, pose) => ({ bild: { id: `${art}/${pose}` }, anker: { x: 128, y: 240 }, kante: 200 });
  const posen = (n, sekunden) => {
    b.ereignis('ereignis', n);
    const alle = new Set();
    for (let t = 0; t < sekunden * 60; t += 1) { gezeichnet.length = 0; b.schritt({}, 1 / 60); b.zeichne(ctx); gezeichnet.forEach(g => alle.add(g)); }
    return [...alle].filter(g => g.startsWith(n.art)).sort();
  };
  assert.deepEqual(posen({ art: 'flugzeugabsturz', x: 500, y: 400, richtung: -1 }, 5), ['flugzeugabsturz/auftritt', 'flugzeugabsturz/stehen', 'flugzeugabsturz/wirkung']);
  assert.deepEqual(posen({ art: 'ufo', ausgang: 'entfuehrung', von: { x: 300, y: 380 }, nach: { x: 900, y: 360 }, x: 300, y: 380 }, 4), ['ufo/auftritt', 'ufo/stehen']);
  assert.deepEqual(posen({ art: 'ufo', ausgang: 'absturz', x: 600, y: 400 }, 5), ['ufo/stehen', 'ufo/wirkung']);
  assert.deepEqual(posen({ art: 'uboot', ausgang: 'torpedo', x: 700, y: 500, ziel: { x: 400, y: 300 } }, 3), ['uboot/auftritt']);
  assert.deepEqual(posen({ art: 'uboot', ausgang: 'explosion', x: 700, y: 500 }, 4), ['uboot/stehen', 'uboot/wirkung']);
  gezeichnet.length = 0; b.schritt({}, 1 / 60); b.zeichne(ctx);
  assert.equal(gezeichnet.length, 0, 'nach dem Ablauf ist nichts mehr zu sehen');
});
