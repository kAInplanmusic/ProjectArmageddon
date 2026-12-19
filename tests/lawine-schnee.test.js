/**
 * Ereignisfassung 18 (TODO 2.13r): Die Lawine legt echten Schnee ins Gelände — Überlagerung
 * Stoff `schnee` auf dem festen Boden der Trefferstellen (oberste Schicht, bestehende
 * Überlagerungen bleiben). Fassung 17 rutscht ohne Schneefläche aus.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_DIREKT, EREIGNISSE_OEL, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';
import { STOFF } from '../src/shared/config/stoffe.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';

function bereit(fassung) {
  // MENUE_FASSUNGEN liefert Geländefassung 2+ — ohne sie gibt es keine Stoffkarte und
  // kein Feuersystem, das den Schnee legt. `eiswueste` ist ein Sonderbiom (wie in
  // `ereignisse-biomwelt.test.js`); `alpine` wäre nur eine Kartencharakter-Kennung.
  const m = new MatchController({ ...MENUE_FASSUNGEN, seed: 5, teams: 2, playersPerTeam: 2, biom: 'eiswueste', kartentyp: 'autonom', ereignisse: EREIGNISSE_DIREKT });
  m.start();
  m.consumeEvents();
  if (!m.feuerSystem || !m.stoffkarte) throw new Error('kein Feuersystem mit Stoffkarte');
  const rng = { next: () => 0.1 };
  const sys = new (m.ereignisSystem.constructor)(m, rng, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte16: { lawine: 1 } }, fassung);
  return { m, sys };
}

const schneeZellen = (m) => {
  const ueber = m.stoffkarte?.ueber;
  if (!ueber) return [];
  const out = [];
  for (let i = 0; i < ueber.length; i += 1) if (ueber[i] === STOFF.SCHNEE + 1) out.push(i);
  return out;
};

test('Fassung 18 ist Standard; Fassung 17 bleibt gültig', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_OEL), EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_DIREKT), EREIGNISSE_DIREKT);
});

test('Die Lawine legt Schnee auf den Boden der Trefferstellen', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL);
  assert.equal(sys.rundenbeginn(3), 'lawine');
  const e = m.consumeEvents();
  assert.ok(e.some(ev => ev.type === 'ereignis' && ev.payload.art === 'lawine'), 'Lawinen-Ereignis bleibt');
  const schnee = e.find(ev => ev.type === 'schnee_auf_boden')?.payload;
  assert.ok(schnee?.zellen.length >= 2, 'Schneezellen gemeldet');
  assert.equal(schnee.zellen[1], STOFF.SCHNEE, 'Stoff Schnee in den Paaren');
  const zellen = schneeZellen(m);
  assert.ok(zellen.length >= 1, 'Schnee steht in der Stoffkarte');
  const spalten = m.stoffkarte.spalten;
  for (const idx of zellen) {
    const gx = idx % spalten;
    const gy = Math.floor(idx / spalten);
    assert.equal(m.terrain.isSolid(gx * 8 + 4, gy * 8 + 4), true, 'Schnee liegt auf festem Boden');
    if (gy > 0) assert.equal(m.terrain.isSolid(gx * 8 + 4, (gy - 1) * 8 + 4), false, 'nur die oberste Schicht');
  }
});

test('Fassung 17: dieselbe Lawine ohne Schneefläche', () => {
  const { m, sys } = bereit(EREIGNISSE_DIREKT);
  assert.equal(sys.rundenbeginn(3), 'lawine');
  const e = m.consumeEvents();
  assert.ok(e.some(ev => ev.type === 'ereignis' && ev.payload.art === 'lawine'), 'Lawinen-Ereignis bleibt');
  assert.ok(!e.some(ev => ev.type === 'schnee_auf_boden'), 'kein schnee_auf_boden-Ereignis');
  assert.equal(schneeZellen(m).length, 0, 'kein Schnee in der Stoffkarte');
});
