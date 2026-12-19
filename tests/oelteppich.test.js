/**
 * Ereignisfassung 18 (TODO 2.13j): Ölteppich — das U-Boot legt beim Auftauchen eine brennbare
 * Ölschicht aufs Wasser. Die Explosion darunter entzündet sie, ein Torpedo lässt sie liegen;
 * sie brennt auf dem Wasser weiter und wird beim Ausbrennen zu Asche. Fassung 17 kennt kein Öl.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_DIREKT, EREIGNISSE_OEL, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';
import { STOFF, STOFF_OEL } from '../src/shared/config/stoffe.js';
import { FEUER_STANDARD } from '../src/shared/config/feuer.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';

function wasserstelle(m) {
  for (let x = 40; x < m.width - 40; x += 8) {
    const boden = m.surfaceYAt(x);
    if (m.waterLevelAt(x, boden - 4) >= 0.5) return { x, y: boden };
  }
  return null;
}

function bereit(fassung, zufall = 0.1) {
  // Wie `flut()` in `gefrieren-schmelzen.test.js`: autonomes Gelände im Riff braucht
  // MENUE_FASSUNGEN (Stoffkarte und Feuersystem entstehen erst mit Geländefassung 2+).
  for (const seed of [3, 5, 7, 11]) {
    const m = new MatchController({ ...MENUE_FASSUNGEN, seed, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', biom: 'riff', feuer: FEUER_STANDARD, ereignisse: EREIGNISSE_DIREKT });
    m.start();
    m.consumeEvents();
    if (!m.feuerSystem || !m.stoffkarte || !wasserstelle(m)) continue;
    let i = 0;
    const folge = Array.isArray(zufall) ? zufall : [zufall];
    const rng = { next: () => folge[Math.min(i++, folge.length - 1)] };
    const sys = new (m.ereignisSystem.constructor)(m, rng, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte16: { uboot: 1 } }, fassung);
    return { m, sys };
  }
  throw new Error('keine Wasserstelle mit Feuersystem');
}

const oelZellen = (m) => {
  const ueber = m.stoffkarte?.ueber;
  if (!ueber) return [];
  const out = [];
  for (let i = 0; i < ueber.length; i += 1) if (ueber[i] === STOFF_OEL + 1) out.push(i);
  return out;
};

const mitte = (m, idx) => ({
  x: (idx % m.stoffkarte.spalten) * 8 + 4,
  y: Math.floor(idx / m.stoffkarte.spalten) * 8 + 4,
});

test('Fassung 18 bleibt gültig (Standard ist neuer); Fassung 17 ebenso', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_OEL), EREIGNISSE_OEL);
  assert.equal(normalisiereEreignisse(EREIGNISSE_DIREKT), EREIGNISSE_DIREKT);
});

test('Das U-Boot legt beim Auftauchen einen Ölteppich aufs Wasser', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL);
  assert.equal(sys.rundenbeginn(3), 'uboot');
  const e = m.consumeEvents().find(ev => ev.type === 'oelteppich')?.payload;
  assert.ok(e?.zellen.length >= 2, 'Ölzellen gemeldet');
  assert.equal(e.zellen[1], STOFF_OEL, 'Stoff Öl in den Paaren');
  const zellen = oelZellen(m);
  assert.ok(zellen.length >= 1, 'Öl steht in der Stoffkarte');
  for (const idx of zellen) {
    const { x, y } = mitte(m, idx);
    assert.equal(m.terrain.isSolid(x, y), false, 'Öl liegt auf Wasser, nicht auf Boden');
  }
});

test('Fassung 17: dasselbe U-Boot ohne Öl', () => {
  const { m, sys } = bereit(EREIGNISSE_DIREKT);
  assert.equal(sys.rundenbeginn(3), 'uboot');
  assert.ok(!m.consumeEvents().some(ev => ev.type === 'oelteppich'), 'kein oelteppich-Ereignis');
  assert.equal(oelZellen(m).length, 0, 'kein Öl in der Stoffkarte');
});

test('Hitze entzündet die Schicht; sie brennt auf dem Wasser weiter und wird zu Asche', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL);
  assert.equal(sys.rundenbeginn(3), 'uboot');
  m.consumeEvents();
  const idx = oelZellen(m)[0];
  assert.ok(idx !== undefined, 'Ölteppich da');
  const { x, y } = mitte(m, idx);
  for (let versuch = 0; versuch < 10 && m.feuerSystem.brennendeZellen === 0; versuch += 1) {
    m.feuerSystem.einschlag(x, y, 24, 'hitze');
  }
  assert.ok(m.feuerSystem.brennendeZellen > 0, 'Öl brennt');
  // Ohne die Öl-Regel löscht das Unterwasser die Schicht beim ersten Feuerschritt (Tick 20).
  // Ein Überleben jenseits davon beweist, dass sie weiterbrennt.
  let ticks = 0;
  while (m.feuerSystem.brennendeZellen > 0 && ticks < 3000) {
    m.feuerSystem.update();
    ticks += 1;
  }
  assert.equal(m.feuerSystem.brennendeZellen, 0, 'brennt irgendwann aus');
  assert.ok(ticks > 30, `hat den ersten Feuerschritt überlebt (${ticks} Ticks)`);
  const asche = m.consumeEvents().flatMap(ev => (ev.type === 'feuer_schritt' ? ev.payload.asche : []));
  assert.ok(asche.includes(idx), 'Ausbrand meldet die Zelle als Asche');
  assert.equal(m.stoffkarte.ueber[idx], STOFF.ASCHE + 1, 'Überlagerung ist Asche');
});

test('Wasserwaffen löschen brennendes Öl wie jedes andere Feuer', () => {
  const { m, sys } = bereit(EREIGNISSE_OEL);
  assert.equal(sys.rundenbeginn(3), 'uboot');
  m.consumeEvents();
  const idx = oelZellen(m)[0];
  const { x, y } = mitte(m, idx);
  for (let versuch = 0; versuch < 10 && m.feuerSystem.brennendeZellen === 0; versuch += 1) {
    m.feuerSystem.einschlag(x, y, 24, 'hitze');
  }
  assert.ok(m.feuerSystem.brennendeZellen > 0, 'Öl brennt');
  m.feuerSystem.einschlag(x, y, 24, 'nass');
  assert.equal(m.feuerSystem.brennendeZellen, 0, 'Wasserwaffe löscht');
  assert.equal(m.stoffkarte.ueber[idx], STOFF_OEL + 1, 'die Schicht selbst bleibt liegen');
});
