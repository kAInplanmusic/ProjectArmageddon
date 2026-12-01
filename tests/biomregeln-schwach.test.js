/**
 * Biomregel-Fassung 11 (TODO 2.12a Schritt A, Entscheidung 2026-12-01): Schwebinseln, Kosmos und Surreal ziehen mit 0,1–0,3.
 * Der Faktor wirkt auf Geschosse und Figuren. Fassung 10 bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_SPLITTER, BIOMREGELN_SCHWACH, BIOMREGELN_STANDARD, schwerkraftFuer, schwerkraftHoechstwert, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';

test('Fassung 11 bleibt gültig (Standard ist neuer), 10 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_SCHWACH);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_SPLITTER), BIOMREGELN_SPLITTER);
});

test('Schwebekarten ziehen mit 0,1–0,3; Planeten und andere Biome unverändert', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    for (const biom of ['schwebinseln', 'kosmos', 'surreal']) {
      const f = schwerkraftFuer(biom, BIOMREGELN_SCHWACH, seed, 1).faktor;
      assert.ok(f >= 0.1 && f <= 0.3, `${biom} ${f}`);
    }
  }
  assert.equal(schwerkraftFuer('schwebinseln', BIOMREGELN_SPLITTER, 1, 1).faktor, 0.75, 'Fassung 10 wie bisher');
  assert.equal(schwerkraftFuer('planet_eis', BIOMREGELN_SCHWACH, 1, 1).faktor, 0.85);
  assert.equal(schwerkraftFuer('vulkan', BIOMREGELN_SCHWACH, 1, 1), null);
  assert.equal(schwerkraftHoechstwert('kosmos', BIOMREGELN_SCHWACH), 0.3);
  // Schwebinseln je Partie fest, Surreal je Runde.
  assert.equal(schwerkraftFuer('schwebinseln', BIOMREGELN_SCHWACH, 7, 1).faktor, schwerkraftFuer('schwebinseln', BIOMREGELN_SCHWACH, 7, 5).faktor);
  const surreal = new Set([1, 2, 3, 4, 5, 6].map(r => schwerkraftFuer('surreal', BIOMREGELN_SCHWACH, 7, r).faktor));
  assert.ok(surreal.size > 1, 'Surreal wechselt je Runde');
});

test('Figuren fallen in Fassung 11 auf Schwebinseln langsamer als in Fassung 10', () => {
  const fall = (biomregeln) => {
    const m = new MatchController({ seed: 4, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'schwebinseln', biomregeln });
    m.start();
    const id = m.activePlayerId;
    m.world.setComponent(id, 'Position', 'y', 20);
    m.world.setComponent(id, 'Velocity', 'y', 0);
    for (let i = 0; i < 20; i += 1) m.step();
    return m.world.getComponent(id, 'Position', 'y');
  };
  const alt = fall(BIOMREGELN_SPLITTER);
  const neu = fall(BIOMREGELN_SCHWACH);
  assert.ok(neu < alt - 10, `fällt weniger tief (${neu.toFixed(1)} gegen ${alt.toFixed(1)})`);
});
