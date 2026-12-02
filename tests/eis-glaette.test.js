/**
 * Biomregel-Fassung 16 (TODO 2.5): Glätte auf Eis — Anlauf, Weiterrutschen, über Kanten. Fassung 15 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_RUNDUM, BIOMREGELN_GLAETTE, BIOMREGELN_STANDARD, GLAETTE, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import { stoffByKey } from '../src/shared/config/stoffe.js';
import { glaetteText } from '../src/client/biomregelAnzeige.js';

/** Flache Karte; die ganze Stoffkarte wird zu `stoff` (Eis oder Erde), damit der Boden unter den Füßen feststeht. */
function partie(biomregeln, stoff = 'eis') {
  const m = new MatchController({ seed: 77, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, bewegung: BEWEGUNG_STANDARD, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  m.consumeEvents();
  if (m.stoffkarte) { m.stoffkarte.feld.fill(stoffByKey(stoff).id); m.stoffkarte.ueber?.fill(0); }
  return m;
}
const x = (m, id) => m.world.getComponent(id, 'Position', 'x');
const laufe = (m, id, takte) => { for (let i = 0; i < takte; i += 1) { m.gehen.setzeRichtung(id, 1); m.step(); } };
const warte = (m, takte) => { for (let i = 0; i < takte; i += 1) m.step(); };
function ablauf(biomregeln, stoff) {
  const m = partie(biomregeln, stoff);
  const id = m.activePlayerId;
  warte(m, 30);
  const x0 = x(m, id);
  laufe(m, id, 10);
  const nach10 = x(m, id) - x0;
  laufe(m, id, 50);
  m.gehen.setzeRichtung(id, 0);
  const los = x(m, id);
  warte(m, 60);
  return { nach10, rutsch: x(m, id) - los, hash: m.stateHash() };
}

test('Fassung 16 bleibt gültig (Standard ist neuer); 15 ebenso; Hinweis nur mit Eis', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_GLAETTE);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_RUNDUM), BIOMREGELN_RUNDUM);
  assert.equal(glaetteText({ biomregeln: BIOMREGELN_GLAETTE, glattAnteil: 0.27 }), `${GLAETTE.name}: ${GLAETTE.text}`);
  assert.equal(glaetteText({ biomregeln: BIOMREGELN_GLAETTE, glattAnteil: 0.02 }), null);
  assert.equal(glaetteText({ biomregeln: BIOMREGELN_RUNDUM, glattAnteil: 0.5 }), null);
});

test('Eis: Anlauf langsamer als auf Erde, nach dem Loslassen rutscht die Figur weiter', () => {
  const eis = ablauf(BIOMREGELN_GLAETTE, 'eis');
  const erde = ablauf(BIOMREGELN_GLAETTE, 'erde');
  assert.ok(erde.nach10 > 0, 'auf Erde geht die Figur');
  assert.ok(eis.nach10 > 0 && eis.nach10 < erde.nach10 * 0.6, `Anlauf auf Eis (${eis.nach10} gegen ${erde.nach10})`);
  assert.equal(erde.rutsch, 0, 'auf Erde bleibt sie stehen');
  assert.ok(eis.rutsch > 8, `auf Eis rutscht sie weiter (${eis.rutsch} px)`);
});

test('Fassung 15: Eis wirkt nicht (wie Erde); Fassung 16 ist deterministisch', () => {
  const eis15 = ablauf(BIOMREGELN_RUNDUM, 'eis');
  const erde15 = ablauf(BIOMREGELN_RUNDUM, 'erde');
  assert.equal(eis15.nach10, erde15.nach10);
  assert.equal(eis15.rutsch, 0);
  assert.equal(ablauf(BIOMREGELN_GLAETTE, 'eis').hash, ablauf(BIOMREGELN_GLAETTE, 'eis').hash);
});
