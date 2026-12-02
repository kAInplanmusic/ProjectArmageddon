/**
 * Biomregel-Fassung 17 (Wunsch des Auftraggebers 2026-12-02): Fallschaden je Boden — Beton und Stein mehr, Sand, Erde und
 * Waldboden weniger. Fassung 16 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_GLAETTE, BIOMREGELN_AUFPRALL, BIOMREGELN_STANDARD, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { aufprallFaktor, aufprallFaktorAm } from '../src/shared/aufprallBoden.js';
import { stoffByKey } from '../src/shared/config/stoffe.js';

test('Fassung 17 bleibt gültig (Standard ist neuer); 16 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_AUFPRALL);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_GLAETTE), BIOMREGELN_GLAETTE);
});

test('Faktoren: Sand, Erde, Moos dämpfen; Fels, Beton, Metall verstärken', () => {
  const f = k => aufprallFaktor(stoffByKey(k));
  for (const weich of ['sand', 'erde', 'moos', 'humus', 'schnee']) assert.ok(f(weich) < 1, `${weich} ${f(weich)}`);
  for (const hart of ['fels', 'beton', 'massivfels', 'stahlbeton', 'metallplatten']) assert.ok(f(hart) > 1, `${hart} ${f(hart)}`);
  assert.equal(aufprallFaktorAm(BIOMREGELN_GLAETTE, { feld: [0] }, 0, 0), 1, 'vor Fassung 17 immer 1');
});

/** Lässt die Figur am Zug aus 400 px Höhe fallen; der ganze Boden ist `stoff`. Liefert den Fallschaden. */
function sturz(biomregeln, stoff) {
  const m = new MatchController({ seed: 77, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  m.stoffkarte.feld.fill(stoffByKey(stoff).id); m.stoffkarte.ueber?.fill(0);
  for (let i = 0; i < 30; i += 1) m.step();
  m.consumeEvents();
  const id = m.activePlayerId;
  m.world.setComponent(id, 'Position', 'y', m.world.getComponent(id, 'Position', 'y') - 400);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  let schaden = 0;
  for (let i = 0; i < 300; i += 1) {
    m.step();
    for (const e of m.consumeEvents()) if (e.type === 'fall_damage' && e.payload.entityId === id) schaden += e.payload.damage;
  }
  return schaden;
}

test('Ganzer Sturz: auf Sand weniger, auf Beton mehr als auf Fels in Fassung 16; Fassung 16 gleich für alle Böden', () => {
  const alt = sturz(BIOMREGELN_GLAETTE, 'fels');
  assert.ok(alt > 5, `Fallschaden ${alt}`);
  assert.equal(sturz(BIOMREGELN_GLAETTE, 'sand'), alt, 'Fassung 16: Boden egal');
  const sand = sturz(BIOMREGELN_AUFPRALL, 'sand');
  const beton = sturz(BIOMREGELN_AUFPRALL, 'beton');
  assert.ok(Math.abs(sand - alt * 0.6) < 1e-9, `Sand ${sand} = 0,6 × ${alt}`);
  assert.ok(Math.abs(beton - alt * 1.3) < 1e-9, `Beton ${beton} = 1,3 × ${alt}`);
});
