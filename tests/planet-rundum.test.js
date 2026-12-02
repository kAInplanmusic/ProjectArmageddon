/**
 * Biomregel-Fassung 15 (TODO 2.12a): Rundenkisten landen rund um den Planeten, nicht nur oben. Fassung 14 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_ZIELEN, BIOMREGELN_RUNDUM, BIOMREGELN_STANDARD, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { planetBodenpunkt } from '../src/engine/planetFigur.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import { GELAENDE_HOEHE } from '../src/shared/config/gelaende.js'; // Planet ohne Tunnel (Geländefassung 20): Gehen und Liegen auf der Außenfläche
import { BODENOBJEKTE_STANDARD } from '../src/shared/config/bodenobjekte.js';

const partie = (biomregeln, seed = 5, extra = {}) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, format: '1:1', kartenart: 'rundPlanet', gelaende: GELAENDE_HOEHE, bewegung: BEWEGUNG_STANDARD, ...extra });
  m.start();
  return m;
};

test('Fassung 15 bleibt gültig (Standard ist neuer); 14 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_RUNDUM);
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

test('Bodenobjekte (Minen, Fässer, Platten) liegen in Fassung 15 rund um den Planeten, in Fassung 14 nur oben', () => {
  const unten = (biomregeln) => {
    let n = 0; let alle = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = partie(biomregeln, seed, { bodenobjekte: BODENOBJEKTE_STANDARD });
      const z = m.schwerkraftZentrum;
      for (const o of m.getState().bodenobjekte ?? []) {
        alle += 1;
        if (o.y > z.y) n += 1;
        if (biomregeln >= BIOMREGELN_RUNDUM) {
          const d = Math.hypot(z.x - o.x, z.y - o.y);
          const innen = { x: o.x + ((z.x - o.x) / d) * 12, y: o.y + ((z.y - o.y) / d) * 12 };
          assert.equal(m.terrain.isSolid(Math.floor(innen.x), Math.floor(innen.y)), true, 'liegt auf Boden (zur Mitte hin fest)');
        }
      }
    }
    return { n, alle };
  };
  const neu = unten(BIOMREGELN_RUNDUM);
  const alt = unten(BIOMREGELN_ZIELEN);
  assert.ok(neu.alle > 6 && neu.n > 0, `Fassung 15: ${neu.n} von ${neu.alle} unten`);
  assert.ok(neu.n > alt.n, `mehr unten als in Fassung 14 (${alt.n})`);
});
