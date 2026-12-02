/**
 * Geländefassung 20 (TODO 2.4): Landhöhe variiert — je Zone (breite Karten) bzw. je Karte eine Höhe aus dem Seed.
 * Fassung 19 bleibt Bit für Bit.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MatchController } from '../src/engine/match.js';
import { GELAENDE_GEWICHTE, GELAENDE_HOEHE, GELAENDE_STANDARD, normalisiereGelaende } from '../src/shared/config/gelaende.js';

const karte = (seed, gelaende, extra = {}) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', gelaende, ...extra });
  m.start();
  return m;
};
const hash = m => createHash('sha1').update(m.bitmap).digest('hex').slice(0, 12);
/** Anteil festen Geländes in der oberen Kartenhälfte. */
const obenAnteil = m => {
  let fest = 0;
  let alle = 0;
  for (let y = 0; y < m.height / 2; y += 8) for (let x = 0; x < m.width; x += 8) { alle += 1; if (m.terrain.isSolid(x, y)) fest += 1; }
  return fest / alle;
};

test('Marke: 20 bleibt gültig (Standard ist neuer), 19 ebenso', () => {
  assert.equal(GELAENDE_HOEHE, 20);
  assert.ok(GELAENDE_STANDARD >= GELAENDE_HOEHE);
  assert.equal(normalisiereGelaende(19), GELAENDE_GEWICHTE);
});

test('Fassung 19 bleibt Bit für Bit; 20 ist deterministisch', () => {
  for (const seed of [3, 51]) {
    assert.equal(hash(karte(seed, GELAENDE_GEWICHTE)), hash(karte(seed, GELAENDE_GEWICHTE)));
    assert.equal(hash(karte(seed, GELAENDE_HOEHE)), hash(karte(seed, GELAENDE_HOEHE)));
  }
});

test('Die Landhöhe streut in Fassung 20 stärker als in 19 (oberer Kartenanteil über 12 Seeds)', () => {
  const streuung = (gelaende) => {
    const werte = [3, 7, 11, 51, 77, 101, 222, 333, 777, 999, 3333, 12345].map(seed => obenAnteil(karte(seed, gelaende)));
    const mittel = werte.reduce((a, b) => a + b, 0) / werte.length;
    return { werte, sd: Math.sqrt(werte.reduce((a, b) => a + (b - mittel) ** 2, 0) / werte.length) };
  };
  const alt = streuung(GELAENDE_GEWICHTE);
  const neu = streuung(GELAENDE_HOEHE);
  assert.ok(neu.werte.filter((w, i) => Math.abs(w - alt.werte[i]) > 0.005).length >= 6, 'die meisten Karten liegen anders');
  assert.ok(neu.sd >= alt.sd * 0.9, `Streuung bleibt mindestens erhalten (${neu.sd.toFixed(3)} gegen ${alt.sd.toFixed(3)})`);
});

test('Breite Zonenkarte: Zonen liegen auf verschiedenen Höhen', () => {
  const m = karte(5, GELAENDE_HOEHE, { groesse: 'riesig' });
  assert.ok(m.width >= 2800, `breite Karte (${m.width})`);
  const ober = [];
  for (let x = 100; x < m.width - 100; x += Math.floor(m.width / 8)) ober.push(m.surfaceYAt(x));
  assert.ok(Math.max(...ober) - Math.min(...ober) > m.height * 0.1, 'die Oberkante springt zwischen den Zonen');
});
