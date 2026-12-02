/**
 * Feuerfassung 4 (Wunsch des Auftraggebers 2026-12-02): Metall glüht neben Flammen und Lava und schmilzt; an seiner Stelle
 * fließt Lava. Fassung 3 bleibt unverändert (Metall schmilzt nie).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { FEUER_EIS, FEUER_METALL, FEUER_HITZEWAFFE, FEUER_STANDARD, METALL_SCHMELZEN, normalisiereFeuer } from '../src/shared/config/feuer.js';
import { stoffByKey } from '../src/shared/config/stoffe.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';

/** Ein Metallblock (eine Zelle) mitten in Holz unter der Oberfläche; das Holz wird angezündet. */
function aufbau(feuer) {
  const m = new MatchController({ ...MENUE_FASSUNGEN, seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', feuer, ereignisse: 1, turnDurationMs: 1e9 });
  m.start();
  m.consumeEvents();
  const k = m.stoffkarte;
  const x = Math.round(m.width * 0.3);
  const gx = Math.floor(x / 8);
  const gy = Math.floor(m.surfaceYAt(x) / 8) + 2;
  for (let dx = -3; dx <= 3; dx += 1) for (let dy = -2; dy <= 2; dy += 1) { const i = (gy + dy) * k.spalten + gx + dx; k.feld[i] = stoffByKey('holz').id; k.ueber[i] = 0; }
  const idx = gy * k.spalten + gx;
  k.feld[idx] = stoffByKey('metallplatten').id;
  const mx = gx * 8 + 4;
  const my = gy * 8 + 4;
  for (let n = 0; n < 6; n += 1) m.feuerSystem.einschlag(mx, my, 30, 'hitze');
  return { m, idx, mx, my };
}

function lauf(feuer) {
  const { m, idx, mx, my } = aufbau(feuer);
  const solide = m.terrain.isSolid(mx, my);
  const r = { solide, glueht: false, geschmolzen: null, lavaDanach: false };
  for (let t = 0; t < 1500; t += 1) {
    m.step();
    for (const e of m.consumeEvents()) {
      if (e.type === 'metall_glueht' && e.payload.zellen.includes(idx)) r.glueht = true;
      if (e.type === 'feuer_schmilzt' && e.payload.stoff === 'metallplatten' && r.geschmolzen === null) {
        r.geschmolzen = t;
        r.lavaDanach = m.feuerSystem.zustand().lava.includes(idx) && !m.terrain.isSolid(mx, my);
      }
    }
  }
  r.hash = m.stateHash();
  return r;
}

test('Fassung 4 bleibt gültig (Standard ist neuer); 3 ebenso', () => {
  assert.ok(FEUER_STANDARD >= FEUER_METALL);
  assert.equal(normalisiereFeuer(FEUER_EIS), FEUER_EIS);
  assert.ok(METALL_SCHMELZEN.stoffe.includes('metallplatten') && !METALL_SCHMELZEN.stoffe.includes('metall'), 'unzerstörbares Metall bleibt');
});

test('Fassung 4: Metall neben brennendem Holz glüht, schmilzt und wird zu Lava; Fassung 3: nie', () => {
  const neu = lauf(FEUER_METALL);
  assert.equal(neu.solide, true);
  assert.ok(neu.glueht, 'glüht');
  assert.ok(neu.geschmolzen !== null, 'schmilzt');
  assert.ok(neu.lavaDanach, 'Zelle frei, Lava an ihrer Stelle');
  const alt = lauf(FEUER_EIS);
  assert.equal(alt.glueht, false);
  assert.equal(alt.geschmolzen, null);
});

test('Fassung 4 ist deterministisch', () => {
  assert.equal(lauf(FEUER_METALL).hash, lauf(FEUER_METALL).hash);
});

test('Client: glühende Metallzellen werden gemerkt und beim Abkühlen vergessen', async () => {
  const { FeuerOptik } = await import('../src/client/feuerOptik.js');
  const o = new FeuerOptik();
  o.metallGlueht([5, 9]);
  o.metallKalt([5]);
  assert.deepEqual([...o.metallGlut], [9]);
  o.leere();
  assert.equal(o.metallGlut.size, 0);
});

test('Fassung 5: zwei Hitzetreffer auf Metall schmelzen es; Fassung 4 nicht (dort nur Flammen und Lava)', () => {
  const treffer = (feuer) => {
    const m = new MatchController({ ...MENUE_FASSUNGEN, seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', feuer, ereignisse: 1, turnDurationMs: 1e9 });
    m.start();
    m.consumeEvents();
    const k = m.stoffkarte;
    k.feld.fill(stoffByKey('metallplatten').id); k.ueber.fill(0);
    const x = Math.round(m.width * 0.4);
    const y = m.surfaceYAt(x) + 12;
    m.feuerSystem.einschlag(x, y, 10, 'hitze');
    m.feuerSystem.einschlag(x, y, 10, 'hitze');
    const e = m.consumeEvents();
    return { glueht: e.some(v => v.type === 'metall_glueht'), schmilzt: e.some(v => v.type === 'feuer_schmilzt' && v.payload.stoff === 'metallplatten') };
  };
  assert.equal(FEUER_STANDARD, FEUER_HITZEWAFFE);
  assert.equal(normalisiereFeuer(FEUER_METALL), FEUER_METALL);
  assert.ok(METALL_SCHMELZEN.hitzeWaffe * 2 >= METALL_SCHMELZEN.schmelzAb);
  assert.deepEqual(treffer(FEUER_HITZEWAFFE), { glueht: true, schmilzt: true });
  assert.deepEqual(treffer(FEUER_METALL), { glueht: false, schmilzt: false });
});
