/**
 * Biomregel-Fassung 12 (TODO 2.12a, Schritt B): Geschosse ziehen auf Planetenkarten zur Mitte. Fassung 11 bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { integrateStep, simulateFlight, PROJECTILE_GRAVITY } from '../src/shared/ballistics.js';
import { mitteAktiv, schwerpunkt, zugZurMitte } from '../src/shared/schwerkraftMitte.js';
import { BIOMREGELN_SCHWACH, BIOMREGELN_MITTE, BIOMREGELN_STANDARD } from '../src/shared/config/biomregeln.js';
import { gueltigesZentrum } from '../src/client/schwerkraftZentrum.js';

test('Fassung 12 bleibt gültig (Standard ist neuer)', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_MITTE);
});

test('Ohne Zentrum rechnet der Schritt exakt wie bisher', () => {
  const a = integrateStep({ vx: 3.1, vy: -2.7, gravity: 0.32, gravityScale: 1.4, wind: 0.05, windFactor: 0.8, drag: 0.995 });
  const b = integrateStep({ vx: 3.1, vy: -2.7, gravity: 0.32, gravityScale: 1.4, wind: 0.05, windFactor: 0.8, drag: 0.995, x: 500, y: 200, zentrum: null });
  assert.deepEqual(a, b);
});

test('Zug zur Mitte: Richtung zur Mitte, Betrag g, im Kern schwächer, in der Mitte 0', () => {
  const z = { x: 1000, y: 1000, kern: 100 };
  const links = zugZurMitte(500, 1000, 0.32, z);
  assert.ok(links.gx > 0 && Math.abs(links.gy) < 1e-12 && Math.abs(links.gx - 0.32) < 1e-12);
  const unten = zugZurMitte(1000, 1600, 0.32, z);
  assert.ok(unten.gy < 0, 'unterhalb der Mitte zieht es nach oben');
  const kern = zugZurMitte(1050, 1000, 0.32, z);
  assert.ok(Math.abs(kern.gx + 0.16) < 1e-12, 'rechts der Mitte zieht es nach links, im Kern halb so stark');
  assert.deepEqual(zugZurMitte(1000, 1000, 0.32, z), { gx: 0, gy: 0 });
});

test('Ein waagrechter Schuss über dem Planeten fällt zur Mitte und biegt um ihn herum', () => {
  const zentrum = { x: 1500, y: 1500, kern: 120 };
  const bahn = simulateFlight({ x: 1500, y: 600, angle: 0, power: 70, steps: 400, gravity: PROJECTILE_GRAVITY, drag: 1, zentrum });
  const rechtsAussen = bahn.points.some(p => p.x > 2200 && p.y > 1300);
  assert.ok(rechtsAussen, 'die Bahn läuft rechts am Planeten nach unten vorbei');
  const oben = simulateFlight({ x: 1500, y: 600, angle: 0, power: 70, steps: 400, gravity: PROJECTILE_GRAVITY, drag: 1 });
  assert.notDeepEqual(bahn.points.at(-1), oben.points.at(-1));
});

test('Zentrum nur auf Planetenkarten und ab Fassung 12; Schwerpunkt ist stabil', () => {
  assert.equal(mitteAktiv({ kartenart: 'rundPlanet' }), true);
  assert.equal(mitteAktiv({ kartenart: 'rundeHoehle' }), false, 'runde Höhlen bleiben unten');
  assert.equal(mitteAktiv({ biom: 'planet_eis' }), true);
  assert.equal(mitteAktiv({ kartenart: 'insel', biom: 'vulkan' }), false);
  const sp = schwerpunkt((x, y) => (x - 400) ** 2 + (y - 300) ** 2 < 150 ** 2, 1000, 800);
  assert.ok(Math.abs(sp.x - 400) <= 2 && Math.abs(sp.y - 300) <= 2);
  const planet = (biomregeln) => {
    const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'planet_stein', biomregeln });
    m.start();
    return m;
  };
  assert.ok(planet(BIOMREGELN_MITTE).schwerkraftZentrum, 'Planet hat ein Zentrum');
  assert.equal(planet(BIOMREGELN_SCHWACH).schwerkraftZentrum, null, 'Fassung 11 nicht');
  const flach = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'vulkan', biomregeln: BIOMREGELN_MITTE });
  flach.start();
  assert.equal(flach.schwerkraftZentrum, null);
});

test('Motor und Zielvorschau fliegen auf dem Planeten dieselbe Bahn', () => {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'planet_stein', biomregeln: BIOMREGELN_MITTE, turnDurationMs: 1e9 });
  m.start();
  const id = m.activePlayerId;
  const vorschau = m.aimPreview(id, 1.1, 60);
  m.fire(id, 1.1, 60, m.inventory.getActiveWeaponId(id));
  let einschlag = null;
  for (let i = 0; i < 1500 && !einschlag; i += 1) {
    m.step();
    for (const e of m.consumeEvents()) if (e.type === 'explosion' || e.type === 'projectile_impact') einschlag = einschlag ?? e.payload;
  }
  assert.ok(einschlag, 'Einschlag');
  const ende = vorschau.at(-1);
  assert.ok(Math.hypot(ende.x - einschlag.x, ende.y - einschlag.y) < 12, `Vorschau ${ende.x.toFixed(0)},${ende.y.toFixed(0)} gegen ${einschlag.x.toFixed(0)},${einschlag.y.toFixed(0)}`);
});

test('Client nimmt nur gültige Zentren an', () => {
  assert.deepEqual(gueltigesZentrum({ x: 1, y: 2, kern: 3 }), { x: 1, y: 2, kern: 3 });
  for (const schlecht of [null, 5, {}, { x: 1, y: 2, kern: 0 }, { x: 'a', y: 2, kern: 3 }, { x: Infinity, y: 2, kern: 3 }]) assert.equal(gueltigesZentrum(schlecht), null);
});
