/**
 * Biomregel-Fassung 14 (TODO 2.12a, Schritt C3): Zielen relativ zur Planetenoberfläche.
 * Der Motor nimmt auf Planeten Schusswinkel aus dem ganzen Kreis an; sonst und in Fassung 13 bleibt es bei 0 bis π.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_FIGUR, BIOMREGELN_ZIELEN, BIOMREGELN_STANDARD, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { validateCommand } from '../src/shared/validation.js';
import { weltWinkel, relativerWinkel, aufKreis, zielDrehung } from '../src/client/zielRelativ.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';

const partie = (biomregeln, kartenart = 'rundPlanet') => {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, turnDurationMs: 1e9, format: '1:1', kartenart, bewegung: BEWEGUNG_STANDARD });
  m.start();
  m.consumeEvents();
  return m;
};

test('Fassung 14 bleibt gültig (Standard ist neuer); 13 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_ZIELEN);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_FIGUR), BIOMREGELN_FIGUR);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_ZIELEN), BIOMREGELN_ZIELEN);
});

test('Prüfung: ganzer Kreis nur mit vollkreis, sonst 0 bis π; Unsinn bleibt abgelehnt', () => {
  const k = angle => ({ playerId: 1, angle, power: 50, tick: 0 });
  assert.equal(validateCommand(k(-0.5)).valid, false);
  assert.equal(validateCommand(k(-0.5), { vollkreis: true }).valid, true);
  assert.equal(validateCommand(k(-Math.PI), { vollkreis: true }).valid, true);
  assert.equal(validateCommand(k(-3.2), { vollkreis: true }).valid, false);
  assert.equal(validateCommand(k(Number.NaN), { vollkreis: true }).valid, false);
  assert.equal(validateCommand(k('1'), { vollkreis: true }).valid, false);
});

test('Motor: auf dem Planeten (Fassung 14) fliegt ein Schuss nach unten-rechts; Fassung 13 und flache Karten lehnen ihn ab', () => {
  const neu = partie(BIOMREGELN_ZIELEN);
  assert.equal(neu.zielVollkreis, true);
  const r = neu.fire(neu.activePlayerId, -0.6, 50);
  assert.equal(r.ok, true, JSON.stringify(r.errors));

  const alt = partie(BIOMREGELN_FIGUR);
  assert.equal(alt.zielVollkreis, false);
  assert.equal(alt.fire(alt.activePlayerId, -0.6, 50).ok, false);

  const flach = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, preset: 'hills', biomregeln: BIOMREGELN_ZIELEN, turnDurationMs: 1e9 });
  flach.start();
  assert.equal(flach.zielVollkreis, false);
  assert.equal(flach.fire(flach.activePlayerId, -0.6, 50).ok, false);
});

test('Client: relativer Winkel ↔ Weltwinkel (0° = waagrecht zur Oberfläche)', () => {
  const z = { x: 100, y: 100 };
  // oben auf dem Planeten: keine Drehung, relativ = Welt
  assert.equal(weltWinkel(0.7, zielDrehung({ x: 100, y: 0 }, z)), 0.7);
  // rechts am Planeten: Kopf zeigt nach rechts; „waagrecht nach vorn“ (0) zeigt in der Welt nach unten (−π/2)
  const w = zielDrehung({ x: 200, y: 100 }, z);
  assert.ok(Math.abs(weltWinkel(0, w) + Math.PI / 2) < 1e-12);
  // senkrecht nach oben (π/2) zeigt in der Welt nach rechts (0), vom Planeten weg
  assert.ok(Math.abs(weltWinkel(Math.PI / 2, w)) < 1e-12);
  for (const a of [0.02, 1, 2, 3.1]) assert.ok(Math.abs(relativerWinkel(weltWinkel(a, w), w) - a) < 1e-12);
  assert.equal(zielDrehung({ x: 1, y: 2 }, null), 0, 'ohne Zentrum keine Drehung');
  assert.ok(Math.abs(aufKreis(3 * Math.PI) - Math.PI) < 1e-12);
  assert.ok(Math.abs(aufKreis(-3 * Math.PI / 2) - Math.PI / 2) < 1e-12);
});

test('Ganze Partien der Fassung 14 auf dem Planeten sind deterministisch', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 9, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln: BIOMREGELN_ZIELEN, format: '1:1', kartenart: 'rundPlanet', bewegung: BEWEGUNG_STANDARD, turnDurationMs: 300, maxRounds: 4 });
    m.start();
    for (let n = 0; m.status === 'playing' && n < 4000; n += 1) {
      if (n % 400 === 1 && m.activePlayerId) m.fire(m.activePlayerId, -0.4 - (n % 3) * 0.2, 60);
      m.step();
      m.consumeEvents();
    }
    return m.stateHash();
  };
  assert.equal(lauf(), lauf());
});
