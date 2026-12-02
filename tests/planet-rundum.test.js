/**
 * Biomregel-Fassung 15 (TODO 2.12a): Rundenkisten landen rund um den Planeten, nicht nur oben. Fassung 14 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_ZIELEN, BIOMREGELN_RUNDUM, BIOMREGELN_STANDARD, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { planetBodenpunkt } from '../src/engine/planetFigur.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';

const partie = (biomregeln, seed = 5, extra = {}) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, format: '1:1', kartenart: 'rundPlanet', bewegung: BEWEGUNG_STANDARD, ...extra });
  m.start();
  return m;
};

test('Fassung 15 ist der Standard; 14 bleibt gültig', () => {
  assert.equal(BIOMREGELN_STANDARD, BIOMREGELN_RUNDUM);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_ZIELEN), BIOMREGELN_ZIELEN);
});

test('planetBodenpunkt: jeder Punkt liegt knapp vor fester Oberfläche, die Punkte umrunden den Planeten', () => {
  const m = partie(BIOMREGELN_RUNDUM);
  const z = m.schwerkraftZentrum;
  const terrain = m.terrain;
  const seiten = new Set();
  for (let i = 0; i < 40; i += 1) {
    const p = planetBodenpunkt(terrain, z, m.width, m.height, i / 40, 14);
    assert.ok(p, `Treffer bei t=${i / 40}`);
    assert.equal(terrain.isSolid(Math.floor(p.x), Math.floor(p.y)), false, 'der Punkt selbst ist frei');
    const d = Math.hypot(z.x - p.x, z.y - p.y);
    const innen = { x: p.x + ((z.x - p.x) / d) * 18, y: p.y + ((z.y - p.y) / d) * 18 };
    assert.equal(terrain.isSolid(Math.floor(innen.x), Math.floor(innen.y)), true, 'knapp dahinter (zur Mitte) ist Boden');
    const [dx, dy] = [p.x - z.x, p.y - z.y];
    seiten.add(Math.abs(dx) > Math.abs(dy) ? `${Math.sign(dx)},0` : `0,${Math.sign(dy)}`);
  }
  for (const s of ['0,-1', '1,0', '0,1', '-1,0']) assert.ok(seiten.has(s), `Seite ${s} erreicht (${[...seiten]})`);
});

test('Ganze Partien: in Fassung 15 liegen Kisten auch unterhalb der Mitte, in Fassung 14 nie; deterministisch', () => {
  const lauf = (biomregeln, seed) => {
    const m = partie(biomregeln, seed, { turnDurationMs: 300, maxRounds: 10 });
    const lagen = [];
    for (let n = 0; m.status === 'playing' && n < 20_000; n += 1) {
      m.step();
      for (const e of m.consumeEvents()) if (e.type === 'round_crates') for (const id of e.payload.spawned ?? []) lagen.push(m.world.getComponent(id, 'Position', 'y') > m.schwerkraftZentrum.y);
    }
    return { unten: lagen.filter(Boolean).length, alle: lagen.length, hash: m.stateHash() };
  };
  let unten15 = 0; let alle15 = 0; let unten14 = 0;
  for (const seed of [1, 2, 3, 4]) {
    const a = lauf(BIOMREGELN_RUNDUM, seed);
    unten15 += a.unten; alle15 += a.alle;
    unten14 += lauf(BIOMREGELN_ZIELEN, seed).unten;
  }
  // Fassung 14 legt nach `surfaceYAt` (von oben): unten landet höchstens, was neben dem Planeten auf den Kartenboden fällt.
  assert.ok(alle15 > 4 && unten15 >= alle15 / 4 && unten15 > unten14, `Fassung 15: ${unten15} von ${alle15} unten (14: ${unten14})`);
  assert.equal(lauf(BIOMREGELN_RUNDUM, 2).hash, lauf(BIOMREGELN_RUNDUM, 2).hash);
});
