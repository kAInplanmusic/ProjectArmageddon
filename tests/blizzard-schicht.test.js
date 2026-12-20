/**
 * Ereignisfassung 18 (TODO 2.13a): Der Blizzard legt eine Schneeschicht auf den
 * offenen Boden und friert die Wasseroberfläche.
 *
 * Geprüft wird:
 *   1. Fassung 18: `schnee_auf_boden` mit Stoffpaaren; die Schicht steht nur auf
 *      festem, trockenem Boden mit Luft darüber — dieselben Bedingungen wie die
 *      Lawine, nur flächig. `stoffAm` (die Lesart von `bewegungSystem#stoffUnter`)
 *      findet die Schicht, und Schnee `bremst` 0.4 → Gehen langsamer.
 *   2. Fassung 18 + Wasser: `wasser_gefriert` mit Stoffpaaren, die oberste nasse
 *      Zelle jeder Säule wird fest (Überlagerung `eis`), das Wasser darunter bleibt.
 *   3. Fassung 17 (EREIGNISSE_DIREKT): derselbe Blizzard ohne beide Wirkungen.
 *   4. Zwei Läufe mit demselben Seed legen dieselbe Schicht (ohne Zufall).
 *
 * Der gefrorene Schnee bremst über den bestehenden Weg (`bremst` →
 * `bodenTempoFaktor`, Biomregel 9) — Bewegungscode bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_DIREKT, EREIGNISSE_OEL, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';
import { STOFF, stoffById } from '../src/shared/config/stoffe.js';
import { stoffAm } from '../src/shared/stoffkarte.js';
import { bodenTempoFaktor } from '../src/shared/config/biomregeln.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';
import { WET_LEVEL } from '../src/shared/config/water.js';

const ZELLE = 8;

/**
 * Partie mit erzwungenem Blizzard.
 *
 * @param {number} fassung Ereignisfassung
 * @param {string} [preset] Karten-Preset (`flooded` = viel Wasser)
 * @param {number} [seed] Seed — Seed 3 + flooded ist die bewährte Wasserkarte
 *   (6160 nasse Zellen, mehrere Zellen tief)
 * @returns {{m: MatchController, sys: object}} Match und erzwungenes Ereignissystem
 */
function bereit(fassung, preset = null, seed = 5) {
  // MENUE_FASSUNGEN liefert Geländefassung 2+ — ohne sie gibt es keine Stoffkarte
  // und kein Feuersystem, das die Schicht legt und das Wasser gefrieren lässt.
  const m = new MatchController({ ...MENUE_FASSUNGEN, seed, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', ...(preset ? { preset } : { biom: 'eiswueste' }), ereignisse: EREIGNISSE_DIREKT });
  m.start();
  m.consumeEvents();
  if (!m.feuerSystem || !m.stoffkarte) throw new Error('kein Feuersystem mit Stoffkarte');
  const rng = { next: () => 0.1 };
  const sys = new (m.ereignisSystem.constructor)(m, rng, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte16: { blizzard: 1 } }, fassung);
  return { m, sys };
}

const mitte = (k, idx) => [(idx % k.spalten) * ZELLE + ZELLE / 2, Math.floor(idx / k.spalten) * ZELLE + ZELLE / 2];
const paarZellen = (liste) => { const out = []; for (let i = 0; i < liste.length; i += 2) out.push(liste[i]); return out; };

test('Fassung 18 ist Standard; Fassung 17 bleibt gültig', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_OEL), EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_DIREKT), EREIGNISSE_DIREKT);
});

test('Der Blizzard legt Schnee auf den offenen Boden; die Lesart des Gehens findet ihn', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL);
  assert.equal(sys.rundenbeginn(3), 'blizzard');
  const e = m.consumeEvents();
  assert.ok(e.some(ev => ev.type === 'ereignis' && ev.payload.art === 'blizzard'), 'Blizzard-Ereignis bleibt');
  const schnee = e.find(ev => ev.type === 'schnee_auf_boden')?.payload;
  assert.ok(schnee?.zellen.length >= 2, 'Schneezellen gemeldet');
  assert.equal(schnee.zellen[1], STOFF.SCHNEE, 'Stoff Schnee in den Paaren');
  const k = m.stoffkarte;
  const zellen = paarZellen(schnee.zellen);
  assert.ok(zellen.length >= 1, 'Schnee steht in der Stoffkarte');
  for (const idx of zellen) {
    const [x, y] = mitte(k, idx);
    assert.equal(k.ueber[idx], STOFF.SCHNEE + 1, 'Überlagerung Schnee');
    assert.equal(m.terrain.isSolid(x, y), true, 'Schnee liegt auf festem Boden');
    assert.ok(m.waterLevelAt(x, y) < WET_LEVEL, 'die Zelle selbst ist trocken');
    const gy = Math.floor(idx / k.spalten);
    if (gy > 0) {
      const [ox, oy] = mitte(k, idx - k.spalten);
      assert.equal(m.terrain.isSolid(ox, oy), false, 'nur die oberste Schicht');
      assert.ok(m.waterLevelAt(ox, oy) < WET_LEVEL, 'kein Schnee unter Wasser');
    }
  }
  // Dieselbe Lesart wie `bewegungSystem#stoffUnter` (Füße +2 px): Schnee, `bremst` > 0.
  const [x, y] = mitte(k, zellen[0]);
  assert.equal(stoffAm(m.stoffkarte, x, y), STOFF.SCHNEE, 'stoffAm liest die Schicht');
  const bremst = stoffById(STOFF.SCHNEE).bremst;
  assert.ok(bremst > 0, 'Schnee bremst');
  assert.ok(bodenTempoFaktor(m.biomregeln, bremst) < 1, `Gehen wird langsamer (Faktor ${bodenTempoFaktor(m.biomregeln, bremst)})`);
});

test('Die Wasseroberfläche gefriert, das Wasser darunter bleibt flüssig', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL, 'flooded', 3);
  const k = m.stoffkarte;
  const nass = idx => { const [x, y] = mitte(k, idx); return m.waterLevelAt(x, y) >= WET_LEVEL; };
  let nassVorher = 0;
  for (let i = 0; i < k.ueber.length; i += 1) if (nass(i)) nassVorher += 1;
  assert.ok(nassVorher > 0, 'flooded hat Wasser');
  assert.equal(sys.rundenbeginn(3), 'blizzard');
  const e = m.consumeEvents();
  const gefroren = e.find(ev => ev.type === 'wasser_gefriert')?.payload;
  assert.ok(gefroren?.zellen.length >= 2, 'wasser_gefriert gemeldet');
  assert.equal(gefroren.zellen[1], STOFF.EIS, 'Stoff Eis in den Paaren');
  assert.ok(e.some(ev => ev.type === 'terrain_added'), 'terrain_added gemeldet');
  assert.ok(e.some(ev => ev.type === 'ereignis' && ev.payload.art === 'blizzard'), 'Blizzard-Ereignis bleibt');
  let darunterNass = 0;
  for (const idx of paarZellen(gefroren.zellen)) {
    const [x, y] = mitte(k, idx);
    assert.equal(k.ueber[idx], STOFF.EIS + 1, 'Überlagerung Eis');
    assert.equal(m.terrain.isSolid(x, y), true, 'die Zelle ist fest geworden');
    assert.ok(!nass(idx), 'das Wasser dieser Zelle ist weg');
    const gy = Math.floor(idx / k.spalten);
    if (gy + 1 < k.zeilen && nass(idx + k.spalten)) darunterNass += 1;
  }
  assert.ok(darunterNass > 0, `unter der Eisschicht bleibt Wasser (${darunterNass} Zellen)`);
  let nassNachher = 0;
  for (let i = 0; i < k.ueber.length; i += 1) if (nass(i)) nassNachher += 1;
  assert.ok(nassNachher > 0 && nassNachher < nassVorher, `die Oberfläche gefriert, das Ganze nicht (${nassVorher} → ${nassNachher})`);
});

test('Fassung 17: derselbe Blizzard ohne Schneeschicht und ohne Gefrieren', () => {
  const { m, sys } = bereit(EREIGNISSE_DIREKT, 'flooded');
  assert.equal(sys.rundenbeginn(3), 'blizzard');
  const e = m.consumeEvents();
  assert.ok(e.some(ev => ev.type === 'ereignis' && ev.payload.art === 'blizzard'), 'Blizzard-Ereignis bleibt');
  assert.ok(!e.some(ev => ev.type === 'schnee_auf_boden'), 'kein schnee_auf_boden-Ereignis');
  assert.ok(!e.some(ev => ev.type === 'wasser_gefriert'), 'kein wasser_gefriert-Ereignis');
  const k = m.stoffkarte;
  assert.ok(!k.ueber.some(u => u === STOFF.SCHNEE + 1), 'kein Schnee in der Stoffkarte');
});

test('Zwei Läufe mit demselben Seed legen dieselbe Schicht (ohne Zufall)', () => {
  const lauf = () => {
    const { m, sys } = bereit(EREIGNISSE_OEL, 'flooded');
    assert.equal(sys.rundenbeginn(3), 'blizzard');
    const e = m.consumeEvents();
    return {
      schnee: e.find(ev => ev.type === 'schnee_auf_boden')?.payload.zellen ?? null,
      eis: e.find(ev => ev.type === 'wasser_gefriert')?.payload.zellen ?? null,
    };
  };
  const a = lauf();
  const b = lauf();
  assert.ok(a.schnee?.length >= 2, 'Schnee in beiden Läufen');
  assert.ok(a.eis?.length >= 2, 'Eis in beiden Läufen');
  assert.deepEqual(a.schnee, b.schnee, 'dieselbe Schneeschicht');
  assert.deepEqual(a.eis, b.eis, 'dasselbe Gefrieren');
});
