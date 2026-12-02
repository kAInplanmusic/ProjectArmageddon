/**
 * Feuerfassung 3 (TODO 2.12e): Kälte lässt Wasser gefrieren, Hitze schmilzt Eis. Fassung 2 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { FEUER_ENTFACHT, FEUER_EIS, FEUER_STANDARD, normalisiereFeuer } from '../src/shared/config/feuer.js';
import { STOFF } from '../src/shared/config/stoffe.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';

function flut(feuer) {
  for (const [seed, biom] of [[3, 'riff'], [5, 'riff'], [7, 'tiefsee'], [11, 'kristallarchipel']]) {
    const m = new MatchController({ ...MENUE_FASSUNGEN, seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom, feuer, ereignisse: 1 });
    m.start();
    m.consumeEvents();
    const stelle = wasserstelle(m);
    if (stelle && m.feuerSystem) return { m, ...stelle };
  }
  throw new Error('keine Wasserstelle');
}

function wasserstelle(m) {
  // Eine Wasserstelle an der Oberfläche suchen.
  for (let x = 40; x < m.width - 40; x += 8) {
    const boden = m.surfaceYAt(x);
    if (m.waterLevelAt(x, boden - 4) >= 0.5) {
      let y = boden - 4;
      while (y > 8 && m.waterLevelAt(x, y - 4) >= 0.5) y -= 4;
      return { x, y: y + 6 };
    }
  }
  return null;
}

test('Fassung 3 bleibt gültig (Standard ist neuer); 2 ebenso', () => {
  assert.ok(FEUER_STANDARD >= FEUER_EIS);
  assert.equal(normalisiereFeuer(FEUER_ENTFACHT), FEUER_ENTFACHT);
  assert.equal(normalisiereFeuer(FEUER_EIS), FEUER_EIS);
});

test('Kälte lässt Wasser gefrieren: begehbares Eis, weniger Wasser; Hitze schmilzt es wieder', () => {
  const { m, x, y } = flut(FEUER_EIS);
  assert.equal(m.terrain.isSolid(x, y), false);
  const vorher = m.water.totalVolume();
  m.feuerSystem.einschlag(x, y, 24, 'kaelte');
  const e = m.consumeEvents();
  const gefroren = e.find(ev => ev.type === 'wasser_gefriert')?.payload;
  assert.ok(gefroren?.zellen.length >= 2, 'Zellen gefroren');
  assert.equal(gefroren.zellen[1], STOFF.EIS);
  assert.ok(e.some(ev => ev.type === 'terrain_added'), 'neues Gelände');
  assert.equal(m.terrain.isSolid(x, y), true, 'Eis ist fest');
  assert.ok(m.water.totalVolume() < vorher, 'Wasser ist weg');
  const eis = m.water.totalVolume();
  m.feuerSystem.einschlag(x, y, 24, 'hitze');
  const nach = m.consumeEvents();
  assert.ok(nach.some(ev => ev.type === 'feuer_schmilzt' && ev.payload.stoff === 'eis'), 'Eis schmilzt');
  assert.equal(m.terrain.isSolid(x, y), false);
  assert.ok(m.water.totalVolume() > eis, 'Wasser kommt zurück');
});

test('Fassung 2: Kälte auf Wasser ändert nichts am Gelände', () => {
  const { m, x, y } = flut(FEUER_ENTFACHT);
  m.feuerSystem.einschlag(x, y, 24, 'kaelte');
  assert.ok(!m.consumeEvents().some(ev => ev.type === 'wasser_gefriert'));
  assert.equal(m.terrain.isSolid(x, y), false);
});
