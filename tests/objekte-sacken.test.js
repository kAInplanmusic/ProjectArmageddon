/**
 * Bodenobjektfassung 11: Minen, Fässer, Biomobjekte und Platten sacken nach, wenn unter ihnen der Boden fehlt. Fassung 10 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BODENOBJEKTE_AUSLOESER, BODENOBJEKTE_SACKEN, BODENOBJEKTE_STANDARD, SACKEN, normalisiereBodenobjekte } from '../src/shared/config/bodenobjekte.js';

function partie(bodenobjekte) {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', bodenobjekte, turnDurationMs: 1e9, turnPauseTicks: 0 });
    m.start();
    m.consumeEvents();
    const objekt = (m.getState().bodenobjekte ?? []).find(o => !o.fallend);
    if (objekt) return { m, objekt };
  }
  throw new Error('kein Bodenobjekt');
}

/** Gräbt unter dem Objekt einen Schacht von `tiefe` px (Breite 21 px) frei; darunter bleibt der Boden. */
function grabe(m, o, tiefe) {
  for (let x = Math.round(o.x) - 10; x <= Math.round(o.x) + 10; x += 1) for (let y = Math.round(o.y) - 4; y < Math.round(o.y) + tiefe; y += 1) m.terrain.setPixel(x, y, false);
}
const lage = (m, id) => m.getState().bodenobjekte.find(o => o.id === id);

test('Fassung 11 bleibt gültig (Standard ist neuer); 10 ebenso', () => {
  assert.ok(BODENOBJEKTE_STANDARD >= BODENOBJEKTE_SACKEN);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_AUSLOESER), BODENOBJEKTE_AUSLOESER);
});

test('Liegt ein Objekt fest, bewegt es sich nicht', () => {
  const { m, objekt } = partie(BODENOBJEKTE_SACKEN);
  for (let i = 0; i < 30; i += 1) m.step();
  assert.equal(lage(m, objekt.id).y, objekt.y);
});

test('Fehlt der Boden, fällt das Objekt (höchstens tempo px je Takt) und landet auf dem Grund darunter; Fassung 10 schwebt', () => {
  const neu = partie(BODENOBJEKTE_SACKEN);
  grabe(neu.m, neu.objekt, 40);
  neu.m.step();
  const nach1 = lage(neu.m, neu.objekt.id).y;
  assert.ok(nach1 > neu.objekt.y && nach1 - neu.objekt.y <= SACKEN.tempo, `erster Takt ${neu.objekt.y} → ${nach1}`);
  for (let i = 0; i < 60; i += 1) neu.m.step();
  const unten = lage(neu.m, neu.objekt.id).y;
  assert.ok(unten > neu.objekt.y + 25, `gefallen bis ${unten}`);
  let auflage = false;
  for (let r = 1; r <= SACKEN.stuetze; r += 1) if (neu.m.terrain.isSolid(Math.round(neu.objekt.x), unten + r)) auflage = true;
  assert.ok(auflage, 'liegt wieder auf');

  const alt = partie(BODENOBJEKTE_AUSLOESER);
  grabe(alt.m, alt.objekt, 40);
  for (let i = 0; i < 60; i += 1) alt.m.step();
  assert.equal(lage(alt.m, alt.objekt.id).y, alt.objekt.y, 'Fassung 10: bleibt stehen');
});

test('Online: nach dem Nachsacken meldet der Motor die neue Lage (bodenobjekt_sackt), der Client schreibt sie fort', async () => {
  const { m, objekt } = partie(BODENOBJEKTE_SACKEN);
  grabe(m, objekt, 40);
  const meldungen = [];
  for (let i = 0; i < 60; i += 1) { m.step(); for (const e of m.consumeEvents()) if (e.type === 'bodenobjekt_sackt') meldungen.push(e.payload); }
  assert.equal(meldungen.length, 1, 'eine Meldung beim Aufsetzen');
  assert.equal(meldungen[0].id, objekt.id);
  assert.equal(meldungen[0].y, lage(m, objekt.id).y);
  const { EREIGNIS_WIRKUNGEN } = await import('../src/client/ereignisse.js');
  const liste = new Map([[objekt.id, { ...objekt }]]);
  const k = { fernzustand: { minen: () => liste } };
  EREIGNIS_WIRKUNGEN.bodenobjekt_sackt.online(k, meldungen[0]);
  assert.equal(liste.get(objekt.id).y, meldungen[0].y, 'neue Lage im Online-Client');
  EREIGNIS_WIRKUNGEN.bodenobjekt_sackt.online(k, { id: objekt.id, weg: true });
  assert.equal(liste.has(objekt.id), false, 'aus der Karte gefallen: weg');
});
